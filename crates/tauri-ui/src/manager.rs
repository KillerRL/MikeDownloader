//! Download list, settings and persistence on top of `mdm-engine`, `mdm-torrent` and `mdm-tools`.

use mdm_engine::download::{ConnStatus, Destination, Download, Options, Request, State};
use mdm_torrent::{Config as TorrentConfig, Phase, Source, Torrents};
use mdm_tools::video::{self as video_mod, VideoJob};
use serde::{Deserialize, Serialize};
use std::collections::{HashMap, VecDeque};
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex};
use std::time::Duration;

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

#[derive(Clone, Copy, Debug, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "lowercase")]
pub enum Kind {
    #[default]
    Http,
    Torrent,
    Video,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Segment {
    pub start: u64,
    pub cursor: u64,
    pub end: u64,
}

#[derive(Clone, Debug, Default, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ServerInfo {
    pub country_code: Option<String>,
    pub flag_x: Option<u32>,
    pub flag_y: Option<u32>,
    pub rtt_ms: Option<u64>,
    pub cdn: Option<String>,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct ConnInfo {
    pub id: u32,
    pub downloaded: u64,
    pub speed: u64,
    pub status: String,
}

#[derive(Clone, Debug, Serialize, Deserialize)]
#[serde(rename_all = "camelCase", default)]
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
    pub kind: Kind,
    pub torrent_hash: Option<String>,
    pub peers_live: u32,
    pub peers_seen: u32,
    pub upload_bps: u64,
    pub uploaded_bytes: u64,
    pub video_selector: Option<String>,
    pub description: String,
    pub conns: Vec<ConnInfo>,
    pub speed_limit_kb: u64,
    pub server: Option<ServerInfo>,
}

