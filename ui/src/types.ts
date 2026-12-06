export type Status = "queued" | "downloading" | "paused" | "completed" | "error";
export type Kind = "http" | "torrent" | "video";
export type Category = "torrent" | "video" | "audio" | "image" | "document" | "archive" | "program" | "other";

export interface Segment { start: number; cursor: number; end: number }
export interface ConnInfo { id: number; downloaded: number; speed: number; status: string }
export interface ServerInfo { countryCode: string | null; flagX: number | null; flagY: number | null; rttMs: number | null; cdn: string | null }

export interface DownloadRecord {
  id: string;
  url: string;
  filename: string;
  saveDir: string;
  filePath: string | null;
  category: Category;
  status: Status;
  totalBytes: number | null;
  downloadedBytes: number;
  speedBps: number;
  etaSecs: number | null;
  connections: number;
  activeConnections: number;
  resumable: boolean | null;
  segments: Segment[];
  error: string | null;
  createdAt: number;
  completedAt: number | null;
  kind: Kind;
  torrentHash: string | null;
  peersLive: number;
  peersSeen: number;
  uploadBps: number;
  uploadedBytes: number;
  videoSelector: string | null;
  description: string;
  conns: ConnInfo[];
  speedLimitKb: number;
  server: ServerInfo | null;
}

export interface Overview {
  downloads: DownloadRecord[];
  speedHistory: number[];
  totalSpeed: number;
}

export interface Settings {
  downloadDir: string;
  connections: number;
  maxConcurrent: number;
  speedLimitKb: number;
  theme: "dark" | "light" | "system";
  categoryDirs: Record<string, string>;
}

export interface ProbeOut {
  url: string;
  filename: string;
  size: number | null;
  category: Category;
  webPage: boolean;
}

export interface TorrentFile { index: number; path: string; size: number }
export interface TorrentProbe { infoHash: string; name: string; totalBytes: number; files: TorrentFile[] }
export interface VideoChoice { label: string; selector: string; ext: string; size: number | null; approx: boolean; height: number | null; fps: number | null; codec: string | null }
export interface VideoProbe { url: string; title: string; durationSecs: number | null; choices: VideoChoice[] }
export interface HelpersStatus { ytdlp: string | null; ffmpeg: string | null }
