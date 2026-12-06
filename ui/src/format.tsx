import { Archive, Download as Dl, File, FileText, Film, Image, Magnet, Music, Package } from "lucide-react";
import type { Category } from "./types";

export function bytes(n: number | null | undefined): string {
  if (n == null) return "—";
  const u = ["B", "KB", "MB", "GB", "TB"];
  let i = 0, v = n;
  while (v >= 1024 && i < u.length - 1) { v /= 1024; i++; }
  const num = i === 0 ? v.toFixed(0) : v.toFixed(2).replace(".", ",");
  return `${num} ${u[i]}`;
}

export function formatDate(ts: number): string {
  if (!ts) return "—";
  const d = new Date(ts * 1000);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`;
}

export const speed = (n: number) => `${bytes(n)}/s`;

export function eta(s: number | null | undefined): string {
  if (s == null) return "—";
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m ${s % 60}s`;
  return `${Math.floor(s / 3600)}h ${Math.floor((s % 3600) / 60)}m`;
}

export function ago(ts: number): string {
  const d = Date.now() / 1000 - ts;
  if (d < 60) return "agora";
  if (d < 3600) return `${Math.floor(d / 60)} min`;
  if (d < 86400) return `${Math.floor(d / 3600)} h`;
  return `${Math.floor(d / 86400)} d`;
}

export function host(url: string): string {
  try { return new URL(url).host; } catch { return url; }
}

export const CATEGORIES: { id: Category; label: string; color: string }[] = [
  { id: "video", label: "Vídeos", color: "#f472b6" },
  { id: "audio", label: "Áudio", color: "#a78bfa" },
  { id: "image", label: "Imagens", color: "#34d399" },
  { id: "document", label: "Documentos", color: "#60a5fa" },
  { id: "archive", label: "Compactados", color: "#fbbf24" },
  { id: "program", label: "Programas", color: "#fb923c" },
  { id: "torrent", label: "Torrents", color: "#2dd4bf" },
  { id: "other", label: "Outros", color: "#94a3b8" },
];

export const catColor = (c: Category) => CATEGORIES.find((x) => x.id === c)?.color ?? "#94a3b8";

export function CatIcon({ cat, size = 20 }: { cat: Category; size?: number }) {
  const p = { size, color: catColor(cat) };
  switch (cat) {
    case "video": return <Film {...p} />;
    case "audio": return <Music {...p} />;
    case "image": return <Image {...p} />;
    case "document": return <FileText {...p} />;
    case "archive": return <Archive {...p} />;
    case "program": return <Package {...p} />;
    case "torrent": return <Magnet {...p} />;
    default: return <File {...p} />;
  }
}

export const LogoIcon = Dl;
