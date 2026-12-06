import { X } from "lucide-react";
import type { DownloadRecord } from "../types";
import { bytes, eta, speed } from "../format";
import { pct } from "./DownloadCard";

function Row({ k, v }: { k: string; v: React.ReactNode }) {
  return (
    <div className="flex justify-between gap-4 border-b border-line py-2 text-sm last:border-0">
      <span className="text-muted">{k}</span>
      <span className="num min-w-0 break-all text-right">{v}</span>
    </div>
  );
}

export function InspectorPanel({ d, onClose }: { d: DownloadRecord; onClose: () => void }) {
  const total = d.totalBytes ?? 0;
  return (
    <aside className="anim-slide fixed inset-y-0 right-0 z-40 flex w-full max-w-sm flex-col border-l border-line bg-panel shadow-2xl xl:static xl:z-auto xl:shadow-none">
      <div className="flex items-center justify-between border-b border-line px-4 py-3">
        <h3 className="truncate font-semibold" title={d.filename}>{d.filename}</h3>
        <button className="btn btn-icon" onClick={onClose} aria-label="Fechar"><X size={16} /></button>
      </div>
      <div className="flex-1 overflow-y-auto p-4">
        <div className="mb-4">
          <div className="mb-1 text-xs uppercase tracking-wider text-muted">Segmentos</div>
          <div className="relative h-6 overflow-hidden rounded-lg bg-line">
            {total > 0 && d.segments.map((s, i) => (
              <div key={i} className="bar-fill absolute inset-y-0" style={{ left: `${(s.start / total) * 100}%`, width: `${(Math.max(0, s.cursor - s.start) / total) * 100}%`, opacity: 0.55 + (i % 2) * 0.35 }} />
            ))}
            {d.status === "completed" && <div className="absolute inset-0" style={{ background: "var(--ok)" }} />}
          </div>
        </div>
        <Row k="Progresso" v={`${pct(d).toFixed(1)}%`} />
        <Row k="Baixado" v={`${bytes(d.downloadedBytes)} / ${bytes(d.totalBytes)}`} />
        <Row k="Velocidade" v={d.status === "downloading" ? speed(d.speedBps) : "—"} />
        <Row k="Tempo restante" v={eta(d.etaSecs)} />
        <Row k="Conexões" v={d.kind === "http" ? `${d.activeConnections} ativas / ${d.connections}` : "—"} />
        {d.kind === "torrent" && <>
          <Row k="Peers" v={`${d.peersLive} ativos / ${d.peersSeen} vistos`} />
          <Row k="Upload" v={`${speed(d.uploadBps)} · ${bytes(d.uploadedBytes)} enviados`} />
        </>}
        <Row k="Tipo" v={d.kind === "torrent" ? "Torrent" : d.kind === "video" ? "Vídeo (yt-dlp)" : "HTTP / FTP"} />
        <Row k="Retomável" v={d.resumable == null ? "—" : d.resumable ? "Sim" : "Não"} />
        <Row k="Link" v={d.url} />
        <Row k="Arquivo" v={d.filePath ?? d.saveDir} />
        {d.description && <Row k="Descrição" v={d.description} />}
        {d.error && <Row k="Erro" v={<span className="text-err">{d.error}</span>} />}
      </div>
    </aside>
  );
}
