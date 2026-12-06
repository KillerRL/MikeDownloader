import { FileDown, Loader2, Magnet, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { CATEGORIES, CatIcon, bytes } from "../format";
import type { Category, HelpersStatus, ProbeOut, Settings, TorrentProbe, VideoProbe } from "../types";
import { Modal } from "./Modal";

type Mode = "http" | "video" | "torrent";
const VIDEO_SITES = /(youtube\.com|youtu\.be|twitch\.tv|vimeo\.com|tiktok\.com|dailymotion\.com|twitter\.com|x\.com\/.+\/status|instagram\.com|facebook\.com\/.+\/videos)/i;
const isMagnet = (s: string) => /^magnet:\?/i.test(s.trim());
const isHttp = (s: string) => /^(https?|ftp):\/\//i.test(s.trim());

function detect(s: string): Mode {
  if (isMagnet(s) || /\.torrent$/i.test(s.trim())) return "torrent";
  if (VIDEO_SITES.test(s)) return "video";
  return "http";
}

function joinPath(dir: string, file: string): string {
  const sep = dir.includes("\\") ? "\\" : "/";
  const clean = dir.replace(/[\\/]+$/, "");
  return file ? `${clean}${sep}${file}` : clean;
}

function splitPath(full: string, fallbackDir: string): { dir: string; name: string } {
  const i = Math.max(full.lastIndexOf("\\"), full.lastIndexOf("/"));
  if (i < 0) return { dir: fallbackDir, name: full };
  return { dir: full.slice(0, i) || fallbackDir, name: full.slice(i + 1) };
}

export function AddDownloadModal({
  initialUrl,
  settings,
  onSettingsSaved,
  onClose,
  onError,
}: {
  initialUrl: string;
  settings: Settings;
  onSettingsSaved: (s: Settings) => void;
  onClose: () => void;
  onError: (m: string) => void;
}) {
  const [mode, setMode] = useState<Mode>(initialUrl ? detect(initialUrl) : "http");
  const [url, setUrl] = useState(initialUrl);
  const [cat, setCat] = useState<Category>("other");
  const [dir, setDir] = useState(settings.downloadDir);
  const [name, setName] = useState("");
  const [remember, setRemember] = useState(false);
  const [desc, setDesc] = useState("");
  const [conn, setConn] = useState(settings.connections);
  const [info, setInfo] = useState<ProbeOut | null>(null);
  const [video, setVideo] = useState<VideoProbe | null>(null);
  const [choice, setChoice] = useState(0);
  const [tor, setTor] = useState<TorrentProbe | null>(null);
  const [picked, setPicked] = useState<Set<number>>(new Set());
  const [helpers, setHelpers] = useState<HelpersStatus | null>(null);
  const [installing, setInstalling] = useState(false);
  const [probing, setProbing] = useState(false);
  const [err, setErr] = useState("");
  const seq = useRef(0);

  useEffect(() => { api.helpersStatus().then(setHelpers); }, []);

  const applyCat = (c: Category) => {
    setCat(c);
    const saved = settings.categoryDirs?.[c];
    if (saved) setDir(saved);
  };

  const onUrl = (v: string) => {
    setUrl(v);
    if (v.trim()) setMode(detect(v));
  };

  const needTools = mode === "video" && helpers && !helpers.ytdlp;

  useEffect(() => {
    setInfo(null); setVideo(null); setTor(null); setErr(""); setChoice(0);
    const u = url.trim();
    if (!u) return;
    if (mode === "http" && !isHttp(u)) return;
    if (mode === "video" && (!isHttp(u) || needTools)) return;
    if (mode === "torrent" && !isMagnet(u) && !/\.torrent$/i.test(u)) return;
    const my = ++seq.current;
    setProbing(true);
    const t = setTimeout(async () => {
      try {
        if (mode === "http") {
          const r = await api.probe(u);
          if (my === seq.current) {
            setInfo(r);
            setName((n) => n || r.filename);
            applyCat(r.category);
          }
        } else if (mode === "video") {
          const r = await api.probeVideo(u);
          if (my === seq.current) {
            setVideo(r);
            setName(r.title);
            applyCat("video");
          }
        } else {
          const r = await api.probeTorrent(u);
          if (my === seq.current) {
            setTor(r);
            setPicked(new Set(r.files.map((f) => f.index)));
            setName(r.name);
            applyCat("torrent");
          }
        }
      } catch (e) { if (my === seq.current) setErr(String(e)); }
      finally { if (my === seq.current) setProbing(false); }
    }, 400);
    return () => clearTimeout(t);
  }, [url, mode, needTools]);

  const install = async () => {
    setInstalling(true);
    try { setHelpers(await api.installHelpers()); } catch (e) { setErr(String(e)); }
    setInstalling(false);
  };

  const openTorrent = async () => { const p = await api.pickTorrentFile(); if (p) { setMode("torrent"); setUrl(p); } };
  const ready = mode === "http" ? isHttp(url) : mode === "video" ? !!video : !!tor && picked.size > 0;
  const catLabel = CATEGORIES.find((c) => c.id === cat)?.label ?? "Outros";
  const pickedSize = tor ? tor.files.filter((f) => picked.has(f.index)).reduce((a, f) => a + f.size, 0) : 0;
  const displaySize = mode === "http" ? info?.size : mode === "video" ? video?.choices[choice]?.size : tor ? pickedSize : null;

  const submit = async (startNow: boolean) => {
    try {
      if (remember && dir.trim()) {
        const next = await api.updateSettings({
          ...settings,
          categoryDirs: { ...(settings.categoryDirs ?? {}), [cat]: dir.trim() },
        });
        onSettingsSaved(next);
      }
      if (mode === "http") {
        await api.add({ url: url.trim(), filename: name, saveDir: dir, connections: conn, startNow, category: cat, description: desc });
      } else if (mode === "video" && video) {
        const c = video.choices[choice];
        await api.addVideo({ url: video.url, title: video.title, selector: c.selector, ext: c.ext, saveDir: dir, expectedSize: c.size, startNow });
      } else if (tor) {
        const all = picked.size === tor.files.length;
        await api.addTorrent({ infoHash: tor.infoHash, saveDir: dir, files: all ? null : [...picked], startNow });
      }
      onClose();
    } catch (e) { onError(String(e)); }
  };

  const tabs: { id: Mode; label: string; icon: React.ReactNode }[] = [
    { id: "http", label: "Arquivo", icon: <FileDown size={13} /> },
    { id: "video", label: "Vídeo", icon: <Video size={13} /> },
    { id: "torrent", label: "Torrent", icon: <Magnet size={13} /> },
  ];

  return (
    <Modal
      title="Informação do arquivo de download"
      onClose={onClose}
      footer={
        <div className="flex w-full flex-wrap items-center justify-center gap-2">
          <button className="btn text-xs" disabled={!ready} onClick={() => submit(false)}>Baixar mais tarde</button>
          <button className="btn btn-primary text-xs" disabled={!ready} onClick={() => submit(true)}>Iniciar download</button>
          <button className="btn text-xs" onClick={onClose}>Cancelar</button>
        </div>
      }
    >
      <div className="mb-3 flex items-center gap-1 rounded-lg border border-line bg-bg p-0.5 text-xs">
        {tabs.map((t) => (
          <button
            key={t.id}
            onClick={() => setMode(t.id)}
            className={`flex flex-1 items-center justify-center gap-1.5 rounded-md py-1 transition-colors ${
              mode === t.id ? "bg-card text-fg shadow-sm" : "text-muted hover:text-fg"
            }`}
          >
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-4 sm:flex-row">
        <div className="min-w-0 flex-1 space-y-2.5 text-xs">
          <div className="grid grid-cols-[88px_1fr] items-center gap-2">
            <label className="text-right text-muted">URL</label>
            <div className="flex gap-1.5">
              <input autoFocus className="field !py-1.5 !text-xs" placeholder={mode === "torrent" ? "magnet:?xt=…" : "https://…"} value={url} onChange={(e) => onUrl(e.target.value)} />
              {mode === "torrent" && <button className="btn !py-1.5 !text-xs" onClick={openTorrent}>Abrir…</button>}
            </div>
          </div>

          <div className="grid grid-cols-[88px_1fr] items-center gap-2">
            <label className="text-right text-muted">Categoria</label>
            <div className="flex items-center gap-1.5">
              <select className="field !py-1.5 !text-xs" value={cat} onChange={(e) => applyCat(e.target.value as Category)}>
                {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
              </select>
              {mode === "http" && (
                <select className="field !w-20 !py-1.5 !text-xs" title="Conexões" value={conn} onChange={(e) => setConn(+e.target.value)}>
                  {[1, 2, 4, 8, 16, 32, 64].map((n) => <option key={n} value={n}>{n}x</option>)}
                </select>
              )}
            </div>
          </div>

          <div className="grid grid-cols-[88px_1fr] items-center gap-2">
            <label className="text-right text-muted">Salvar como...</label>
            <div className="flex gap-1.5">
              <input
                className="field !py-1.5 !text-xs"
                value={joinPath(dir, name)}
                onChange={(e) => {
                  const s = splitPath(e.target.value, dir);
                  setDir(s.dir);
                  setName(s.name);
                }}
              />
              <button
                className="btn !px-2.5 !py-1.5 !text-xs"
                title="Escolher pasta"
                onClick={async () => { const p = await api.pickFolder(dir); if (p) setDir(p); }}
              >
                ...
              </button>
            </div>
          </div>

          <div className="grid grid-cols-[88px_1fr] items-start gap-2">
            <span />
            <fieldset className="rounded-lg border border-line px-2.5 pb-2.5 pt-1">
              <legend className="px-1">
                <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-fg">
                  <input type="checkbox" checked={remember} onChange={(e) => setRemember(e.target.checked)} className="accent-[var(--accent)]" />
                  Relembrar este caminho para a categoria &ldquo;{catLabel}&rdquo;
                </label>
              </legend>
              <input className="field !py-1 !text-[11px] text-muted" value={dir} onChange={(e) => setDir(e.target.value)} />
            </fieldset>
          </div>

          <div className="grid grid-cols-[88px_1fr] items-center gap-2">
            <label className="text-right text-muted">Descrição</label>
            <input className="field !py-1.5 !text-xs" value={desc} onChange={(e) => setDesc(e.target.value)} placeholder="Opcional" />
          </div>

          {needTools && (
            <div className="rounded-lg border border-line bg-bg p-2.5">
              <div className="font-medium">Baixar vídeos requer yt-dlp e ffmpeg</div>
              <button className="btn btn-primary mt-2 !py-1 !text-xs" disabled={installing} onClick={install}>
                {installing ? <><Loader2 size={13} className="animate-spin" />Instalando…</> : "Instalar yt-dlp + ffmpeg"}
              </button>
            </div>
          )}

          {err && <div className="rounded-lg border border-err/40 bg-err/10 px-2.5 py-1.5 text-err">{err}</div>}

          {mode === "video" && video && (
            <div className="max-h-36 space-y-1 overflow-y-auto rounded-lg border border-line bg-bg p-2">
              {video.choices.map((c, i) => (
                <button key={i} onClick={() => setChoice(i)}
                  className={`flex w-full items-center justify-between rounded px-2 py-1 text-left ${i === choice ? "bg-[var(--sel)] text-fg" : "hover:bg-hover"}`}>
                  <span>{c.label}</span>
                  <span className="num text-muted">{c.size ? `${c.approx ? "~" : ""}${bytes(c.size)}` : "—"}</span>
                </button>
              ))}
            </div>
          )}

          {mode === "torrent" && tor && (
            <div className="max-h-36 overflow-y-auto rounded-lg border border-line bg-bg p-2">
              {tor.files.map((f) => (
                <label key={f.index} className="flex cursor-pointer items-center gap-2 rounded px-1 py-0.5 hover:bg-hover">
                  <input type="checkbox" checked={picked.has(f.index)} className="accent-[var(--accent)]"
                    onChange={() => setPicked((s) => { const n = new Set(s); n.has(f.index) ? n.delete(f.index) : n.add(f.index); return n; })} />
                  <span className="min-w-0 flex-1 truncate" title={f.path}>{f.path}</span>
                  <span className="num text-muted">{bytes(f.size)}</span>
                </label>
              ))}
            </div>
          )}
        </div>

        <div className="flex w-full shrink-0 flex-row items-center justify-center gap-3 rounded-xl border border-line bg-bg p-3 sm:w-28 sm:flex-col">
          <div className="grid h-16 w-16 place-items-center rounded-2xl bg-card">
            <CatIcon cat={cat} size={36} />
          </div>
          <div className="text-center text-xs">
            {probing ? (
              <Loader2 size={15} className="mx-auto animate-spin text-muted" />
            ) : (
              <div className="num font-medium text-fg">{bytes(displaySize)}</div>
            )}
            <div className="mt-0.5 text-[11px] text-muted">{catLabel}</div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
