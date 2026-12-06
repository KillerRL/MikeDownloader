import {
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Folder,
  FolderOpen,
  X,
} from "lucide-react";
import { useState } from "react";
import { CATEGORIES, CatIcon } from "../format";
import type { Category, DownloadRecord } from "../types";

export type TreeFilter =
  | { scope: "all"; cat?: Category }
  | { scope: "incomplete"; cat?: Category }
  | { scope: "completed"; cat?: Category }
  | { scope: "queued" };

const matchScope = (d: DownloadRecord, scope: TreeFilter["scope"]) =>
  scope === "all"
    ? true
    : scope === "completed"
      ? d.status === "completed"
      : scope === "queued"
        ? d.status === "queued"
        : d.status !== "completed";

export function CategoryTree({
  downloads,
  filter,
  setFilter,
  visible,
  openDrawer,
  onClose,
}: {
  downloads: DownloadRecord[];
  filter: TreeFilter;
  setFilter: (f: TreeFilter) => void;
  visible: boolean;
  openDrawer: boolean;
  onClose: () => void;
}) {
  const [expanded, setExpanded] = useState<Record<string, boolean>>({
    all: true,
    incomplete: false,
    completed: false,
  });

  if (!visible && !openDrawer) return null;

  const toggle = (k: string) => setExpanded((e) => ({ ...e, [k]: !e[k] }));
  const isSel = (f: TreeFilter) => JSON.stringify(f) === JSON.stringify(filter);
  const pick = (f: TreeFilter) => {
    setFilter(f);
    if (openDrawer) onClose();
  };

  const count = (scope: TreeFilter["scope"], cat?: Category) =>
    downloads.filter((d) => matchScope(d, scope) && (!cat || d.category === cat)).length;

  const renderGroup = (
    key: "all" | "incomplete" | "completed",
    label: string,
    icon: React.ReactNode,
  ) => {
    const isExp = !!expanded[key];
    return (
      <div key={key}>
        <div
          className={`flex cursor-pointer items-center gap-1 rounded px-1.5 py-1 text-xs transition-colors ${
            isSel({ scope: key }) ? "bg-[var(--sel)] text-fg font-medium" : "text-fg hover:bg-hover"
          }`}
          onClick={() => pick({ scope: key })}
        >
          <button
            className="rounded p-0.5 text-muted hover:text-fg"
            onClick={(e) => {
              e.stopPropagation();
              toggle(key);
            }}
            aria-label={`Expandir ${label}`}
          >
            {isExp ? <ChevronDown size={13} /> : <ChevronRight size={13} />}
          </button>
          {icon}
          <span className="flex-1 truncate">{label}</span>
          <span className="num text-[11px] text-muted">{count(key)}</span>
        </div>
        {isExp && (
          <div className="ml-5 border-l border-line pl-1.5">
            {CATEGORIES.map((c) => {
              const f: TreeFilter = { scope: key, cat: c.id };
              return (
                <button
                  key={c.id}
                  onClick={() => pick(f)}
                  className={`flex w-full items-center gap-2 rounded px-2 py-1 text-left text-xs transition-colors ${
                    isSel(f) ? "bg-[var(--sel)] text-fg font-medium" : "text-muted hover:bg-hover hover:text-fg"
                  }`}
                >
                  <CatIcon cat={c.id} size={14} />
                  <span className="flex-1 truncate">{c.label}</span>
                  <span className="num text-[11px]">{count(key, c.id)}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      {openDrawer && <div className="anim-fade fixed inset-0 z-30 bg-black/50 md:hidden" onClick={onClose} />}
      <aside
        className={`fixed inset-y-0 left-0 z-40 flex w-56 shrink-0 flex-col border-r border-line bg-panel md:static md:z-auto ${
          openDrawer ? "translate-x-0" : "-translate-x-full md:translate-x-0"
        } transition-transform`}
      >
        <div className="flex items-center justify-between border-b border-line px-2.5 py-1.5 text-xs font-medium text-muted">
          <span>Categorias</span>
          <button className="rounded p-0.5 hover:bg-hover hover:text-fg" onClick={onClose} title="Fechar painel">
            <X size={13} />
          </button>
        </div>
        <div className="flex-1 space-y-0.5 overflow-y-auto p-1.5">
          {renderGroup(
            "all",
            "Todos os downloads",
            expanded.all ? <FolderOpen size={14} className="text-amber-400" /> : <Folder size={14} className="text-amber-400" />,
          )}
          {renderGroup("incomplete", "Incompletos", <Folder size={14} className="text-sky-400" />)}
          {renderGroup("completed", "Completos", <CheckCircle2 size={14} className="text-emerald-400" />)}
          <button
            onClick={() => pick({ scope: "queued" })}
            className={`flex w-full items-center gap-1.5 rounded px-2 py-1 text-left text-xs transition-colors ${
              isSel({ scope: "queued" }) ? "bg-[var(--sel)] text-fg font-medium" : "text-fg hover:bg-hover"
            }`}
          >
            <span className="w-4" />
            <Clock size={14} className="text-amber-300" />
            <span className="flex-1 truncate">Fila</span>
            <span className="num text-[11px] text-muted">{count("queued")}</span>
          </button>
        </div>
      </aside>
    </>
  );
}
