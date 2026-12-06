import { FileDown, FolderOpen, Loader2, Magnet, Video } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { CatIcon, bytes } from "../format";
import type { HelpersStatus, ProbeOut, Settings, TorrentProbe, VideoProbe } from "../types";
import { Label, Modal } from "./Modal";

type Mode = "http" | "video" | "torrent";
const VIDEO_SITES = /(youtube\.com|youtu\.be|twitch\.tv|vimeo\.com|tiktok\.com|dailymotion\.com|twitter\.com|x\.com\/.+\/status|instagram\.com|facebook\.com\/.+\/videos)/i;
const isMagnet = (s: string) => /^magnet:\?/i.test(s.trim());
const isHttp = (s: string) => /^(https?|ftp):\/\//i.test(s.trim());

function detect(s: string): Mode {
  if (isMagnet(s) || /\.torrent$/i.test(s.trim())) return "torrent";
  if (VIDEO_SITES.test(s)) return "video";
  return "http";
}

export function AddDownloadModal({ initialUrl, initialMode, settings, onClose, onError }: {
  initialUrl: string; initialMode?: Mode; settings: Settings; onClose: () => void; onError: (m: string) => void;
}) {
  const [mode, setMode] = useState<Mode>(initialMode ?? (initialUrl ? detect(initialUrl) : "http"));
  const [url, setUrl] = useState(initialUrl);
  const [name, setName] = useState("");
  const [dir, setDir] = useState(settings.downloadDir);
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

  // Pasting a different kind of link switches the tab.
  const onUrl = (v: string) => { setUrl(v); if (v.trim()) setMode(detect(v)); };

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
          if (my === seq.current) { setInfo(r); setName((n) => n || r.filename); }
        } else if (mode === "video") {
          const r = await api.probeVideo(u);
          if (my === seq.current) setVideo(r);
        } else {
          const r = await api.probeTorrent(u);
          if (my === seq.current) { setTor(r); setPicked(new Set(r.files.map((f) => f.index))); }
        }
      } catch (e) { if (my === seq.current) setErr(String(e)); }
      finally { if (my === seq.current) setProbing(false); }
    }, 450);
    return () => clearTimeout(t);
  }, [url, mode, needTools]);

  const install = async () => {
    setInstalling(true);
    try { setHelpers(await api.installHelpers()); } catch (e) { setErr(String(e)); }
    setInstalling(false);
  };

  const openTorrent = async () => { const p = await api.pickTorrentFile(); if (p) { setMode("torrent"); setUrl(p); } };

  const ready = mode === "http" ? isHttp(url) : mode === "video" ? !!video : !!tor && picked.size > 0;

  const submit = async (startNow: boolean) => {
    try {
      let rec = null;
      if (mode === "http") rec = await api.add({ url: url.trim(), filename: name, saveDir: dir, connections: conn, startNow });
      else if (mode === "video" && video) {
        const c = video.choices[choice];
        rec = await api.addVideo({ url: video.url, title: video.title, selector: c.selector, ext: c.ext, saveDir: dir, expectedSize: c.size, startNow });
      } else if (tor) {
        const all = picked.size === tor.files.length;
        rec = await api.addTorrent({ infoHash: tor.infoHash, saveDir: dir, files: all ? null : [...picked], startNow });
      }
      if (startNow && rec) await api.openProgressWindow(rec.id, rec.filename);
      onClose();
    } catch (e) { onError(String(e)); }
  };

  const tabs: { id: Mode; label: string; icon: React.ReactNode }[] = [
    { id: "http", label: "Arquivo", icon: <FileDown size={15} /> },
    { id: "video", label: "Vídeo", icon: <Video size={15} /> },
    { id: "torrent", label: "Torrent", icon: <Magnet size={15} /> },
  ];

  const pickedSize = tor ? tor.files.filter((f) => picked.has(f.index)).reduce((a, f) => a + f.size, 0) : 0;

  return (
    <Modal title="Novo download" onClose={onClose}
      footer={<>
        <button className="btn" disabled={!ready} onClick={() => submit(false)}>Adicionar sem iniciar</button>
        <button className="btn btn-primary" disabled={!ready} onClick={() => submit(true)}>Baixar agora</button>
      </>}>
      <div className="mb-4 grid grid-cols-3 gap-1 rounded-xl border border-line bg-bg p-1">
        {tabs.map((t) => (
          <button key={t.id} onClick={() => setMode(t.id)}
            className={`flex items-center justify-center gap-1.5 rounded-lg px-2 py-1.5 text-sm transition-colors ${mode === t.id ? "bg-card text-fg shadow" : "text-muted hover:text-fg"}`}>
            {t.icon}{t.label}
          </button>
        ))}
      </div>

      <Label>{mode === "torrent" ? "Magnet link ou arquivo .torrent" : "Endereço"}</Label>
      <div className="flex gap-2">
        <input autoFocus className="field" placeholder={mode === "torrent" ? "magnet:?xt=…" : "https://…"} value={url} onChange={(e) => onUrl(e.target.value)} />
        {mode === "torrent" && <button className="btn" onClick={openTorrent}>Abrir…</button>}
      </div>

      {needTools && (
        <div className="mt-3 rounded-xl border border-line bg-bg p-3 text-sm">
          <div className="font-medium">Baixar vídeos requer yt-dlp e ffmpeg</div>
          <div className="mt-1 text-xs text-muted">Serão baixados e verificados (assinatura) uma única vez.</div>
          <button className="btn btn-primary mt-3" disabled={installing} onClick={install}>
            {installing ? <><Loader2 size={15} className="animate-spin" />Instalando…</> : "Instalar yt-dlp + ffmpeg"}
          </button>
        </div>
      )}

      <div className="mt-3 min-h-[52px] rounded-xl border border-line bg-bg p-3 text-sm">
        {probing ? <div className="flex items-center gap-3"><Loader2 size={16} className="animate-spin text-muted" /><span className="text-muted">{mode === "torrent" ? "Buscando metadados (pode levar alguns segundos)…" : "Analisando link…"}</span></div>
          : err ? <span className="text-err">{err}</span>
          : mode === "http" && info ? <div className="flex items-center gap-3"><CatIcon cat={info.category} /><div className="min-w-0 flex-1"><div className="truncate font-medium">{info.filename}</div>
              <div className="num text-xs text-muted">{bytes(info.size)}{info.webPage ? " · página web" : ""}</div></div></div>
          : mode === "video" && video ? <div>
              <div className="truncate font-medium">{video.title}</div>
              <div className="mt-2 grid gap-1.5">
                {video.choices.map((c, i) => (
                  <button key={i} onClick={() => setChoice(i)}
                    className={`flex items-center justify-between rounded-lg border px-3 py-2 text-left transition-colors ${i === choice ? "border-accent bg-hover" : "border-line hover:bg-hover"}`}>
                    <span>{c.label}</span>
                    <span className="num text-xs text-muted">{c.size ? `${c.approx ? "~" : ""}${bytes(c.size)}` : "—"}</span>
                  </button>
                ))}
              </div>
            </div>
          : mode === "torrent" && tor ? <div>
              <div className="flex items-baseline justify-between gap-3"><span className="truncate font-medium">{tor.name}</span><span className="num shrink-0 text-xs text-muted">{bytes(pickedSize)} / {bytes(tor.totalBytes)}</span></div>
              <div className="mt-2 max-h-48 overflow-y-auto">
                {tor.files.map((f) => (
                  <label key={f.index} className="flex cursor-pointer items-center gap-2 rounded-md px-1 py-1 hover:bg-hover">
                    <input type="checkbox" checked={picked.has(f.index)} className="accent-[var(--accent)]"
                      onChange={() => setPicked((s) => { const n = new Set(s); n.has(f.index) ? n.delete(f.index) : n.add(f.index); return n; })} />
                    <span className="min-w-0 flex-1 truncate" title={f.path}>{f.path}</span>
                    <span className="num text-xs text-muted">{bytes(f.size)}</span>
                  </label>
                ))}
              </div>
            </div>
          : <span className="text-muted">{mode === "torrent" ? "Cole um magnet link ou abra um arquivo .torrent." : "Cole um link para ver detalhes."}</span>}
      </div>

      {mode === "http" && <><Label>Nome do arquivo</Label>
        <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Automático" /></>}

      <Label>Salvar em</Label>
      <div className="flex gap-2">
        <input className="field" value={dir} onChange={(e) => setDir(e.target.value)} />
        <button className="btn btn-icon" title="Escolher pasta" onClick={async () => { const p = await api.pickFolder(dir); if (p) setDir(p); }}><FolderOpen size={16} /></button>
      </div>

      {mode === "http" && <><Label hint={conn}>Conexões</Label>
        <input type="range" min={1} max={64} value={conn} onChange={(e) => setConn(+e.target.value)} className="w-full accent-[var(--accent)]" /></>}
    </Modal>
  );
}
