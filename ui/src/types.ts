export type Status = "queued" | "downloading" | "paused" | "completed" | "error";
export type Category = "video" | "audio" | "image" | "document" | "archive" | "program" | "other";

export interface Segment { start: number; cursor: number; end: number }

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
}

export interface ProbeOut {
  url: string;
  filename: string;
  size: number | null;
  category: Category;
  webPage: boolean;
}
