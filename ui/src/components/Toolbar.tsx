import {
  ArrowDownCircle,
  CheckSquare,
  FolderTree,
  ListChecks,
  OctagonX,
  PauseOctagon,
  PlaySquare,
  Plus,
  Search,
  Settings,
  Square,
  Trash2,
} from "lucide-react";
import { forwardRef, type ReactNode } from "react";

function RibbonBtn({
  icon,
  label,
  onClick,
  disabled,
  color,
}: {
  icon: ReactNode;
  label: string;
  onClick: () => void;
  disabled?: boolean;
  color: string;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      title={label}
      className="group flex min-w-[60px] shrink-0 flex-col items-center justify-center gap-1 rounded-lg px-2 py-1.5 text-[11px] text-muted transition-colors hover:bg-hover hover:text-fg disabled:pointer-events-none disabled:opacity-35"
    >
      <span className="transition-transform group-hover:scale-105" style={{ color }}>
        {icon}
      </span>
      <span className="max-w-[74px] truncate leading-none">{label}</span>
    </button>
  );
}

export const Toolbar = forwardRef<
  HTMLInputElement,
  {
    hasSelection: boolean;
    hasCompleted: boolean;
    query: string;
    setQuery: (s: string) => void;
    onAdd: () => void;
    onStartSel: () => void;
    onPauseSel: () => void;
    onPauseAll: () => void;
    onDeleteSel: () => void;
    onClearCompleted: () => void;
    onStartQueue: () => void;
    onStopQueue: () => void;
    onSettings: () => void;
    onToggleTree: () => void;
  }
>(function Toolbar(p, ref) {
  return (
    <header className="flex flex-wrap items-center gap-1 border-b border-line bg-panel px-2 py-1.5">
      <RibbonBtn icon={<Plus size={22} />} label="Adicionar" color="#34d399" onClick={p.onAdd} />
      <RibbonBtn icon={<ArrowDownCircle size={22} />} label="Iniciar" color="#38bdf8" disabled={!p.hasSelection} onClick={p.onStartSel} />
      <RibbonBtn icon={<Square size={22} />} label="Parar" color="#94a3b8" disabled={!p.hasSelection} onClick={p.onPauseSel} />
      <RibbonBtn icon={<PauseOctagon size={22} />} label="Parar tudo" color="#fbbf24" onClick={p.onPauseAll} />
      <div className="mx-1 hidden h-8 w-px bg-line sm:block" />
      <RibbonBtn icon={<Trash2 size={22} />} label="Excluir" color="#f87171" disabled={!p.hasSelection} onClick={p.onDeleteSel} />
      <RibbonBtn icon={<CheckSquare size={22} />} label="Excl. concl." color="#e879f9" disabled={!p.hasCompleted} onClick={p.onClearCompleted} />
      <RibbonBtn icon={<Settings size={22} />} label="Opções" color="#818cf8" onClick={p.onSettings} />
      <div className="mx-1 hidden h-8 w-px bg-line sm:block" />
      <RibbonBtn icon={<PlaySquare size={22} />} label="Iniciar fila" color="#2dd4bf" onClick={p.onStartQueue} />
      <RibbonBtn icon={<OctagonX size={22} />} label="Parar fila" color="#c084fc" onClick={p.onStopQueue} />

      <div className="ml-auto flex items-center gap-1.5 pl-2">
        <button className="btn btn-icon md:hidden" onClick={p.onToggleTree} title="Categorias" aria-label="Categorias">
          <FolderTree size={16} />
        </button>
        <div className="relative w-40 sm:w-56">
          <Search size={14} className="pointer-events-none absolute left-2.5 top-1/2 -translate-y-1/2 text-muted" />
          <input
            ref={ref}
            className="field !py-1.5 !pl-8 !text-xs"
            placeholder="Filtrar (Ctrl+K)"
            value={p.query}
            onChange={(e) => p.setQuery(e.target.value)}
          />
        </div>
        <ListChecks size={15} className="hidden text-muted lg:block" />
      </div>
    </header>
  );
});
