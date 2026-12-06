import { FolderOpen, Loader2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { api } from "../api";
import { CatIcon, bytes } from "../format";
import type { ProbeOut, Settings } from "../types";
import { Label, Modal } from "./Modal";

export function AddDownloadModal({ initialUrl, settings, onClose, onError }: {
  initialUrl: string; settings: Settings; onClose: () => void; onError: (m: string) => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [name, setName] = useState("");
  const [dir, setDir] = useState(settings.downloadDir);
  const [conn, setConn] = useState(settings.connections);
  const [info, setInfo] = useState<ProbeOut | null>(null);
  const [probing, setProbing] = useState(false);
  const [probeErr, setProbeErr] = useState("");
  const seq = useRef(0);

  useEffect(() => {
    setInfo(null); setProbeErr("");
    if (!/^(https?|ftp):\/\//i.test(url.trim())) return;
    const my = ++seq.current;
    setProbing(true);
    const t = setTimeout(() => {
      api.probe(url.trim())
        .then((r) => { if (my === seq.current) { setInfo(r); setName((n) => n || r.filename); } })
        .catch((e) => { if (my === seq.current) setProbeErr(String(e)); })
        .finally(() => { if (my === seq.current) setProbing(false); });
    }, 450);
    return () => clearTimeout(t);
  }, [url]);

  const valid = /^(https?|ftp):\/\//i.test(url.trim());
  const submit = async (startNow: boolean) => {
    try {
      await api.add({ url: url.trim(), filename: name, saveDir: dir, connections: conn, startNow });
      onClose();
    } catch (e) { onError(String(e)); }
  };

  return (
    <Modal title="Novo download" onClose={onClose}
      footer={<>
        <button className="btn" disabled={!valid} onClick={() => submit(false)}>Adicionar sem iniciar</button>
        <button className="btn btn-primary" disabled={!valid} onClick={() => submit(true)}>Baixar agora</button>
      </>}>
      <Label>Endereço</Label>
      <input autoFocus className="field" placeholder="https://…" value={url} onChange={(e) => setUrl(e.target.value)} />

      <div className="mt-3 flex min-h-[52px] items-center gap-3 rounded-xl border border-line bg-bg p-3 text-sm">
        {probing ? <><Loader2 size={16} className="animate-spin text-muted" /><span className="text-muted">Analisando link…</span></>
          : info ? <><CatIcon cat={info.category} /><div className="min-w-0 flex-1"><div className="truncate font-medium">{info.filename}</div>
              <div className="num text-xs text-muted">{bytes(info.size)}{info.webPage ? " · página web" : ""}</div></div></>
          : probeErr ? <span className="text-err">{probeErr}</span>
          : <span className="text-muted">Cole um link para ver nome e tamanho.</span>}
      </div>

      <Label>Nome do arquivo</Label>
      <input className="field" value={name} onChange={(e) => setName(e.target.value)} placeholder="Automático" />

      <Label>Salvar em</Label>
      <div className="flex gap-2">
        <input className="field" value={dir} onChange={(e) => setDir(e.target.value)} />
        <button className="btn btn-icon" title="Escolher pasta" onClick={async () => { const p = await api.pickFolder(dir); if (p) setDir(p); }}><FolderOpen size={16} /></button>
      </div>

      <Label hint={conn}>Conexões</Label>
      <input type="range" min={1} max={64} value={conn} onChange={(e) => setConn(+e.target.value)} className="w-full accent-[var(--accent)]" />
    </Modal>
  );
}
