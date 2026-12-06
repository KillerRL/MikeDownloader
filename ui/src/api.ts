import type { DownloadRecord, HelpersStatus, Overview, ProbeOut, Settings, TorrentProbe, VideoProbe } from "./types";

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

type Listener = (o: Overview) => void;

async function call<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

/* ---------- Browser preview mock (outside Tauri) ---------- */
let mockSettings: Settings = { downloadDir: "C:\\Users\\you\\Downloads", connections: 8, maxConcurrent: 3, speedLimitKb: 0, theme: "dark", categoryDirs: {} };
const mock: { list: DownloadRecord[]; hist: number[]; listeners: Set<Listener> } = { list: [], hist: Array(60).fill(0), listeners: new Set() };
const mk = (id: string, filename: string, cat: DownloadRecord["category"], total: number, done: number, status: DownloadRecord["status"]): DownloadRecord => ({
  id, url: `https://example.com/files/${filename}`, filename, saveDir: mockSettings.downloadDir, filePath: null, category: cat, status,
  totalBytes: total, downloadedBytes: done, speedBps: 0, etaSecs: null, connections: 8, activeConnections: 0, resumable: true,
  segments: [], error: status === "error" ? "Connection reset by server" : null, createdAt: Date.now() / 1000 - 600, completedAt: status === "completed" ? Date.now() / 1000 - 60 : null,
  kind: "http", torrentHash: null, peersLive: 0, peersSeen: 0, uploadBps: 0, uploadedBytes: 0, videoSelector: null, description: "", conns: [], speedLimitKb: 0, server: null,
});
function seed() {
  if (mock.list.length) return;
  mock.list = [
    mk("1", "ubuntu-24.04-desktop-amd64.iso", "archive", 6.2e9, 2.1e9, "downloading"),
    mk("2", "conference-keynote-4k.mp4", "video", 1.8e9, 0.4e9, "downloading"),
    mk("3", "design-system-assets.zip", "archive", 320e6, 320e6, "completed"),
    mk("4", "annual-report-2026.pdf", "document", 18e6, 6e6, "paused"),
    mk("5", "album-lossless.flac", "audio", 540e6, 0, "queued"),
    mk("6", "broken-link.exe", "program", 0, 0, "error"),
  ];
}
function emit() { const o = overviewMock(); mock.listeners.forEach((l) => l(o)); }
function overviewMock(): Overview {
  return { downloads: mock.list, speedHistory: mock.hist, totalSpeed: mock.hist[mock.hist.length - 1] ?? 0 };
}
let timer: number | undefined;
function startMock() {
  if (timer) return;
  timer = window.setInterval(() => {
    let total = 0;
    mock.list = mock.list.map((d) => {
      if (d.status !== "downloading" || !d.totalBytes) return d;
      const speed = 6e6 + Math.random() * 6e6;
      total += speed;
      const downloadedBytes = Math.min(d.totalBytes, d.downloadedBytes + speed / 4);
      const done = downloadedBytes >= d.totalBytes;
      const seg = Array.from({ length: d.connections }, (_, i) => {
        const size = d.totalBytes! / d.connections, start = i * size;
        return { start, end: start + size, cursor: start + Math.min(size, (downloadedBytes / d.totalBytes!) * size * (0.85 + (i % 3) * 0.1)) };
      });
      return { ...d, downloadedBytes, speedBps: done ? 0 : speed, activeConnections: done ? 0 : d.connections, segments: seg,
        etaSecs: done ? null : Math.round((d.totalBytes - downloadedBytes) / speed), status: done ? "completed" : "downloading", completedAt: done ? Date.now() / 1000 : null };
    });
    mock.hist = [...mock.hist.slice(1), total];
    emit();
  }, 250);
}