impl Default for Record {
    fn default() -> Self {
        Record {
            id: String::new(),
            url: String::new(),
            filename: String::new(),
            save_dir: String::new(),
            file_path: None,
            category: "other".into(),
            status: Status::Paused,
            total_bytes: None,
            downloaded_bytes: 0,
            speed_bps: 0,
            eta_secs: None,
            connections: 8,
            active_connections: 0,
            resumable: None,
            segments: Vec::new(),
            error: None,
            created_at: 0,
            completed_at: None,
            kind: Kind::Http,
            torrent_hash: None,
            peers_live: 0,
            peers_seen: 0,
            upload_bps: 0,
            uploaded_bytes: 0,
            video_selector: None,
            description: String::new(),
            conns: Vec::new(),
            speed_limit_kb: 0,
            server: None,
        }
    }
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
    pub category_dirs: HashMap<String, String>,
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
            category_dirs: HashMap::new(),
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

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TorrentFileOut {
    pub index: usize,
    pub path: String,
    pub size: u64,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TorrentProbeOut {
    pub info_hash: String,
    pub name: String,
    pub total_bytes: u64,
    pub files: Vec<TorrentFileOut>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoChoiceOut {
    pub label: String,
    pub selector: String,
    pub ext: String,
    pub size: Option<u64>,
    pub approx: bool,
    pub height: Option<u32>,
    pub fps: Option<u32>,
    pub codec: Option<String>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct VideoProbeOut {
    pub url: String,
    pub title: String,
    pub duration_secs: Option<f64>,
    pub choices: Vec<VideoChoiceOut>,
}

#[derive(Clone, Debug, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct HelpersStatus {
    pub ytdlp: Option<String>,
    pub ffmpeg: Option<String>,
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
    data_dir: Arc<PathBuf>,
    tools_dir: Arc<PathBuf>,
    data: Arc<Mutex<Data>>,
    active: Arc<Mutex<HashMap<String, Download>>>,
    videos: Arc<Mutex<HashMap<String, VideoJob>>>,
    torrents: Arc<tokio::sync::OnceCell<Arc<Torrents>>>,
    metas: Arc<Mutex<HashMap<String, mdm_torrent::Meta>>>,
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
        "torrent" => "torrent",
        _ => "other",
    }
}

/// A file name stem safe to write on Windows.
pub fn sanitize_stem(title: &str) -> String {
    let s: String = title
        .chars()
        .map(|c| {
            if r#"<>:"/\|?*"#.contains(c) || c.is_control() {
                '_'
            } else {
                c
            }
        })
        .collect();
    let s = s.trim().trim_end_matches(['.', ' ']);
    let s: String = s.chars().take(120).collect();
    if s.is_empty() { "video".into() } else { s }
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

fn blank(kind: Kind, url: &str, filename: &str, save_dir: &str, category: &str) -> Record {
    Record {
        id: new_id(),
        url: url.into(),
        filename: filename.into(),
        save_dir: save_dir.into(),
        category: category.into(),
        status: Status::Queued,
        created_at: now(),
        kind,
        ..Default::default()
    }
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
            d.upload_bps = 0;
            d.eta_secs = None;
            d.active_connections = 0;
        }
        let tools_dir = dir.join("tools");
        let _ = std::fs::create_dir_all(&tools_dir);
        mdm_tools::use_tools_dir(Some(tools_dir.clone()));
        Manager {
            file: Arc::new(file),
            data_dir: Arc::new(dir.to_path_buf()),
            tools_dir: Arc::new(tools_dir),
            data: Arc::new(Mutex::new(Data {
                settings: saved.settings,
                downloads: saved.downloads,
                history: VecDeque::from(vec![0; HISTORY]),
                ticks: 0,
            })),
            active: Default::default(),
            videos: Default::default(),
            torrents: Default::default(),
            metas: Default::default(),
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

    fn rate(&self) -> Option<u64> {
        let kb = self.settings().speed_limit_kb;
        (kb > 0).then(|| kb * 1024)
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

    fn get(&self, id: &str) -> Option<Record> {
        self.data.lock().unwrap().downloads.iter().find(|r| r.id == id).cloned()
    }

    fn update<F: FnOnce(&mut Record)>(&self, id: &str, f: F) {
        if let Some(r) = self.data.lock().unwrap().downloads.iter_mut().find(|r| r.id == id) {
            f(r);
        }
    }

    fn set_status(&self, id: &str, status: Status) {
        self.update(id, |r| {
            r.status = status;
            if status != Status::Downloading {
                r.speed_bps = 0;
                r.upload_bps = 0;
                r.eta_secs = None;
                r.active_connections = 0;
            }
        });
    }

    fn insert(&self, rec: Record) {
        self.data.lock().unwrap().downloads.insert(0, rec);
    }

    // ------------------------------------------------------------------ HTTP

    pub fn add(
        &self,
        url: &str,
        filename: &str,
        save_dir: &str,
        connections: u32,
        start: bool,
        category: Option<&str>,
        description: &str,
    ) -> Result<Record, String> {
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
        let cat = category
            .map(str::trim)
            .filter(|c| !c.is_empty())
            .unwrap_or_else(|| category_for(&filename));
        let mut rec = blank(Kind::Http, parsed.as_str(), &filename, save_dir, cat);
        rec.connections = connections.clamp(1, 64);
        rec.description = description.trim().to_string();
        let id = rec.id.clone();
        self.insert(rec.clone());
        if start {
            self.resume_http(&id)?;
        } else {
            self.set_status(&id, Status::Paused);
        }
        self.save();
        Ok(self.get(&id).unwrap_or(rec))
    }

    /// Start or continue an HTTP download; queued when the concurrency limit is reached.
    fn resume_http(&self, id: &str) -> Result<(), String> {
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
        opts.speed_limit = self.rate();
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
        self.update(id, |r| {
            r.status = Status::Downloading;
            r.error = None;
        });
        self.save();
        Ok(())
    }

    // --------------------------------------------------------------- Torrent

    async fn torrents(&self) -> Result<Arc<Torrents>, String> {
        let dir = self.data_dir.join("torrents");
        self.torrents
            .get_or_try_init(|| async move {
                let _ = std::fs::create_dir_all(&dir);
                Torrents::start(TorrentConfig::new(dir))
                    .await
                    .map(Arc::new)
                    .map_err(|e| e.to_string())
            })
            .await
            .cloned()
    }

    fn torrent_file(&self, hash: &str) -> PathBuf {
        self.data_dir.join("torrent-files").join(format!("{hash}.torrent"))
    }

    /// Read what a magnet link or a .torrent file (a path) holds.
    pub async fn probe_torrent(&self, source: &str) -> Result<TorrentProbeOut, String> {
        let text = source.trim();
        let src = if let Some(m) = Source::magnet(text) {
            m
        } else if Path::new(text).is_file() {
            Source::File(mdm_torrent::read_file(Path::new(text)).map_err(|e| e.to_string())?)
        } else {
            return Err("Not a magnet link or a .torrent file".into());
        };
        let t = self.torrents().await?;
        let meta = t
            .metadata(&src, Duration::from_secs(45), None)
            .await
            .map_err(|e| e.to_string())?;
        let _ = std::fs::create_dir_all(self.data_dir.join("torrent-files"));
        let _ = std::fs::write(self.torrent_file(&meta.info_hash), &meta.torrent);
        let out = TorrentProbeOut {
            info_hash: meta.info_hash.clone(),
            name: meta.name.clone(),
            total_bytes: meta.total(),
            files: meta
                .files
                .iter()
                .enumerate()
                .filter(|(_, f)| !f.padding)
                .map(|(i, f)| TorrentFileOut { index: i, path: f.path.to_string_lossy().into_owned(), size: f.size })
                .collect(),
        };
        self.metas.lock().unwrap().insert(meta.info_hash.clone(), meta);
        Ok(out)
    }

    pub async fn add_torrent(
        &self,
        info_hash: &str,
        save_dir: &str,
        files: Option<Vec<usize>>,
        start_now: bool,
    ) -> Result<Record, String> {
        let meta = self.metas.lock().unwrap().get(info_hash).cloned().ok_or("Read the torrent first")?;
        let bytes = std::fs::read(self.torrent_file(info_hash)).map_err(|e| e.to_string())?;
        let folder = meta.folder_in(Path::new(save_dir));
        let _ = std::fs::create_dir_all(&folder);
        let t = self.torrents().await?;
        let total = match &files {
            Some(sel) => meta.files.iter().enumerate().filter(|(i, f)| !f.padding && sel.contains(i)).map(|(_, f)| f.size).sum(),
            None => meta.total(),
        };
        t.add(&bytes, &folder, files, Vec::new(), !start_now).await.map_err(|e| e.to_string())?;
        let mut rec = blank(Kind::Torrent, &format!("magnet:?xt=urn:btih:{info_hash}"), &meta.name, save_dir, "torrent");
        rec.torrent_hash = Some(info_hash.to_string());
        rec.file_path = Some(folder.to_string_lossy().into_owned());
        rec.total_bytes = Some(total);
        rec.status = if start_now { Status::Downloading } else { Status::Paused };
        self.insert(rec.clone());
        self.save();
        Ok(rec)
    }

    // ----------------------------------------------------------------- Video

    pub fn helpers_status(&self) -> HelpersStatus {
        HelpersStatus {
            ytdlp: mdm_tools::installed(&self.tools_dir).map(|i| i.version),
            ffmpeg: mdm_tools::ffmpeg::installed(&self.tools_dir).map(|i| i.version),
        }
    }

    pub async fn install_helpers(&self) -> Result<HelpersStatus, String> {
        let net = Options::default();
        if mdm_tools::installed(&self.tools_dir).is_none() {
            mdm_tools::install_latest(&self.tools_dir, &net, None).await.map_err(|e| e.to_string())?;
        }
        if mdm_tools::ffmpeg::installed(&self.tools_dir).is_none() {
            mdm_tools::ffmpeg::install_latest(&self.tools_dir, &net, None).await.map_err(|e| e.to_string())?;
        }
        Ok(self.helpers_status())
    }

    pub async fn probe_video(&self, url: &str) -> Result<VideoProbeOut, String> {
        let exe = mdm_tools::installed(&self.tools_dir).ok_or("yt-dlp is not installed")?.exe;
        let can_merge = mdm_tools::ffmpeg::installed(&self.tools_dir).is_some();
        let u = url.trim().to_string();
        let u2 = u.clone();
        let video = tokio::task::spawn_blocking(move || {
            mdm_tools::resolve::resolve(&exe, &u2, &Default::default()).map_err(|e| e.to_string())
        })
        .await
        .map_err(|e| e.to_string())??;
        let choices = mdm_tools::resolve::choices(&video, can_merge)
            .into_iter()
            .map(|c| VideoChoiceOut {
                label: c.label,
                selector: c.selector,
                ext: c.ext,
                size: c.size,
                approx: c.approx,
                height: c.height,
                fps: c.fps,
                codec: c.codec,
            })
            .collect();
        Ok(VideoProbeOut { url: u, title: video.title, duration_secs: video.duration, choices })
    }

    fn start_video(&self, id: &str) -> Result<(), String> {
        let rec = self.get(id).ok_or("Unknown download")?;
        if self.videos.lock().unwrap().contains_key(id) {
            return Ok(());
        }
        let exe = mdm_tools::installed(&self.tools_dir).ok_or("yt-dlp is not installed")?.exe;
        let ff = mdm_tools::ffmpeg::installed(&self.tools_dir).map(|i| i.exe);
        let stem = Path::new(&rec.filename)
            .file_stem()
            .map(|s| s.to_string_lossy().into_owned())
            .unwrap_or_else(|| sanitize_stem(&rec.filename));
        let selector = rec.video_selector.clone().unwrap_or_else(|| "bv*+ba/b".into());
        let _ = std::fs::create_dir_all(&rec.save_dir);
        let job = VideoJob::start(
            &exe,
            &rec.url,
            &selector,
            Path::new(&rec.save_dir),
            &stem,
            self.rate(),
            ff.as_deref(),
            rec.total_bytes,
            &Default::default(),
            &Default::default(),
            None,
        )
        .map_err(|e| e.to_string())?;
        self.videos.lock().unwrap().insert(id.to_string(), job);
        self.update(id, |r| {
            r.status = Status::Downloading;
            r.error = None;
        });
        self.save();
        Ok(())
    }

    pub fn add_video(
        &self,
        url: &str,
        title: &str,
        selector: &str,
        ext: &str,
        save_dir: &str,
        expected_size: Option<u64>,
        start_now: bool,
    ) -> Result<Record, String> {
        let ext = if ext.trim().is_empty() { "mp4" } else { ext.trim() };
        let filename = format!("{}.{}", sanitize_stem(title), ext);
        let category = if matches!(ext, "mp3" | "m4a" | "opus" | "flac" | "wav" | "ogg" | "aac") { "audio" } else { "video" };
        let mut rec = blank(Kind::Video, url.trim(), &filename, save_dir, category);
        rec.video_selector = Some(selector.to_string());
        rec.total_bytes = expected_size;
        let id = rec.id.clone();
        self.insert(rec.clone());
        if start_now {
            self.start_video(&id)?;
        } else {
            self.set_status(&id, Status::Paused);
        }
        self.save();
        Ok(self.get(&id).unwrap_or(rec))
    }

    // ------------------------------------------------------- Unified control

    pub async fn resume(&self, id: &str) -> Result<(), String> {
        let rec = self.get(id).ok_or("Unknown download")?;
        match rec.kind {
            Kind::Http => self.resume_http(id),
            Kind::Video => self.start_video(id),
            Kind::Torrent => {
                let hash = rec.torrent_hash.clone().ok_or("Missing torrent hash")?;
                let t = self.torrents().await?;
                if t.has(&hash) {
                    t.resume(&hash).await.map_err(|e| e.to_string())?;
                } else {
                    let bytes = std::fs::read(self.torrent_file(&hash)).map_err(|e| e.to_string())?;
                    let folder = PathBuf::from(rec.file_path.clone().unwrap_or(rec.save_dir.clone()));
                    t.add(&bytes, &folder, None, Vec::new(), false).await.map_err(|e| e.to_string())?;
                }
                self.update(id, |r| {
                    r.status = Status::Downloading;
                    r.error = None;
                });
                self.save();
                Ok(())
            }
        }
    }

    pub async fn pause(&self, id: &str) {
        let Some(rec) = self.get(id) else { return };
        match rec.kind {
            Kind::Http => {
                if let Some(dl) = self.active.lock().unwrap().get(id) {
                    dl.cancel();
                }
                if rec.status == Status::Queued || self.active.lock().unwrap().contains_key(id) {
                    self.set_status(id, Status::Paused);
                }
            }
            Kind::Video => {
                if let Some(j) = self.videos.lock().unwrap().get(id) {
                    j.stop();
                }
                self.set_status(id, Status::Paused);
            }
            Kind::Torrent => {
                if let (Ok(t), Some(h)) = (self.torrents().await, rec.torrent_hash.as_deref()) {
                    let _ = t.pause(h).await;
                }
                self.set_status(id, Status::Paused);
            }
        }
        self.save();
    }

    pub async fn pause_all(&self) {
        let ids: Vec<String> = self.data.lock().unwrap().downloads.iter()
            .filter(|r| matches!(r.status, Status::Downloading | Status::Queued))
            .map(|r| r.id.clone()).collect();
        for id in ids {
            self.pause(&id).await;
        }
    }

    pub async fn resume_all(&self) {
        let ids: Vec<String> = self.data.lock().unwrap().downloads.iter().rev()
            .filter(|r| matches!(r.status, Status::Paused | Status::Error))
            .map(|r| r.id.clone()).collect();
        for id in ids {
            let _ = self.resume(&id).await;
        }
    }

    pub async fn remove(&self, id: &str, delete_file: bool) {
        let Some(rec) = self.get(id) else { return };
        match rec.kind {
            Kind::Http => {
                if let Some(dl) = self.active.lock().unwrap().remove(id) {
                    dl.cancel();
                }
            }
            Kind::Video => {
                if let Some(j) = self.videos.lock().unwrap().remove(id) {
                    j.stop();
                }
            }
            Kind::Torrent => {
                if let (Ok(t), Some(h)) = (self.torrents().await, rec.torrent_hash.as_deref()) {
                    let _ = t.remove(h, delete_file).await;
                }
            }
        }
        {
            let mut d = self.data.lock().unwrap();
            d.downloads.retain(|r| r.id != id);
        }
        if rec.kind == Kind::Http {
            if let Some(p) = rec.file_path.as_ref().map(PathBuf::from) {
                let _ = std::fs::remove_file(mdm_engine::state::state_path(&p));
                if delete_file || rec.status != Status::Completed {
                    let _ = std::fs::remove_file(&p);
                }
            }
        }
        self.save();
    }

    pub fn set_download_speed_limit(&self, id: &str, limit_kb: u64) {
        self.update(id, |r| r.speed_limit_kb = limit_kb);
        let limit = (limit_kb > 0).then(|| limit_kb * 1024);
        if let Some(dl) = self.active.lock().unwrap().get(id) {
            dl.set_speed_limit(limit);
        }
        if let Some(j) = self.videos.lock().unwrap().get(id) {
            j.set_speed_limit(limit);
        }
        self.save();
    }

    pub fn clear_completed(&self) {
        self.data.lock().unwrap().downloads.retain(|r| r.status != Status::Completed);
        self.save();
    }

    pub fn has_active(&self) -> bool {
        !self.active.lock().unwrap().is_empty()
            || !self.videos.lock().unwrap().is_empty()
            || self.data.lock().unwrap().downloads.iter().any(|r| r.kind == Kind::Torrent && r.status == Status::Downloading)
    }

    // ------------------------------------------------------------------ Tick

    /// One poll of every running download; returns whether anything is running.
    pub fn tick(&self) -> bool {
        let mut finished = false;
        let mut total_speed = 0u64;
        {
            let mut active = self.active.lock().unwrap();
            let mut videos = self.videos.lock().unwrap();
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
                if let Some(srv) = &snap.server {
                    let geo = srv.ip.and_then(mdm_geo::country);
                    r.server = Some(ServerInfo {
                        country_code: geo.map(|c| c.code().to_string()),
                        flag_x: geo.and_then(|c| c.flag_cell()).map(|(x, _)| x),
                        flag_y: geo.and_then(|c| c.flag_cell()).map(|(_, y)| y),
                        rtt_ms: srv.rtt.map(|d| d.as_millis() as u64),
                        cdn: srv.cdn.map(str::to_string),
                    });
                }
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
                r.conns = snap.connections.iter().enumerate().map(|(i, c)| ConnInfo {
                    id: (i + 1) as u32,
                    downloaded: c.downloaded,
                    speed: c.speed,
                    status: match &c.status {
                        ConnStatus::Connecting => "Conectando...".into(),
                        ConnStatus::Receiving => "Recebendo dados...".into(),
                        ConnStatus::Retrying(_) => "Tentando novamente...".into(),
                        ConnStatus::Finished => "Concluído".into(),
                        ConnStatus::Failed(_) => "Falhou".into(),
                        ConnStatus::Retired { .. } => "Encerrada".into(),
                    },
                }).collect();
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

            // Video jobs.
            let mut video_done = Vec::new();
            for (id, job) in videos.iter() {
                let p = job.progress();
                let Some(r) = d.downloads.iter_mut().find(|r| &r.id == id) else {
                    video_done.push(id.clone());
                    continue;
                };
                r.downloaded_bytes = p.downloaded;
                r.total_bytes = p.total.or(r.total_bytes);
                match p.state {
                    video_mod::State::Running => {
                        let sp = p.speed.max(0.0) as u64;
                        r.speed_bps = sp;
                        total_speed += sp;
                        r.eta_secs = match (r.total_bytes, sp) {
                            (Some(t), s) if s > 0 => Some(t.saturating_sub(r.downloaded_bytes) / s),
                            _ => None,
                        };
                    }
                    video_mod::State::Done(path) => {
                        r.status = Status::Completed;
                        r.completed_at = Some(now());
                        r.file_path = Some(path.to_string_lossy().into_owned());
                        if let Some(n) = path.file_name().and_then(|n| n.to_str()) {
                            r.filename = n.into();
                        }
                        r.speed_bps = 0;
                        r.eta_secs = None;
                        if let Some(t) = r.total_bytes { r.downloaded_bytes = t.max(r.downloaded_bytes); }
                        video_done.push(id.clone());
                    }
                    video_mod::State::Failed(e) => {
                        r.status = Status::Error;
                        r.error = Some(e);
                        r.speed_bps = 0;
                        r.eta_secs = None;
                        video_done.push(id.clone());
                    }
                    video_mod::State::Stopped => {
                        if r.status == Status::Downloading {
                            r.status = Status::Paused;
                        }
                        r.speed_bps = 0;
                        r.eta_secs = None;
                        video_done.push(id.clone());
                    }
                }
            }
            for id in &video_done {
                videos.remove(id);
                finished = true;
            }

            // Torrents.
            if let Some(t) = self.torrents.get() {
                for r in d.downloads.iter_mut().filter(|r| r.kind == Kind::Torrent && r.status == Status::Downloading) {
                    let Some(h) = r.torrent_hash.clone() else { continue };
                    match t.stats(&h) {
                        Ok(s) => {
                            r.downloaded_bytes = s.done;
                            r.total_bytes = Some(s.total);
                            r.peers_live = s.peers_live as u32;
                            r.peers_seen = s.peers_seen as u32;
                            r.uploaded_bytes = s.uploaded;
                            r.upload_bps = s.up_speed.max(0.0) as u64;
                            let sp = s.down_speed.max(0.0) as u64;
                            r.speed_bps = sp;
                            total_speed += sp;
                            r.eta_secs = if sp > 0 { Some(s.total.saturating_sub(s.done) / sp) } else { None };
                            match s.phase {
                                Phase::Finished => {
                                    r.status = Status::Completed;
                                    r.completed_at = Some(now());
                                    r.speed_bps = 0;
                                    r.eta_secs = None;
                                    finished = true;
                                }
                                Phase::Paused => {
                                    r.status = Status::Paused;
                                    r.speed_bps = 0;
                                }
                                Phase::Error => {
                                    r.status = Status::Error;
                                    r.error = s.error.clone().or(Some("Torrent failed".into()));
                                    r.speed_bps = 0;
                                    finished = true;
                                }
                                _ => {}
                            }
                        }
                        Err(_) => {}
                    }
                }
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
            .filter(|r| r.status == Status::Queued && r.kind == Kind::Http).map(|r| r.id.clone()).collect();
        for id in queued {
            if self.active.lock().unwrap().len() as u32 >= self.settings().max_concurrent {
                break;
            }
            let _ = self.resume_http(&id);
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
        assert_eq!(category_for("a.torrent"), "torrent");
        assert_eq!(category_for("noext"), "other");
    }

    #[test]
    fn stems_are_safe() {
        assert_eq!(sanitize_stem("a/b:c?.. "), "a_b_c_");
        assert_eq!(sanitize_stem("   "), "video");
        assert_eq!(sanitize_stem(&"x".repeat(300)).len(), 120);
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

    #[tokio::test]
    async fn add_paused_then_remove() {
        let dir = tempfile::tempdir().unwrap();
        let m = Manager::load(dir.path());
        let r = m.add("https://example.com/f/file.zip", "", "C:/tmp", 4, false, None, "").unwrap();
        assert_eq!(r.filename, "file.zip");
        assert_eq!(r.category, "archive");
        assert_eq!(m.overview().downloads[0].status, Status::Paused);
        assert!(m.add("magnet:?xt=1", "", "C:/tmp", 4, false, None, "").is_err());
        m.remove(&r.id, false).await;
        assert!(m.overview().downloads.is_empty());
    }

    #[tokio::test]
    async fn add_started_spawns_without_panic() {
        let dir = tempfile::tempdir().unwrap();
        let m = Manager::load(dir.path());
        let r = m
            .add(
                "https://example.com/test.bin",
                "test.bin",
                &dir.path().to_string_lossy(),
                4,
                true,
                None,
                "",
            )
            .unwrap();
        assert_eq!(r.status, Status::Downloading);
        assert!(m.has_active());
        m.pause(&r.id).await;
        m.remove(&r.id, false).await;
    }
}
