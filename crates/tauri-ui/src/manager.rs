//! Download list, settings and persistence on top of `mdm-engine`.

use mdm_engine::download::{Destination, Download, Options, Request, State};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};

const HISTORY: usize = 60;

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Status {
    Queued,
    Downloading,
    Paused,
    Completed,
    Error,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Segment {
    pub start: u64,
    pub cursor: u64,
    pub end: u64,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Record {
    pub id: String,
    pub url: String,
    pub filename: String,
    pub save_dir: String,
    pub file_path: Option<String>,
    pub category: String,
    pub status: Status,
    pub total_bytes: Option<u64>,
    pub downloaded_bytes: u64,
    pub speed_bps: u64,
    pub eta_secs: Option<u64>,
    pub connections: u32,
    pub active_connections: u32,
    pub resumable: Option<bool>,
    pub segments: Vec<Segment>,
    pub error: Option<String>,
    pub created_at: i64,
    pub completed_at: Option<i64>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    pub download_dir: String,
    pub connections: u32,
    pub max_concurrent: u32,
    /// KB/s per download, 0 = unlimited.
    pub speed_limit_kb: u64,
    pub theme: String,
}

impl Default for Settings {
    fn default() -> Self {
        Settings {
            download_dir: dirs::download_dir()
                .unwrap_or_else(|| PathBuf::from("."))
                .to_string_lossy()
                .into_owned(),
            connections: 8,
            max_concurrent: 3,
            speed_limit_kb: 0,
            theme: "dark".into(),
        }
    }
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Overview {
    pub downloads: Vec<Record>,
    pub speed_history: Vec<u64>,
    pub total_speed: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ProbeOut {
    pub url: String,
    pub filename: String,
    pub size: Option<u64>,
    pub category: String,
    pub web_page: bool,
}

#[derive(Default, Serialize, Deserialize)]
struct Saved {
    settings: Settings,
    downloads: Vec<Record>,
}

struct Data {
    settings: Settings,
    downloads: Vec<Record>,
    history: VecDeque<u64>,
    ticks: u32,
}

#[derive(Clone)]
pub struct Manager {
    file: Arc<PathBuf>,
    data: Arc<Mutex<Data>>,
    active: Arc<Mutex<HashMap<String, Download>>>,
}

pub fn category_for(filename: &str) -> &'static str {
    let ext = Path::new(filename)
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("")
        .to_ascii_lowercase();
    match ext.as_str() {
        "mp4" | "mkv" | "avi" | "mov" | "webm" | "flv" | "wmv" | "m4v" | "ts" => "video",
        "mp3" | "flac" | "wav" | "aac" | "ogg" | "m4a" | "opus" | "wma" => "audio",
        "jpg" | "jpeg" | "png" | "gif" | "webp" | "bmp" | "svg" | "avif" | "heic" | "tiff" => {
            "image"
        }
        "pdf" | "doc" | "docx" | "xls" | "xlsx" | "ppt" | "pptx" | "txt" | "epub" | "odt"
        | "csv" => "document",
        "zip" | "rar" | "7z" | "tar" | "gz" | "bz2" | "xz" | "iso" | "zst" => "archive",
        "exe" | "msi" | "dmg" | "pkg" | "deb" | "rpm" | "apk" | "appimage" | "bat" => "program",
        _ => "other",
    }
}

fn now() -> i64 {
    chrono::Utc::now().timestamp()
}

fn new_id() -> String {
    use std::sync::atomic::{AtomicU64, Ordering};
    static N: AtomicU64 = AtomicU64::new(0);
    format!(
        "{:x}-{:x}",
        chrono::Utc::now().timestamp_millis(),
        N.fetch_add(1, Ordering::Relaxed)
    )
}

impl Manager {
    pub fn load(dir: &Path) -> Manager {
        let _ = std::fs::create_dir_all(dir);
        let file = dir.join("state.json");
        let mut saved: Saved = std::fs::read_to_string(&file)
            .ok()
            .and_then(|s| serde_json::from_str(&s).ok())
            .unwrap_or_default();
        // Nothing runs after a restart: what was running or waiting is paused.
        for d in &mut saved.downloads {
            if matches!(d.status, Status::Downloading | Status::Queued) {
                d.status = Status::Paused;
            }
            d.speed_bps = 0;
            d.eta_secs = None;
            d.active_connections = 0;
        }
        Manager {
            file: Arc::new(file),
            data: Arc::new(Mutex::new(Data {
                settings: saved.settings,
                downloads: saved.downloads,
                history: VecDeque::from(vec![0; HISTORY]),
                ticks: 0,
            })),
            active: Default::default(),
        }
    }

    fn save(&self) {
        let d = self.data.lock().unwrap();
        let saved = serde_json::json!({ "settings": d.settings, "downloads": d.downloads });
        drop(d);
        if let Ok(s) = serde_json::to_string_pretty(&saved) {
            let tmp = self.file.with_extension("tmp");
            if std::fs::write(&tmp, s).is_ok() {
                let _ = std::fs::rename(&tmp, &*self.file);
            }
        }
    }

    pub fn settings(&self) -> Settings {
        self.data.lock().unwrap().settings.clone()
    }

    pub fn update_settings(&self, mut s: Settings) -> Settings {
        s.connections = s.connections.clamp(1, 64);
        s.max_concurrent = s.max_concurrent.clamp(1, 16);
        self.data.lock().unwrap().settings = s.clone();
        let limit = (s.speed_limit_kb > 0).then(|| s.speed_limit_kb * 1024);
        for dl in self.active.lock().unwrap().values() {
            dl.set_speed_limit(limit);
        }
        self.save();
        s
    }

    pub fn overview(&self) -> Overview {
        let d = self.data.lock().unwrap();
        Overview {
            downloads: d.downloads.clone(),
            speed_history: d.history.iter().copied().collect(),
            total_speed: d.history.back().copied().unwrap_or(0),
        }
    }

    pub fn has_active(&self) -> bool {
        !self.active.lock().unwrap().is_empty()
    }

    pub fn add(&self, url: &str, filename: &str, save_dir: &str, connections: u32, start: bool) -> Result<Record, String> {
        let parsed = url::Url::parse(url.trim()).map_err(|e| e.to_string())?;
        if !mdm_engine::supported(&parsed) {
            return Err("Unsupported address (http, https and ftp only)".into());
        }
        let filename = if filename.trim().is_empty() {
            parsed
                .path_segments()
                .and_then(|mut s| s.next_back())
                .filter(|s| !s.is_empty())
                .unwrap_or("download")
                .to_string()
        } else {
            filename.trim().to_string()
        };
        let rec = Record {
            id: new_id(),
            url: parsed.to_string(),
            category: category_for(&filename).into(),
            filename,
            save_dir: save_dir.into(),
            file_path: None,
            status: Status::Queued,
            total_bytes: None,
            downloaded_bytes: 0,
            speed_bps: 0,
            eta_secs: None,
            connections: connections.clamp(1, 64),
            active_connections: 0,
            resumable: None,
            segments: Vec::new(),
            error: None,
            created_at: now(),
            completed_at: None,
        };
        let id = rec.id.clone();
        self.data.lock().unwrap().downloads.insert(0, rec.clone());
        if start {
            self.resume(&id)?;
        } else {
            self.set_status(&id, Status::Paused);
        }
        self.save();
        Ok(self.get(&id).unwrap_or(rec))
    }

    fn get(&self, id: &str) -> Option<Record> {
        self.data.lock().unwrap().downloads.iter().find(|r| r.id == id).cloned()
    }

    fn set_status(&self, id: &str, status: Status) {
        if let Some(r) = self.data.lock().unwrap().downloads.iter_mut().find(|r| r.id == id) {
            r.status = status;
            if status != Status::Downloading {
                r.speed_bps = 0;
                r.eta_secs = None;
                r.active_connections = 0;
            }
        }
    }

    /// Start or continue a download; queued when the concurrency limit is reached.
    pub fn resume(&self, id: &str) -> Result<(), String> {
        let rec = self.get(id).ok_or("Unknown download")?;
        if self.active.lock().unwrap().contains_key(id) {
            return Ok(());
        }
        let settings = self.settings();
        if self.active.lock().unwrap().len() as u32 >= settings.max_concurrent {
            self.set_status(id, Status::Queued);
            return Ok(());
        }
        let url = url::Url::parse(&rec.url).map_err(|e| e.to_string())?;
        let dest = rec
            .file_path
            .clone()
            .unwrap_or_else(|| Path::new(&rec.save_dir).join(&rec.filename).to_string_lossy().into_owned());
        let dest = PathBuf::from(dest);
        let mut opts = Options::default();
        opts.max_connections = rec.connections;
        opts.speed_limit = (settings.speed_limit_kb > 0).then(|| settings.speed_limit_kb * 1024);
        let req = Request {
            url,
            headers: Default::default(),
            dest: if rec.file_path.is_some() {
                Destination::File(dest.clone())
            } else {
                Destination::Free(dest.clone())
            },
        };
        let _ = std::fs::create_dir_all(&rec.save_dir);
        let dl = Download::resume_or_start(
            mdm_engine::state::state_path(&dest),
            req,
            opts,
            None,
            rec.downloaded_bytes,
        );
        self.active.lock().unwrap().insert(id.to_string(), dl);
        if let Some(r) = self.data.lock().unwrap().downloads.iter_mut().find(|r| r.id == id) {
            r.status = Status::Downloading;
            r.error = None;
        }
        self.save();
        Ok(())
    }

    pub fn pause(&self, id: &str) {
        if let Some(dl) = self.active.lock().unwrap().get(id) {
            dl.cancel();
        }
        let is_queued = self.get(id).map(|r| r.status == Status::Queued).unwrap_or(false);
        if is_queued || self.active.lock().unwrap().contains_key(id) {
            self.set_status(id, Status::Paused);
        }
        self.save();
    }

    pub fn pause_all(&self) {
        let ids: Vec<String> = self.data.lock().unwrap().downloads.iter()
            .filter(|r| matches!(r.status, Status::Downloading | Status::Queued))
            .map(|r| r.id.clone()).collect();
        for id in ids {
            self.pause(&id);
        }
    }

    pub fn resume_all(&self) {
        let ids: Vec<String> = self.data.lock().unwrap().downloads.iter().rev()
            .filter(|r| matches!(r.status, Status::Paused | Status::Error))
            .map(|r| r.id.clone()).collect();
        for id in ids {
            let _ = self.resume(&id);
        }
    }

    pub fn remove(&self, id: &str, delete_file: bool) {
        if let Some(dl) = self.active.lock().unwrap().remove(id) {
            dl.cancel();
        }
        let rec = {
            let mut d = self.data.lock().unwrap();
            d.downloads.iter().position(|r| r.id == id).map(|i| d.downloads.remove(i))
        };
        if let Some(r) = rec {
            if let Some(p) = r.file_path.as_ref().map(PathBuf::from) {
                let _ = std::fs::remove_file(mdm_engine::state::state_path(&p));
                if delete_file || r.status != Status::Completed {
                    let _ = std::fs::remove_file(&p);
                }
            }
        }
        self.save();
    }

    pub fn clear_completed(&self) {
        self.data.lock().unwrap().downloads.retain(|r| r.status != Status::Completed);
        self.save();
    }

    /// One poll of every running download; returns whether anything is running.
    pub fn tick(&self) -> bool {
        let mut finished = false;
        let mut total_speed = 0u64;
        {
            let mut active = self.active.lock().unwrap();
            let mut d = self.data.lock().unwrap();
            let mut done_ids = Vec::new();
            for (id, dl) in active.iter() {
                let snap = dl.snapshot();
                let Some(r) = d.downloads.iter_mut().find(|r| &r.id == id) else {
                    done_ids.push(id.clone());
                    continue;
                };
                let speed: u64 = snap.connections.iter().map(|c| c.speed).sum();
                r.downloaded_bytes = snap.downloaded;
                r.total_bytes = snap.size.or(r.total_bytes);
                r.resumable = snap.resumable;
                if let Some(f) = &snap.file {
                    r.file_path = Some(f.to_string_lossy().into_owned());
                    if let Some(n) = f.file_name().and_then(|n| n.to_str()) {
                        if r.filename != n {
                            r.filename = n.into();
                            r.category = category_for(n).into();
                        }
                    }
                }
                r.segments = snap.segments.iter().map(|s| Segment { start: s.start, cursor: s.cursor, end: s.end }).collect();
                r.active_connections = snap.connections.iter().filter(|c| c.speed > 0).count() as u32;
                match snap.state {
                    State::Done => {
                        r.status = Status::Completed;
                        r.completed_at = Some(now());
                        r.speed_bps = 0;
                        r.eta_secs = None;
                        r.active_connections = 0;
                        if let Some(t) = r.total_bytes { r.downloaded_bytes = t; }
                        done_ids.push(id.clone());
                    }
                    State::Failed => {
                        r.status = Status::Error;
                        r.error = Some(snap.error.clone().unwrap_or_else(|| "Download failed".into()));
                        r.speed_bps = 0;
                        r.eta_secs = None;
                        r.active_connections = 0;
                        done_ids.push(id.clone());
                    }
                    State::Cancelled => {
                        if r.status == Status::Downloading {
                            r.status = Status::Paused;
                        }
                        r.speed_bps = 0;
                        r.eta_secs = None;
                        r.active_connections = 0;
                        done_ids.push(id.clone());
                    }
                    _ => {
                        r.speed_bps = speed;
                        total_speed += speed;
                        r.eta_secs = match (r.total_bytes, speed) {
                            (Some(t), s) if s > 0 => Some(t.saturating_sub(r.downloaded_bytes) / s),
                            _ => None,
                        };
                    }
                }
            }
            for id in &done_ids {
                active.remove(id);
                finished = true;
            }
            d.history.push_back(total_speed);
            while d.history.len() > HISTORY {
                d.history.pop_front();
            }
            d.ticks += 1;
        }
        if finished {
            self.fill_queue();
        }
        let ticks = self.data.lock().unwrap().ticks;
        if finished || ticks % 16 == 0 {
            self.save();
        }
        self.has_active()
    }

    fn fill_queue(&self) {
        let queued: Vec<String> = self.data.lock().unwrap().downloads.iter().rev()
            .filter(|r| r.status == Status::Queued).map(|r| r.id.clone()).collect();
        for id in queued {
            if self.active.lock().unwrap().len() as u32 >= self.settings().max_concurrent {
                break;
            }
            let _ = self.resume(&id);
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn categories() {
        assert_eq!(category_for("a.MP4"), "video");
        assert_eq!(category_for("a.zip"), "archive");
        assert_eq!(category_for("a.pdf"), "document");
        assert_eq!(category_for("noext"), "other");
    }

    #[test]
    fn settings_persist_and_clamp() {
        let dir = tempfile::tempdir().unwrap();
        let m = Manager::load(dir.path());
        let mut s = m.settings();
        s.connections = 999;
        s.theme = "light".into();
        assert_eq!(m.update_settings(s).connections, 64);
        let again = Manager::load(dir.path());
        assert_eq!(again.settings().theme, "light");
    }

    #[test]
    fn add_paused_then_remove() {
        let dir = tempfile::tempdir().unwrap();
        let m = Manager::load(dir.path());
        let r = m.add("https://example.com/f/file.zip", "", "C:/tmp", 4, false).unwrap();
        assert_eq!(r.filename, "file.zip");
        assert_eq!(r.category, "archive");
        assert_eq!(m.overview().downloads[0].status, Status::Paused);
        assert!(m.add("magnet:?xt=1", "", "C:/tmp", 4, false).is_err());
        m.remove(&r.id, false);
        assert!(m.overview().downloads.is_empty());
    }
}