export const api = {
  async list(): Promise<Overview> {
    if (inTauri) return call("list_downloads");
    seed(); startMock(); return overviewMock();
  },
  async subscribe(l: Listener): Promise<() => void> {
    if (inTauri) {
      const { listen } = await import("@tauri-apps/api/event");
      const un = await listen<Overview>("downloads:state", (e) => l(e.payload));
      return un;
    }
    mock.listeners.add(l);
    return () => mock.listeners.delete(l);
  },
  async settings(): Promise<Settings> { return inTauri ? call("get_settings") : mockSettings; },
  async updateSettings(settings: Settings): Promise<Settings> {
    if (inTauri) return call("update_settings", { settings });
    mockSettings = settings; return settings;
  },
  async probe(url: string): Promise<ProbeOut> {
    if (inTauri) return call("probe_url", { url });
    await new Promise((r) => setTimeout(r, 600));
    const name = decodeURIComponent(url.split("?")[0].split("/").pop() || "download");
    return { url, filename: name, size: 48_000_000, category: "other", webPage: false };
  },
  async add(a: { url: string; filename: string; saveDir: string; connections: number; startNow: boolean; category?: string; description?: string }): Promise<DownloadRecord | null> {
    if (inTauri) return call<DownloadRecord>("add_download", a);
    const rec = { ...mk(String(Date.now()), a.filename || "download", (a.category as DownloadRecord["category"]) || "other", 48e6, 0, a.startNow ? "downloading" : "paused"), url: a.url, connections: a.connections, description: a.description ?? "" };
    mock.list = [rec, ...mock.list]; emit(); return rec;
  },
  async pause(id: string) { if (inTauri) await call("pause_download", { id }); else this.patch(id, "paused"); },
  async resume(id: string) { if (inTauri) await call("resume_download", { id }); else this.patch(id, "downloading"); },
  async remove(id: string, deleteFile = false) {
    if (inTauri) await call("remove_download", { id, deleteFile }); else { mock.list = mock.list.filter((d) => d.id !== id); emit(); }
  },
  async pauseAll() { if (inTauri) await call("pause_all"); else { mock.list = mock.list.map((d) => d.status === "downloading" ? { ...d, status: "paused", speedBps: 0 } : d); emit(); } },
  async resumeAll() { if (inTauri) await call("resume_all"); else { mock.list = mock.list.map((d) => d.status === "paused" ? { ...d, status: "downloading" } : d); emit(); } },
  async clearCompleted() { if (inTauri) await call("clear_completed"); else { mock.list = mock.list.filter((d) => d.status !== "completed"); emit(); } },
  async openPath(path: string, reveal: boolean) { if (inTauri) await call("open_path", { path, reveal }); },
  async pickFolder(start?: string): Promise<string | null> { return inTauri ? call("pick_folder", { start }) : null; },
  async pickTorrentFile(): Promise<string | null> { return inTauri ? call("pick_torrent_file") : null; },
  async probeTorrent(source: string): Promise<TorrentProbe> {
    if (inTauri) return call("probe_torrent", { source });
    await new Promise((r) => setTimeout(r, 700));
    return { infoHash: "abc", name: "Sample.Torrent.Collection", totalBytes: 3.2e9, files: [
      { index: 0, path: "movie.mkv", size: 2.9e9 }, { index: 1, path: "extras/making-of.mp4", size: 280e6 }, { index: 2, path: "readme.txt", size: 4e3 }] };
  },
  async addTorrent(a: { infoHash: string; saveDir: string; files: number[] | null; startNow: boolean }): Promise<DownloadRecord | null> {
    if (inTauri) return call<DownloadRecord>("add_torrent", a);
    const rec = { ...mk(String(Date.now()), "Sample.Torrent.Collection", "torrent", 3.2e9, 0, "downloading"), kind: "torrent" as const, peersLive: 12, peersSeen: 40 };
    mock.list = [rec, ...mock.list]; emit(); return rec;
  },
  async helpersStatus(): Promise<HelpersStatus> { return inTauri ? call("get_helpers_status") : { ytdlp: "2026.10.26", ffmpeg: "7.1" }; },
  async installHelpers(): Promise<HelpersStatus> { return inTauri ? call("install_helpers") : { ytdlp: "2026.10.26", ffmpeg: "7.1" }; },
  async probeVideo(url: string): Promise<VideoProbe> {
    if (inTauri) return call("probe_video", { url });
    await new Promise((r) => setTimeout(r, 700));
    return { url, title: "Sample video", durationSecs: 754, choices: [
      { label: "1080p · H.264", selector: "bv*[height<=1080]+ba", ext: "mp4", size: 410e6, approx: true, height: 1080, fps: 30, codec: "H.264" },
      { label: "720p · H.264", selector: "bv*[height<=720]+ba", ext: "mp4", size: 210e6, approx: true, height: 720, fps: 30, codec: "H.264" },
      { label: "Somente áudio", selector: "ba", ext: "m4a", size: 12e6, approx: true, height: null, fps: null, codec: null }] };
  },
  async addVideo(a: { url: string; title: string; selector: string; ext: string; saveDir: string; expectedSize: number | null; startNow: boolean }): Promise<DownloadRecord | null> {
    if (inTauri) return call<DownloadRecord>("add_video", a);
    const rec = { ...mk(String(Date.now()), `${a.title}.${a.ext}`, "video", a.expectedSize ?? 100e6, 0, "downloading"), kind: "video" as const };
    mock.list = [rec, ...mock.list]; emit(); return rec;
  },
  async openProgressWindow(id: string, title?: string): Promise<void> {
    if (inTauri) await call("open_progress_window", { id, title });
  },
  async setDownloadSpeedLimit(id: string, limitKb: number): Promise<void> {
    if (inTauri) await call("set_download_speed_limit", { id, limitKb });
  },
  patch(id: string, status: DownloadRecord["status"]) {
    mock.list = mock.list.map((d) => (d.id === id ? { ...d, status, speedBps: 0 } : d)); emit();
  },
};
