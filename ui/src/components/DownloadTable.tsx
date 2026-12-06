import { ArrowDown, ArrowUp, DownloadCloud } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { CatIcon, bytes, eta, formatDate, speed } from "../format";
import type { DownloadRecord } from "../types";

export type SortCol = "filename" | "size" | "progress" | "eta" | "speed" | "date";
export type SortDir = "asc" | "desc";

export function pct(d: DownloadRecord): number {
  if (d.status === "completed") return 100;
  if (!d.totalBytes) return 0;
  return Math.min(100, (d.downloadedBytes / d.totalBytes) * 100);
}

export function DownloadTable({
  downloads,
  totalCount,
  selected,
  onSelect,
  onInspect,
  onRedownload,
  sortCol,
  sortDir,
  onSort,
}: {
  downloads: DownloadRecord[];
  totalCount: number;
  selected: Set<string>;
  onSelect: (ids: Set<string>, primary: string | null) => void;
  onInspect: (id: string) => void;
  onRedownload: (d: DownloadRecord) => void;
  sortCol: SortCol;
  sortDir: SortDir;
  onSort: (c: SortCol) => void;
}) {
  const anchor = useRef<string | null>(null);
  const [ctx, setCtx] = useState<{ x: number; y: number; d: DownloadRecord } | null>(null);

  useEffect(() => {
    const close = () => setCtx(null);
    const key = (e: KeyboardEvent) => e.key === "Escape" && setCtx(null);
    window.addEventListener("mousedown", close);
    window.addEventListener("keydown", key);
    return () => {
      window.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", key);
    };
  }, []);

  const clickRow = (e: React.MouseEvent, id: string) => {
    if (e.shiftKey && anchor.current) {
      const a = downloads.findIndex((x) => x.id === anchor.current);
      const b = downloads.findIndex((x) => x.id === id);
      if (a >= 0 && b >= 0) {
        const [lo, hi] = a < b ? [a, b] : [b, a];
        const next = new Set(e.ctrlKey || e.metaKey ? selected : []);
        for (let i = lo; i <= hi; i++) next.add(downloads[i].id);
        onSelect(next, id);
        return;
      }
    }
    if (e.ctrlKey || e.metaKey) {
      const next = new Set(selected);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      anchor.current = id;
      onSelect(next, id);
      return;
    }
    anchor.current = id;
    onSelect(new Set([id]), id);
  };

  const Th = ({ col, label, align = "left", cls = "" }: { col: SortCol; label: string; align?: "left" | "right"; cls?: string }) => (
    <th
      onClick={() => onSort(col)}
      className={`cursor-pointer select-none border-b border-r border-line bg-panel px-2.5 py-1.5 text-[11px] font-medium text-muted last:border-r-0 hover:bg-hover hover:text-fg ${
        align === "right" ? "text-right" : "text-left"
      } ${cls}`}
    >
      <span className="inline-flex items-center gap-1">
        {label}
        {sortCol === col && (sortDir === "asc" ? <ArrowUp size={11} /> : <ArrowDown size={11} />)}
      </span>
    </th>
  );

  if (downloads.length === 0) {
    return (
      <div className="anim-fade grid flex-1 place-items-center bg-bg p-6 text-center">
        <div>
          <div className="mx-auto mb-3 grid h-14 w-14 place-items-center rounded-2xl bg-card text-muted">
            <DownloadCloud size={26} />
          </div>
          <div className="font-semibold">{totalCount ? "Nenhum item neste filtro" : "Nenhum download ainda"}</div>
          <p className="mt-1 text-xs text-muted">
            Cole um link (Ctrl+V), arraste-o aqui ou clique em “Adicionar”.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="relative flex-1 overflow-auto bg-bg">
      <table className="w-full border-collapse text-xs">
        <thead className="sticky top-0 z-10 shadow-sm">
          <tr>
            <Th col="filename" label="Nome de arquivo" cls="min-w-[240px]" />
            <Th col="size" label="Tamanho" align="right" cls="w-24" />
            <Th col="progress" label="Progresso" cls="w-36" />
            <Th col="eta" label="Tempo res..." align="right" cls="w-24 hidden sm:table-cell" />
            <Th col="speed" label="Taxa de transf..." align="right" cls="w-28" />
            <Th col="date" label="Data da última tentativa" align="right" cls="w-40 hidden lg:table-cell" />
          </tr>
        </thead>
        <tbody>
          {downloads.map((d, idx) => {
            const isSel = selected.has(d.id);
            const p = pct(d);
            const active = d.status === "downloading";
            return (
              <tr
                key={d.id}
                onClick={(e) => clickRow(e, d.id)}
                onDoubleClick={() => {
                  if (d.status === "completed" && d.filePath) api.openPath(d.filePath, false);
                  else api.openProgressWindow(d.id, d.filename);
                }}
                onContextMenu={(e) => {
                  e.preventDefault();
                  if (!selected.has(d.id)) onSelect(new Set([d.id]), d.id);
                  setCtx({ x: e.clientX, y: e.clientY, d });
                }}
                className={`cursor-default select-none border-b border-line/50 transition-colors ${
                  isSel ? "bg-[var(--sel)]" : idx % 2 === 1 ? "bg-[var(--row-alt)] hover:bg-hover" : "hover:bg-hover"
                }`}
              >
                <td className="max-w-[360px] border-r border-line/40 px-2.5 py-1.5">
                  <div className="flex items-center gap-2">
                    <CatIcon cat={d.category} size={15} />
                    <span className="truncate font-normal text-fg" title={d.filename}>
                      {d.filename}
                    </span>
                    {d.kind !== "http" && (
                      <span className="shrink-0 rounded border border-line px-1 py-0 text-[10px] text-muted">
                        {d.kind === "torrent" ? "Torrent" : "yt-dlp"}
                      </span>
                    )}
                  </div>
                </td>
                <td className="num whitespace-nowrap border-r border-line/40 px-2.5 py-1.5 text-right text-muted">
                  {bytes(d.totalBytes)}
                </td>
                <td className="num whitespace-nowrap border-r border-line/40 px-2.5 py-1.5">
                  {d.status === "completed" ? (
                    <span className="text-ok">Completo</span>
                  ) : d.status === "error" ? (
                    <span className="text-err" title={d.error ?? undefined}>Erro</span>
                  ) : d.status === "queued" ? (
                    <span className="text-warn">Na fila</span>
                  ) : (
                    <div className="flex items-center gap-2">
                      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-line">
                        <div
                          className={`h-full rounded-full ${active ? "bar-active" : "bar-fill"}`}
                          style={{
                            width: `${p}%`,
                            ...(d.status === "paused" ? { background: "var(--muted)" } : {}),
                          }}
                        />
                      </div>
                      <span className="w-10 text-right text-[11px] text-muted">{p.toFixed(0)}%</span>
                    </div>
                  )}
                </td>
                <td className="num hidden whitespace-nowrap border-r border-line/40 px-2.5 py-1.5 text-right text-muted sm:table-cell">
                  {active ? eta(d.etaSecs) : ""}
                </td>
                <td className="num whitespace-nowrap border-r border-line/40 px-2.5 py-1.5 text-right">
                  {active ? (
                    <span style={{ color: "var(--accent)" }}>
                      {d.kind === "torrent" ? `↓ ${speed(d.speedBps)}` : speed(d.speedBps)}
                    </span>
                  ) : d.status === "paused" ? (
                    <span className="text-muted">Pausado</span>
                  ) : null}
                </td>
                <td className="num hidden whitespace-nowrap px-2.5 py-1.5 text-right text-muted lg:table-cell">
                  {formatDate(d.completedAt ?? d.createdAt)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>

      {ctx && (
        <div
          onMouseDown={(e) => e.stopPropagation()}
          style={{ left: Math.min(ctx.x, window.innerWidth - 210), top: Math.min(ctx.y, window.innerHeight - 260) }}
          className="anim-pop fixed z-50 min-w-[200px] rounded-lg border border-line bg-panel py-1 text-xs shadow-2xl"
        >
          {ctx.d.status === "downloading" || ctx.d.status === "queued" ? (
            <CtxItem label="Pausar" onClick={() => { api.pause(ctx.d.id); setCtx(null); }} />
          ) : ctx.d.status !== "completed" ? (
            <CtxItem label="Iniciar / Retomar" onClick={() => { api.resume(ctx.d.id); setCtx(null); }} />
          ) : null}
          {ctx.d.status === "completed" && ctx.d.filePath && (
            <>
              <CtxItem label="Abrir arquivo" onClick={() => { api.openPath(ctx.d.filePath!, false); setCtx(null); }} />
              <CtxItem label="Abrir pasta" onClick={() => { api.openPath(ctx.d.filePath!, true); setCtx(null); }} />
            </>
          )}
          <CtxItem label="Copiar link" onClick={() => { navigator.clipboard?.writeText(ctx.d.url); setCtx(null); }} />
          <CtxItem label="Janela de progresso" onClick={() => { api.openProgressWindow(ctx.d.id, ctx.d.filename); setCtx(null); }} />
          <CtxItem label="Baixar novamente" onClick={() => { onRedownload(ctx.d); setCtx(null); }} />
          <CtxItem label="Detalhes / Segmentos" onClick={() => { onInspect(ctx.d.id); setCtx(null); }} />
          <div className="my-1 border-t border-line" />
          <CtxItem label="Excluir da lista" danger onClick={() => { api.remove(ctx.d.id, false); setCtx(null); }} />
          <CtxItem label="Excluir com arquivo" danger onClick={() => { api.remove(ctx.d.id, true); setCtx(null); }} />
        </div>
      )}
    </div>
  );
}

function CtxItem({ label, onClick, danger }: { label: string; onClick: () => void; danger?: boolean }) {
  return (
    <button
      onClick={onClick}
      className={`block w-full px-3 py-1.5 text-left hover:bg-hover ${danger ? "text-err" : "text-fg"}`}
    >
      {label}
    </button>
  );
}
