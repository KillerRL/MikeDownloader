#![windows_subsystem = "windows"]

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
#[allow(clippy::too_many_arguments)]
async fn add_download(
    handle: tauri::AppHandle,
    app: State<'_, App>,
    url: String,
    filename: String,
    save_dir: String,
    connections: u32,
    start_now: bool,
    category: Option<String>,
    description: Option<String>,
) -> Result<Record, String> {
    let r = app.mgr.add(
        &url,
        &filename,
        &save_dir,
        connections,
        start_now,
        category.as_deref(),
        description.as_deref().unwrap_or(""),
    );
    app.touch();
    let _ = handle.emit("downloads:state", app.mgr.overview());
    r
}

#[tauri::command]
async fn pause_download(app: State<'_, App>, id: String) -> Result<(), String> {
    app.mgr.pause(&id).await;
    app.touch();
    Ok(())
}

#[tauri::command]
async fn resume_download(app: State<'_, App>, id: String) -> Result<(), String> {
    let r = app.mgr.resume(&id).await;
    app.touch();
    r
}

#[tauri::command]
async fn remove_download(app: State<'_, App>, id: String, delete_file: bool) -> Result<(), String> {
    app.mgr.remove(&id, delete_file).await;
    app.touch();
    Ok(())
}

#[tauri::command]
async fn pause_all(app: State<'_, App>) -> Result<(), String> {
    app.mgr.pause_all().await;
    app.touch();
    Ok(())
}

#[tauri::command]
async fn resume_all(app: State<'_, App>) -> Result<(), String> {
    app.mgr.resume_all().await;
    app.touch();
    Ok(())
}

#[tauri::command]
async fn pick_torrent_file() -> Option<String> {
    tauri::async_runtime::spawn_blocking(|| {
        mdm_filedialog::FileDialog::new()
            .set_title("Open .torrent")
            .add_filter("Torrent", &["torrent"])
            .pick_file()
            .map(|p| p.to_string_lossy().into_owned())
    })
    .await
    .ok()
    .flatten()
}

#[tauri::command]
async fn probe_torrent(app: State<'_, App>, source: String) -> Result<manager::TorrentProbeOut, String> {
    app.mgr.probe_torrent(&source).await
}

#[tauri::command]
async fn add_torrent(
    app: State<'_, App>,
    info_hash: String,
    save_dir: String,
    files: Option<Vec<usize>>,
    start_now: bool,
) -> Result<Record, String> {
    let r = app.mgr.add_torrent(&info_hash, &save_dir, files, start_now).await;
    app.touch();
    r
}

#[tauri::command]
fn get_helpers_status(app: State<App>) -> manager::HelpersStatus {
    app.mgr.helpers_status()
}

#[tauri::command]
async fn install_helpers(app: State<'_, App>) -> Result<manager::HelpersStatus, String> {
    app.mgr.install_helpers().await
}

#[tauri::command]
async fn probe_video(app: State<'_, App>, url: String) -> Result<manager::VideoProbeOut, String> {
    app.mgr.probe_video(&url).await
}

#[tauri::command]
#[allow(clippy::too_many_arguments)]
async fn add_video(
    handle: tauri::AppHandle,
    app: State<'_, App>,
    url: String,
    title: String,
    selector: String,
    ext: String,
    save_dir: String,
    expected_size: Option<u64>,
    start_now: bool,
) -> Result<Record, String> {
    let r = app.mgr.add_video(&url, &title, &selector, &ext, &save_dir, expected_size, start_now);
    app.touch();
    let _ = handle.emit("downloads:state", app.mgr.overview());
    r
}
#[tauri::command]
fn set_download_speed_limit(handle: tauri::AppHandle, app: State<App>, id: String, limit_kb: u64) {
    app.mgr.set_download_speed_limit(&id, limit_kb);
    app.touch();
    let _ = handle.emit("downloads:state", app.mgr.overview());
}

#[tauri::command]
async fn open_progress_window(
    handle: tauri::AppHandle,
    id: String,
    title: Option<String>,
) -> Result<(), String> {
    let safe: String = id
        .chars()
        .map(|c| if c.is_ascii_alphanumeric() || c == '-' { c } else { '_' })
        .collect();
    let label = format!("progress-{safe}");
    if let Some(w) = handle.get_webview_window(&label) {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
        return Ok(());
    }
    tauri::WebviewWindowBuilder::new(
        &handle,
        &label,
        tauri::WebviewUrl::App(format!("index.html?progress={id}").into()),
    )
    .title(title.unwrap_or_else(|| "Status do download".into()))
    .inner_size(540.0, 465.0)
    .min_inner_size(460.0, 220.0)
    .resizable(true)
    .center()
    .build()
    .map_err(|e| e.to_string())?;
    Ok(())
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
            tauri::WebviewWindowBuilder::new(
                app,
                "main",
                tauri::WebviewUrl::App("index.html".into()),
            )
            .title("MikeDownloader")
            .inner_size(1180.0, 760.0)
            .min_inner_size(520.0, 520.0)
            .center()
            .build()?;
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
            pick_folder,
            pick_torrent_file,
            probe_torrent,
            add_torrent,
            get_helpers_status,
            install_helpers,
            probe_video,
            add_video,
            set_download_speed_limit,
            open_progress_window
        ])
        .run(tauri::generate_context!())
        .expect("error while running MikeDownloader");
}
