import { Copy, FolderOpen, Pause, Play, RotateCcw, Trash2, ExternalLink } from "lucide-react";
import type { DownloadRecord } from "../types";
import { CatIcon, ago, bytes, catColor, eta, host, speed } from "../format";
import { api } from "../api";

export function pct(d: DownloadRecord): number {
  if (d.status === "completed") return 100;
  if (!d.totalBytes) return 0;
  return Math.min(100, (d.downloadedBytes / d.totalBytes) * 100);
}

const LABEL: Record<DownloadRecord["status"], { t: string; c: string }> = {
  queued: { t: "Na fila", c: "var(--warn)" },
  downloading: { t: "Baixando", c: "var(--accent)" },
  paused: { t: "Pausado", c: "var(--muted)" },
  completed: { t: "Concluído", c: "var(--ok)" },
  error: { t: "Erro", c: "var(--err)" },
};

function Act({ title, onClick, children, danger }: { title: string; onClick: () => void; children: React.ReactNode; danger?: boolean }) {
  return (
    <button
      title={title}
      aria-label={title}
      onClick={(e) => { e.stopPropagation(); onClick(); }}
      className={`btn btn-icon ${danger ? "hover:!text-err" : ""}`}
    >
      {children}
    </button>
  );
}

export function DownloadCard({ d, selected, onSelect, compact }: { d: DownloadRecord; selected: boolean; onSelect: () => void; compact: boolean }) {
  const p = pct(d);
  const st = LABEL[d.status];
  const active = d.status === "downloading";
  return (
    <div
      onClick={onSelect}
      className={`anim-pop group cursor-pointer rounded-2xl border bg-card transition-colors hover:bg-hover ${compact ? "p-3" : "p-4"} ${selected ? "border-accent" : "border-line"}`}
    >
      <div className="flex items-start gap-3">
        <div className="grid h-10 w-10 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, ${catColor(d.category)} 16%, transparent)` }}>
          <CatIcon cat={d.category} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <div className="truncate font-medium" title={d.filename}>{d.filename}</div>
            <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium" style={{ color: st.c, background: `color-mix(in srgb, ${st.c} 14%, transparent)` }}>{st.t}</span>
            {d.kind !== "http" && <span className="shrink-0 rounded-full border border-line px-2 py-0.5 text-[11px] text-muted">{d.kind === "torrent" ? "Torrent" : "yt-dlp"}</span>}
          </div>
          <div className="truncate text-xs text-muted">{host(d.url)} · {ago(d.createdAt)}</div>
        </div>
        <div className="flex shrink-0 gap-1.5 opacity-100 sm:opacity-0 sm:transition-opacity sm:group-hover:opacity-100 sm:focus-within:opacity-100">
          {d.status === "downloading" || d.status === "queued" ? (
            <Act title="Pausar" onClick={() => api.pause(d.id)}><Pause size={15} /></Act>
          ) : d.status === "error" ? (
            <Act title="Tentar de novo" onClick={() => api.resume(d.id)}><RotateCcw size={15} /></Act>
          ) : d.status === "paused" ? (
            <Act title="Continuar" onClick={() => api.resume(d.id)}><Play size={15} /></Act>
          ) : null}
          {d.status === "completed" && d.filePath && (
            <>
              <Act title="Abrir arquivo" onClick={() => api.openPath(d.filePath!, false)}><ExternalLink size={15} /></Act>
              <Act title="Mostrar na pasta" onClick={() => api.openPath(d.filePath!, true)}><FolderOpen size={15} /></Act>
            </>
          )}
          <Act title="Copiar link" onClick={() => navigator.clipboard?.writeText(d.url)}><Copy size={15} /></Act>
          <Act title="Remover" danger onClick={() => api.remove(d.id)}><Trash2 size={15} /></Act>
        </div>
      </div>

      <div className="mt-3 h-1.5 overflow-hidden rounded-full bg-line" role="progressbar" aria-valuenow={Math.round(p)} aria-valuemin={0} aria-valuemax={100}>
        <div
          className={`h-full rounded-full ${active ? "bar-active" : "bar-fill"}`}
          style={{ width: `${p}%`, ...(d.status === "error" ? { background: "var(--err)" } : d.status === "completed" ? { background: "var(--ok)" } : d.status === "paused" ? { background: "var(--muted)" } : {}) }}
        />
      </div>

      <div className="num mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
        <span className="font-medium text-fg">{p.toFixed(p >= 100 ? 0 : 1)}%</span>
        <span>{bytes(d.downloadedBytes)} / {bytes(d.totalBytes)}</span>
        {active && d.kind === "http" && <><span style={{ color: "var(--accent)" }}>{speed(d.speedBps)}</span><span>ETA {eta(d.etaSecs)}</span><span>{d.activeConnections}/{d.connections} conexões</span></>}
        {active && d.kind === "video" && <><span style={{ color: "var(--accent)" }}>{speed(d.speedBps)}</span><span>ETA {eta(d.etaSecs)}</span></>}
        {active && d.kind === "torrent" && <><span style={{ color: "var(--accent)" }}>↓ {speed(d.speedBps)}</span><span>↑ {speed(d.uploadBps)}</span><span>ETA {eta(d.etaSecs)}</span><span>{d.peersLive} peers</span></>}
        {d.status === "error" && <span className="text-err">{d.error}</span>}
      </div>
    </div>
  );
}
