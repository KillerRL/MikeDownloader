import { DownloadCloud } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { api } from "./api";
import { AddDownloadModal } from "./components/AddDownloadModal";
import { DownloadCard, pct } from "./components/DownloadCard";
import { InspectorPanel } from "./components/InspectorPanel";
import { SettingsModal } from "./components/SettingsModal";
import { Sidebar, type Filter } from "./components/Sidebar";
import { TopBar, type Sort } from "./components/TopBar";
import type { Overview, Settings } from "./types";

const URL_RE = /^((https?|ftp):\/\/\S+|magnet:\?\S+)$/i;

export default function App() {
  const [ov, setOv] = useState<Overview>({ downloads: [], speedHistory: [], totalSpeed: 0 });
  const [settings, setSettings] = useState<Settings | null>(null);
  const [filter, setFilter] = useState<Filter>({ kind: "all" });
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("recent");
  const [compact, setCompact] = useState(false);
  const [menu, setMenu] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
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

  // Shortcuts + paste/drop of links
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      const mod = e.ctrlKey || e.metaKey;
      if (mod && e.key.toLowerCase() === "n") { e.preventDefault(); setAdding(""); }
      else if (mod && e.key.toLowerCase() === "k") { e.preventDefault(); search.current?.focus(); }
      else if (e.key === "Escape") setSelected(null);
    };
    const paste = (e: ClipboardEvent) => {
      const t = (e.target as HTMLElement)?.tagName;
      if (t === "INPUT" || t === "TEXTAREA") return;
      const text = e.clipboardData?.getData("text")?.trim() ?? "";
      if (URL_RE.test(text)) setAdding(text);
    };
    const over = (e: DragEvent) => e.preventDefault();
    const drop = (e: DragEvent) => {
      e.preventDefault();
      const text = (e.dataTransfer?.getData("text/uri-list") || e.dataTransfer?.getData("text") || "").trim().split("\n")[0];
      if (URL_RE.test(text)) setAdding(text);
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
  }, []);

  const list = useMemo(() => {
    const q = query.trim().toLowerCase();
    const l = ov.downloads.filter((d) =>
      (filter.kind === "all" || (filter.kind === "status" ? d.status === filter.v : d.category === filter.v)) &&
      (!q || d.filename.toLowerCase().includes(q) || d.url.toLowerCase().includes(q)));
    const cmp: Record<Sort, (a: typeof l[0], b: typeof l[0]) => number> = {
      recent: (a, b) => b.createdAt - a.createdAt,
      name: (a, b) => a.filename.localeCompare(b.filename),
      size: (a, b) => (b.totalBytes ?? 0) - (a.totalBytes ?? 0),
      progress: (a, b) => pct(b) - pct(a),
    };
    return [...l].sort(cmp[sort]);
  }, [ov.downloads, filter, query, sort]);

  const sel = ov.downloads.find((d) => d.id === selected) ?? null;

  return (
    <div className="flex h-full">
      <Sidebar downloads={ov.downloads} filter={filter} setFilter={setFilter} history={ov.speedHistory} total={ov.totalSpeed} open={menu} close={() => setMenu(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <TopBar ref={search} query={query} setQuery={setQuery} sort={sort} setSort={setSort}
          onAdd={() => setAdding("")} onSettings={() => setShowSettings(true)} onMenu={() => setMenu(true)}
          dark={dark} toggleTheme={toggleTheme} compact={compact} toggleCompact={() => setCompact((c) => !c)} />
        <div className="flex min-h-0 flex-1">
          <main className="min-w-0 flex-1 overflow-y-auto p-3 sm:p-5">
            {list.length === 0 ? (
              <div className="anim-fade grid h-full place-items-center text-center">
                <div>
                  <div className="mx-auto mb-4 grid h-16 w-16 place-items-center rounded-2xl bg-card text-muted"><DownloadCloud size={30} /></div>
                  <div className="text-lg font-semibold">{ov.downloads.length ? "Nada encontrado" : "Nenhum download ainda"}</div>
                  <p className="mt-1 text-muted">Cole um link (Ctrl+V), arraste-o aqui ou clique em “Novo download”.</p>
                </div>
              </div>
            ) : (
              <div className={`mx-auto grid max-w-4xl ${compact ? "gap-2" : "gap-3"}`}>
                {list.map((d) => <DownloadCard key={d.id} d={d} compact={compact} selected={d.id === selected} onSelect={() => setSelected(d.id === selected ? null : d.id)} />)}
              </div>
            )}
          </main>
          {sel && <InspectorPanel d={sel} onClose={() => setSelected(null)} />}
        </div>
      </div>

      {adding !== null && settings && <AddDownloadModal initialUrl={adding} settings={settings} onClose={() => setAdding(null)} onError={notify} />}
      {showSettings && settings && <SettingsModal settings={settings} onSave={save} onClose={() => setShowSettings(false)} />}
      {toast && <div className="anim-pop fixed bottom-4 left-1/2 z-[60] -translate-x-1/2 rounded-xl border border-line bg-card px-4 py-2 text-sm shadow-xl">{toast}</div>}
    </div>
  );
}
