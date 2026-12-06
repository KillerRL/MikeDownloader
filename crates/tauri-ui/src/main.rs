#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]

mod manager;

use manager::{Manager, Overview, ProbeOut, Record, Settings};
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tauri::{Emitter, Manager as _, State};

struct App {
    mgr: Manager,
    dirty: Arc<AtomicBool>,
}

impl App {
    fn touch(&self) {
        self.dirty.store(true, Ordering::Relaxed);
    }
}

#[tauri::command]
async fn probe_url(url: String) -> Result<ProbeOut, String> {
    let parsed = url::Url::parse(url.trim()).map_err(|e| e.to_string())?;
    let info = mdm_engine::probe(parsed, Default::default(), &mdm_engine::Options::default())
        .await
        .map_err(|e| e.to_string())?;
    Ok(ProbeOut {
        url: info.final_url.to_string(),
        category: manager::category_for(&info.file_name).into(),
        filename: info.file_name,
        size: info.size,
        web_page: info.web_page,
    })
}

#[tauri::command]
fn add_download(
    app: State<App>,
    url: String,
    filename: String,
    save_dir: String,
    connections: u32,
    start_now: bool,
) -> Result<Record, String> {
    let r = app.mgr.add(&url, &filename, &save_dir, connections, start_now);
    app.touch();
    r
}

#[tauri::command]
fn pause_download(app: State<App>, id: String) {
    app.mgr.pause(&id);
    app.touch();
}

#[tauri::command]
fn resume_download(app: State<App>, id: String) -> Result<(), String> {
    let r = app.mgr.resume(&id);
    app.touch();
    r
}

#[tauri::command]
fn remove_download(app: State<App>, id: String, delete_file: bool) {
    app.mgr.remove(&id, delete_file);
    app.touch();
}

#[tauri::command]
fn pause_all(app: State<App>) {
    app.mgr.pause_all();
    app.touch();
}

#[tauri::command]
fn resume_all(app: State<App>) {
    app.mgr.resume_all();
    app.touch();
}

#[tauri::command]
fn clear_completed(app: State<App>) {
    app.mgr.clear_completed();
    app.touch();
}

#[tauri::command]
fn list_downloads(app: State<App>) -> Overview {
    app.mgr.overview()
}

#[tauri::command]
fn get_settings(app: State<App>) -> Settings {
    app.mgr.settings()
}

#[tauri::command]
fn update_settings(app: State<App>, settings: Settings) -> Settings {
    let s = app.mgr.update_settings(settings);
    app.touch();
    s
}

#[tauri::command]
fn open_path(path: String, reveal: bool) -> Result<(), String> {
    let p = PathBuf::from(&path);
    let target = if reveal {
        p.parent().map(PathBuf::from).unwrap_or(p)
    } else {
        p
    };
    open::that(target).map_err(|e| e.to_string())
}

#[tauri::command]
async fn pick_folder(start: Option<String>) -> Option<String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut d = mdm_filedialog::FileDialog::new().set_title("Choose folder");
        if let Some(s) = start {
            d = d.set_directory(s);
        }
        d.pick_folder().map(|p| p.to_string_lossy().into_owned())
    })
    .await
    .ok()
    .flatten()
}

fn main() {
    let data_dir = dirs::data_local_dir()
        .unwrap_or_else(|| PathBuf::from("."))
        .join("MikeDownloader");
    let mgr = Manager::load(&data_dir);
    let dirty = Arc::new(AtomicBool::new(true));

    tauri::Builder::default()
        .manage(App { mgr: mgr.clone(), dirty: dirty.clone() })
        .setup(move |app| {
            let handle = app.handle().clone();
            tauri::async_runtime::spawn(async move {
                let mut ticker = tokio::time::interval(Duration::from_millis(250));
                loop {
                    ticker.tick().await;
                    let active = mgr.tick();
                    if active || dirty.swap(false, Ordering::Relaxed) {
                        let _ = handle.emit("downloads:state", mgr.overview());
                    }
                }
            });
            let _ = app.get_webview_window("main");
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            probe_url,
            add_download,
            pause_download,
            resume_download,
            remove_download,
            pause_all,
            resume_all,
            clear_completed,
            list_downloads,
            get_settings,
            update_settings,
            open_path,
            pick_folder
        ])
        .run(tauri::generate_context!())
        .expect("error while running MikeDownloader");
}
