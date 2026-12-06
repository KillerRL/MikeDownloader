import { PanelRight, Sun, Moon } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { AddDownloadModal } from "./components/AddDownloadModal";
import { CategoryTree, type TreeFilter } from "./components/CategoryTree";
import { DownloadTable, pct, type SortCol, type SortDir } from "./components/DownloadTable";
import { InspectorPanel } from "./components/InspectorPanel";
import { MenuBar, type TopMenu } from "./components/MenuBar";
import { SettingsModal } from "./components/SettingsModal";
import { Sparkline } from "./components/Sidebar";
import { Toolbar } from "./components/Toolbar";
import { speed } from "./format";
import type { DownloadRecord, Overview, Settings } from "./types";

const URL_RE = /^((https?|ftp):\/\/\S+|magnet:\?\S+)$/i;
type ModalReq = { url: string; mode?: "http" | "video" | "torrent" } | null;

export default function App() {
  const [ov, setOv] = useState<Overview>({ downloads: [], speedHistory: [], totalSpeed: 0 });
  const [settings, setSettings] = useState<Settings | null>(null);
  const [filter, setFilter] = useState<TreeFilter>({ scope: "all" });
  const [query, setQuery] = useState("");
  const [sortCol, setSortCol] = useState<SortCol>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");
  const [showTree, setShowTree] = useState(true);
  const [drawer, setDrawer] = useState(false);
  const [showInspector, setShowInspector] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [primary, setPrimary] = useState<string | null>(null);
  const [adding, setAdding] = useState<ModalReq>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [toast, setToast] = useState("");
  const search = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let un: (() => void) | undefined;
    let dead = false;
    api.list().then(setOv);
    api.settings().then(setSettings);
    api.subscribe(setOv).then((u) => (dead ? u() : (un = u)));
    return () => { dead = true; un?.(); };
  }, []);

  const theme = settings?.theme ?? "dark";
  const [sysDark, setSysDark] = useState(() => window.matchMedia("(prefers-color-scheme: dark)").matches);
  useEffect(() => {
    const m = window.matchMedia("(prefers-color-scheme: dark)");
    const h = (e: MediaQueryListEvent) => setSysDark(e.matches);
    m.addEventListener("change", h);
    return () => m.removeEventListener("change", h);
  }, []);
  const dark = theme === "system" ? sysDark : theme === "dark";
  useEffect(() => { document.documentElement.dataset.theme = dark ? "dark" : "light"; }, [dark]);

  const notify = useCallback((m: string) => { setToast(m); setTimeout(() => setToast(""), 3500); }, []);
  const save = async (s: Settings) => setSettings(await api.updateSettings(s));
  const toggleTheme = () => settings && save({ ...settings, theme: dark ? "light" : "dark" });

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const l = ov.downloads.filter((d) => {
      const okScope =
        filter.scope === "all" ||
        (filter.scope === "completed" ? d.status === "completed" : filter.scope === "queued" ? d.status === "queued" : d.status !== "completed");
      const okCat = !("cat" in filter && filter.cat) || d.category === filter.cat;
      const okQ = !q || d.filename.toLowerCase().includes(q) || d.url.toLowerCase().includes(q);
      return okScope && okCat && okQ;
    });
    const mul = sortDir === "asc" ? 1 : -1;
    const cmp: Record<SortCol, (a: typeof l[0], b: typeof l[0]) => number> = {
      filename: (a, b) => a.filename.localeCompare(b.filename),
      size: (a, b) => (a.totalBytes ?? 0) - (b.totalBytes ?? 0),
      progress: (a, b) => pct(a) - pct(b),
      eta: (a, b) => (a.etaSecs ?? 1e12) - (b.etaSecs ?? 1e12),
      speed: (a, b) => a.speedBps - b.speedBps,
      date: (a, b) => (a.completedAt ?? a.createdAt) - (b.completedAt ?? b.createdAt),
    };
    return [...l].sort((a, b) => cmp[sortCol](a, b) * mul);
  }, [ov.downloads, filter, query, sortCol, sortDir]);

  const onSort = (col: SortCol) => {
    if (sortCol === col) setSortDir((d) => (d === "asc" ? "desc" : "asc"));
    else { setSortCol(col); setSortDir(col === "filename" ? "asc" : "desc"); }
  };

  const startSel = () => selected.forEach((id) => api.resume(id));
  const pauseSel = () => selected.forEach((id) => api.pause(id));
  const deleteSel = (withFiles = false) => {
    selected.forEach((id) => api.remove(id, withFiles));
    setSelected(new Set());
    setPrimary(null);
  };

  const redownload = async (d: DownloadRecord) => {
    if (!settings) return;
    await api.remove(d.id, false);
    const rec = await api.add({
      url: d.url,
      filename: d.filename,
      saveDir: d.saveDir || settings.downloadDir,
      connections: d.connections || settings.connections,
      startNow: true,
    });
    if (rec) await api.openProgressWindow(rec.id, rec.filename);
  };

  const addBatchClipboard = async () => {
    if (!settings) return;
    try {
      const text = await navigator.clipboard.readText();
      const urls = [...new Set(text.split(/\s+/).filter((u) => /^(https?|ftp):\/\/\S+$/i.test(u)))];
      if (!urls.length) { notify("Nenhum link encontrado na área de transferência."); return; }
      for (const u of urls) {
        await api.add({ url: u, filename: "", saveDir: settings.downloadDir, connections: settings.connections, startNow: true });
      }
      notify(`${urls.length} download(s) adicionados.`);
    } catch { notify("Não foi possível ler a área de transferência."); }
  };

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const t = (e.target as HTMLElement)?.tagName;
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "n") { e.preventDefault(); setAdding({ url: "", mode: "http" }); }
      else if (mod && (e.key.toLowerCase() === "k" || e.key.toLowerCase() === "f")) { e.preventDefault(); search.current?.focus(); }
      else if (mod && e.key.toLowerCase() === "a" && t !== "INPUT" && t !== "TEXTAREA") {
        e.preventDefault();
        setSelected(new Set(list.map((d) => d.id)));
      } else if (e.key === "Delete" && t !== "INPUT" && t !== "TEXTAREA" && selected.size > 0) {
        deleteSel(e.shiftKey);
      } else if (e.key === "Escape") {
        setShowInspector(false);
      }
    };
    const paste = (e: ClipboardEvent) => {
      const t = (e.target as HTMLElement)?.tagName;
      if (t === "INPUT" || t === "TEXTAREA") return;
      const text = e.clipboardData?.getData("text")?.trim() ?? "";
      if (URL_RE.test(text)) setAdding({ url: text });
    };
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      const text = (e.dataTransfer?.getData("text/uri-list") || e.dataTransfer?.getData("text") || "").trim().split("\n")[0];
      if (URL_RE.test(text)) setAdding({ url: text });
    };
    window.addEventListener("keydown", key);
    window.addEventListener("paste", paste);
    window.addEventListener("dragover", over);
    window.addEventListener("drop", drop);
    return () => {
      window.removeEventListener("keydown", key);
      window.removeEventListener("paste", paste);
      window.removeEventListener("dragover", over);
      window.removeEventListener("drop", drop);
    };
  }, [list, selected]);

  const selRec = ov.downloads.find((d) => d.id === primary) ?? null;
  const activeCount = ov.downloads.filter((d) => d.status === "downloading").length;
  const hasCompleted = ov.downloads.some((d) => d.status === "completed");

  const menus: TopMenu[] = [
    {
      label: "Tarefas",
      items: [
        { label: "Adicionar novo download…", shortcut: "Ctrl+N", onClick: () => setAdding({ url: "", mode: "http" }) },
        { label: "Abrir arquivo .torrent…", onClick: async () => { const p = await api.pickTorrentFile(); if (p) setAdding({ url: p, mode: "torrent" }); } },
        { label: "Adicionar link magnet…", onClick: () => setAdding({ url: "", mode: "torrent" }) },
        { label: "Baixar vídeo de uma página…", onClick: () => setAdding({ url: "", mode: "video" }) },
        { label: "Adicionar lote da área de transferência", onClick: addBatchClipboard },
        { sep: true },
        { label: "Opções…", onClick: () => setShowSettings(true) },
      ],
    },
    {
      label: "Arquivo",
      items: [
        { label: "Baixar agora / Retomar", disabled: selected.size === 0, onClick: startSel },
        { label: "Parar download", disabled: selected.size === 0, onClick: pauseSel },
        { label: "Baixar novamente", disabled: !selRec, onClick: () => selRec && redownload(selRec) },
        { sep: true },
        { label: "Abrir arquivo", disabled: !selRec?.filePath, onClick: () => selRec?.filePath && api.openPath(selRec.filePath, false) },
        { label: "Abrir pasta", disabled: !selRec?.filePath, onClick: () => selRec?.filePath && api.openPath(selRec.filePath, true) },
        { label: "Copiar link", disabled: !selRec, onClick: () => selRec && navigator.clipboard?.writeText(selRec.url) },
        { sep: true },
        { label: "Remover", shortcut: "Del", disabled: selected.size === 0, onClick: () => deleteSel(false) },
        { label: "Remover com arquivos", shortcut: "Shift+Del", disabled: selected.size === 0, onClick: () => deleteSel(true) },
      ],
    },
    {
      label: "Downloads",
      items: [
        { label: "Pausar tudo", onClick: () => api.pauseAll() },
        { label: "Iniciar fila", onClick: () => api.resumeAll() },
        { sep: true },
        { label: "Excluir todos os concluídos", disabled: !hasCompleted, onClick: () => api.clearCompleted() },
        { sep: true },
        { label: "Buscar", shortcut: "Ctrl+F", onClick: () => search.current?.focus() },
        { label: "Selecionar tudo", shortcut: "Ctrl+A", disabled: list.length === 0, onClick: () => setSelected(new Set(list.map((d) => d.id))) },
        { sep: true },
        { label: "Opções…", onClick: () => setShowSettings(true) },
      ],
    },
    {
      label: "Exibir",
      items: [
        { label: showTree ? "Ocultar categorias" : "Mostrar categorias", onClick: () => setShowTree((v) => !v) },
        { label: showInspector ? "Ocultar visualização" : "Mostrar visualização", onClick: () => setShowInspector((v) => !v) },
        { sep: true },
        { label: dark ? "Tema Claro" : "Tema Escuro", onClick: toggleTheme },
      ],
    },
    {
      label: "Ajuda",
      items: [{ label: "Sobre o MikeDownloader (GPL-3.0)…", onClick: () => setShowSettings(true) }],
    },
  ];

  return (
    <div className="flex h-full flex-col bg-bg text-fg">
      <MenuBar menus={menus} />
      <Toolbar
        ref={search}
        hasSelection={selected.size > 0}
        hasCompleted={hasCompleted}
        showPreview={showInspector}
        query={query}
        setQuery={setQuery}
        onAddUrl={() => setAdding({ url: "", mode: "http" })}
        onAddTorrent={() => setAdding({ url: "", mode: "torrent" })}
        onAddVideo={() => setAdding({ url: "", mode: "video" })}
        onStartSel={startSel}
        onPauseSel={pauseSel}
        onPauseAll={() => api.pauseAll()}
        onDeleteSel={() => deleteSel(false)}
        onClearCompleted={() => api.clearCompleted()}
        onStartQueue={() => api.resumeAll()}
        onStopQueue={() => api.pauseAll()}
        onSettings={() => setShowSettings(true)}
        onTogglePreview={() => setShowInspector((v) => !v)}
        onToggleTree={() => setDrawer((v) => !v)}
      />

      <div className="flex min-h-0 flex-1">
        <CategoryTree
          downloads={ov.downloads}
          filter={filter}
          setFilter={setFilter}
          visible={showTree}
          openDrawer={drawer}
          onClose={() => { setDrawer(false); if (!drawer && window.innerWidth >= 768) setShowTree(false); }}
        />
        <DownloadTable
          downloads={list}
          totalCount={ov.downloads.length}
          selected={selected}
          onSelect={(ids, p) => { setSelected(ids); setPrimary(p); }}
          onInspect={(id) => { setPrimary(id); setShowInspector(true); }}
          onRedownload={redownload}
          sortCol={sortCol}
          sortDir={sortDir}
          onSort={onSort}
        />
        {showInspector && selRec && <InspectorPanel d={selRec} onClose={() => setShowInspector(false)} />}
      </div>

      <footer className="flex items-center justify-between gap-4 border-t border-line bg-panel px-3 py-1 text-[11px] text-muted">
        <div className="num flex items-center gap-3">
          <span>{list.length} {list.length === 1 ? "item" : "itens"}</span>
          {selected.size > 0 && <span>{selected.size} selecionado(s)</span>}
          {activeCount > 0 && <span style={{ color: "var(--accent)" }}>{activeCount} ativo(s)</span>}
        </div>
        <div className="flex items-center gap-3">
          <div className="hidden w-28 sm:block"><Sparkline data={ov.speedHistory} height={18} /></div>
          <span className="num font-medium text-fg">↓ {speed(ov.totalSpeed)}</span>
          <button className="rounded p-0.5 hover:bg-hover hover:text-fg" title="Tema" onClick={toggleTheme}>
            {dark ? <Sun size={13} /> : <Moon size={13} />}
          </button>
          <button
            className={`rounded p-0.5 hover:bg-hover ${showInspector ? "text-accent" : "hover:text-fg"}`}
            title="Visualização"
            onClick={() => setShowInspector((v) => !v)}
          >
            <PanelRight size={13} />
          </button>
        </div>
      </footer>

      {adding !== null && settings && (
        <AddDownloadModal initialUrl={adding.url} initialMode={adding.mode} settings={settings} onClose={() => setAdding(null)} onError={notify} />
      )}
      {showSettings && settings && <SettingsModal settings={settings} onSave={save} onClose={() => setShowSettings(false)} />}
      {toast && <div className="anim-pop fixed bottom-8 left-1/2 z-[60] -translate-x-1/2 rounded-lg border border-line bg-card px-4 py-2 text-xs shadow-xl">{toast}</div>}
    </div>
  );
}
