import {
  ArrowDownCircle,
  CheckSquare,
  FolderTree,
  Magnet,
  OctagonX,
  PanelRight,
  PauseOctagon,
  PlaySquare,
  Plus,
  Search,
  Settings,
  Square,
  Trash2,
  Video,
} from "lucide-react";
import { forwardRef, type ReactNode } from "react";

function RibbonBtn({
  icon,
  label,
  onClick,
  disabled,
  active,
  color,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  color: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className={`group flex min-w-[58px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] transition-colors disabled:pointer-events-none disabled:opacity-35 ${
        active ? "bg-[var(--sel)] text-fg" : "text-muted hover:bg-hover hover:text-fg"
      }`}
    >
      <span className="transition-transform group-hover:scale-105" style={{ color }}>
        {icon}
      </span>
      <span className="max-w-[76px] truncate leading-none">{label}</span>
    </button>
  );
}

export const Toolbar = forwardRef<
  HTMLInputElement,
  {
    hasSelection: boolean;
    hasCompleted: boolean;
    showPreview: boolean;
    query: string;
    setQuery: (s: string) => void;
    onAddUrl: () => void;
    onAddTorrent: () => void;
    onAddVideo: () => void;
    onStartSel: () => void;
    onPauseSel: () => void;
    onPauseAll: () => void;
    onDeleteSel: () => void;
    onClearCompleted: () => void;
    onStartQueue: () => void;
    onStopQueue: () => void;
    onSettings: () => void;
    onTogglePreview: () => void;
    onToggleTree: () => void;
  }
>(function Toolbar(p, ref) {
  return (
    <header className="flex flex-wrap items-center gap-0.5 border-b border-line bg-panel px-2 py-1.5">
      <RibbonBtn icon={<Plus size={21} />} label="Adicionar URL" color="#34d399" onClick={p.onAddUrl} />
      <RibbonBtn icon={<Magnet size={21} />} label="Torrent" color="#2dd4bf" onClick={p.onAddTorrent} />
      <RibbonBtn icon={<Video size={21} />} label="Vídeo" color="#f472b6" onClick={p.onAddVideo} />
      <div className="mx-1 hidden h-8 w-px bg-line sm:block" />
      <RibbonBtn icon={<ArrowDownCircle size={21} />} label="Retomar" color="#38bdf8" disabled={!p.hasSelection} onClick={p.onStartSel} />
      <RibbonBtn icon={<Square size={21} />} label="Parar" color="#94a3b8" disabled={!p.hasSelection} onClick={p.onPauseSel} />
      <RibbonBtn icon={<PauseOctagon size={21} />} label="Parar Tudo" color="#fbbf24" onClick={p.onPauseAll} />
      <div className="mx-1 hidden h-8 w-px bg-line sm:block" />
      <RibbonBtn icon={<Trash2 size={21} />} label="Excluir" color="#f87171" disabled={!p.hasSelection} onClick={p.onDeleteSel} />
      <RibbonBtn icon={<CheckSquare size={21} />} label="Excl. Concl." color="#e879f9" disabled={!p.hasCompleted} onClick={p.onClearCompleted} />
      <RibbonBtn icon={<Settings size={21} />} label="Opções" color="#818cf8" onClick={p.onSettings} />
      <div className="mx-1 hidden h-8 w-px bg-line sm:block" />
      <RibbonBtn icon={<PlaySquare size={21} />} label="Iniciar Fila" color="#2dd4bf" onClick={p.onStartQueue} />
      <RibbonBtn icon={<OctagonX size={21} />} label="Parar Fila" color="#c084fc" onClick={p.onStopQueue} />
      <RibbonBtn icon={<PanelRight size={21} />} label="Visualização" color="#60a5fa" active={p.showPreview} onClick={p.onTogglePreview} />

      <div className="ml-auto flex items-center gap-1.5 pl-2">
        <button className="btn btn-icon md:hidden" onClick={p.onToggleTree} title="Categorias" aria-label="Categorias">
          <FolderTree size={16} />
        </button>
        <div className="relative w-36 sm:w-52">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            ref={ref}
            className="field !py-1.5 !pl-8 !text-xs"
            placeholder="Buscar (Ctrl+F)"
            value={p.query}
            onChange={(e) => p.setQuery(e.target.value)}
          />
        </div>
      </div>
    </header>
  );
});
