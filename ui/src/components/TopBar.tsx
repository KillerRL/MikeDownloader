import { Menu, Moon, Pause, Play, Plus, Search, Settings as Cog, Sun, Trash, Rows3, Rows2 } from "lucide-react";
import { forwardRef } from "react";
import { api } from "../api";

export type Sort = "recent" | "name" | "size" | "progress";

export const TopBar = forwardRef<HTMLInputElement, {
  query: string; setQuery: (s: string) => void; sort: Sort; setSort: (s: Sort) => void;
  onAdd: () => void; onSettings: () => void; onMenu: () => void;
  dark: boolean; toggleTheme: () => void; compact: boolean; toggleCompact: () => void;
}>(function TopBar(p, ref) {
  return (
    <header className="flex flex-wrap items-center gap-2 border-b border-line bg-panel px-3 py-3 sm:px-5">
      <button className="btn btn-icon md:hidden" onClick={p.onMenu} aria-label="Menu"><Menu size={18} /></button>
      <button className="btn btn-primary" onClick={p.onAdd}><Plus size={16} /><span>Novo download</span></button>

      <div className="relative order-last min-w-[160px] flex-1 basis-full sm:order-none sm:basis-0">
        <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
        <input ref={ref} className="field !pl-9" placeholder="Buscar downloads (Ctrl+K)" value={p.query} onChange={(e) => p.setQuery(e.target.value)} />
      </div>

      <select className="field !w-auto" value={p.sort} onChange={(e) => p.setSort(e.target.value as Sort)} aria-label="Ordenar">
        <option value="recent">Recentes</option>
        <option value="name">Nome</option>
        <option value="size">Tamanho</option>
        <option value="progress">Progresso</option>
      </select>

      <div className="flex gap-1.5">
        <button className="btn btn-icon" title="Pausar todos" onClick={() => api.pauseAll()}><Pause size={16} /></button>
        <button className="btn btn-icon" title="Continuar todos" onClick={() => api.resumeAll()}><Play size={16} /></button>
        <button className="btn btn-icon" title="Limpar concluídos" onClick={() => api.clearCompleted()}><Trash size={16} /></button>
        <button className="btn btn-icon hidden sm:inline-flex" title="Densidade" onClick={p.toggleCompact}>{p.compact ? <Rows3 size={16} /> : <Rows2 size={16} />}</button>
        <button className="btn btn-icon" title="Tema" onClick={p.toggleTheme}>{p.dark ? <Sun size={16} /> : <Moon size={16} />}</button>
        <button className="btn btn-icon" title="Configurações" onClick={p.onSettings}><Cog size={16} /></button>
      </div>
    </header>
  );
});
