import { Activity, CheckCircle2, Clock, Download as DlIcon, Layers, PauseCircle, AlertCircle, X } from "lucide-react";
import type { ReactNode } from "react";
import type { DownloadRecord, Status } from "../types";
import { CATEGORIES, speed } from "../format";

export type Filter = { kind: "all" } | { kind: "status"; v: Status } | { kind: "cat"; v: string };

function Item({ icon, label, count, active, onClick, rail }: { icon: ReactNode; label: string; count?: number; active: boolean; onClick: () => void; rail: boolean }) {
  return (
    <button
      onClick={onClick}
      title={label}
      className={`flex w-full items-center gap-3 rounded-xl px-3 py-2 text-left transition-colors ${active ? "bg-hover text-fg" : "text-muted hover:bg-hover hover:text-fg"}`}
    >
      <span className="shrink-0">{icon}</span>
      <span className={`flex-1 truncate ${rail ? "md:hidden lg:inline" : ""}`}>{label}</span>
      {count !== undefined && <span className={`num text-xs ${rail ? "md:hidden lg:inline" : ""}`}>{count}</span>}
    </button>
  );
}

export function Sparkline({ data, height = 48 }: { data: number[]; height?: number }) {
  const max = Math.max(1, ...data);
  const w = 200;
  const pts = data.map((v, i) => `${(i / Math.max(1, data.length - 1)) * w},${height - (v / max) * (height - 4) - 2}`);
  const line = pts.join(" ");
  return (
    <svg viewBox={`0 0 ${w} ${height}`} preserveAspectRatio="none" className="w-full" style={{ height }}>
      <defs>
        <linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="var(--accent)" stopOpacity=".45" />
          <stop offset="1" stopColor="var(--accent)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`0,${height} ${line} ${w},${height}`} fill="url(#sg)" />
      <polyline points={line} fill="none" stroke="var(--accent)" strokeWidth="1.8" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

export function Sidebar({ downloads, filter, setFilter, history, total, open, close }: {
  downloads: DownloadRecord[]; filter: Filter; setFilter: (f: Filter) => void; history: number[]; total: number; open: boolean; close: () => void;
}) {
  const cnt = (s: Status) => downloads.filter((d) => d.status === s).length;
  const isA = (f: Filter) => JSON.stringify(f) === JSON.stringify(filter);
  const pick = (f: Filter) => { setFilter(f); close(); };
  const rail = true;
  return (
    <>
      {open && <div className="anim-fade fixed inset-0 z-30 bg-black/50 md:hidden" onClick={close} />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-64 flex-col gap-1 border-r border-line bg-panel p-3 transition-transform md:static md:translate-x-0 md:w-16 lg:w-64 ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="mb-3 flex items-center gap-3 px-2 py-2">
          <div className="grid h-9 w-9 shrink-0 place-items-center rounded-xl text-white" style={{ background: "linear-gradient(135deg,var(--accent),var(--accent-2))" }}>
            <DlIcon size={18} />
          </div>
          <div className="md:hidden lg:block">
            <div className="font-semibold leading-tight">MikeDownloader</div>
            <div className="text-xs text-muted">Download manager</div>
          </div>
          <button className="btn btn-icon ml-auto md:hidden" onClick={close} aria-label="Fechar"><X size={16} /></button>
        </div>

        <Item rail={rail} icon={<Layers size={18} />} label="Todos" count={downloads.length} active={isA({ kind: "all" })} onClick={() => pick({ kind: "all" })} />
        <Item rail={rail} icon={<Activity size={18} />} label="Baixando" count={cnt("downloading")} active={isA({ kind: "status", v: "downloading" })} onClick={() => pick({ kind: "status", v: "downloading" })} />
        <Item rail={rail} icon={<Clock size={18} />} label="Na fila" count={cnt("queued")} active={isA({ kind: "status", v: "queued" })} onClick={() => pick({ kind: "status", v: "queued" })} />
        <Item rail={rail} icon={<PauseCircle size={18} />} label="Pausados" count={cnt("paused")} active={isA({ kind: "status", v: "paused" })} onClick={() => pick({ kind: "status", v: "paused" })} />
        <Item rail={rail} icon={<CheckCircle2 size={18} />} label="ConcluÃ­dos" count={cnt("completed")} active={isA({ kind: "status", v: "completed" })} onClick={() => pick({ kind: "status", v: "completed" })} />
        <Item rail={rail} icon={<AlertCircle size={18} />} label="Com erro" count={cnt("error")} active={isA({ kind: "status", v: "error" })} onClick={() => pick({ kind: "status", v: "error" })} />

        <div className="mt-4 mb-1 px-3 text-xs uppercase tracking-wider text-muted md:hidden lg:block">Categorias</div>
        {CATEGORIES.map((c) => (
          <Item key={c.id} rail={rail} icon={<span className="block h-2.5 w-2.5 rounded-full" style={{ background: c.color, margin: "0 3px" }} />} label={c.label}
            count={downloads.filter((d) => d.category === c.id).length} active={isA({ kind: "cat", v: c.id })} onClick={() => pick({ kind: "cat", v: c.id })} />
        ))}

        <div className="mt-auto rounded-2xl border border-line bg-card p-3 md:hidden lg:block">
          <div className="flex items-baseline justify-between">
            <span className="text-xs text-muted">Velocidade total</span>
            <span className="num font-semibold">{speed(total)}</span>
          </div>
          <Sparkline data={history} />
        </div>
      </aside>
    </>
  );
}
