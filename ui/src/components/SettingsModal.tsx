import { FolderOpen, Loader2 } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "../api";
import type { HelpersStatus, Settings } from "../types";
import { Label, Modal } from "./Modal";

export function SettingsModal({ settings, onSave, onClose }: { settings: Settings; onSave: (s: Settings) => void; onClose: () => void }) {
  const [s, setS] = useState(settings);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((o) => ({ ...o, [k]: v }));
  const [h, setH] = useState<HelpersStatus | null>(null);
  const [busy, setBusy] = useState(false);
  const [herr, setHerr] = useState("");
  useEffect(() => { api.helpersStatus().then(setH); }, []);
  const install = async () => { setBusy(true); setHerr(""); try { setH(await api.installHelpers()); } catch (e) { setHerr(String(e)); } setBusy(false); };
  return (
    <Modal title="Configurações" onClose={onClose}
      footer={<><button className="btn" onClick={onClose}>Cancelar</button><button className="btn btn-primary" onClick={() => { onSave(s); onClose(); }}>Salvar</button></>}>
      <Label>Pasta padrão</Label>
      <div className="flex gap-2">
        <input className="field" value={s.downloadDir} onChange={(e) => set("downloadDir", e.target.value)} />
        <button className="btn btn-icon" onClick={async () => { const p = await api.pickFolder(s.downloadDir); if (p) set("downloadDir", p); }}><FolderOpen size={16} /></button>
      </div>

      <Label hint={s.connections}>Conexões por download</Label>
      <input type="range" min={1} max={64} value={s.connections} onChange={(e) => set("connections", +e.target.value)} className="w-full accent-[var(--accent)]" />

      <Label hint={s.maxConcurrent}>Downloads simultâneos</Label>
      <input type="range" min={1} max={16} value={s.maxConcurrent} onChange={(e) => set("maxConcurrent", +e.target.value)} className="w-full accent-[var(--accent)]" />

      <Label hint={s.speedLimitKb ? `${s.speedLimitKb} KB/s` : "ilimitado"}>Limite de velocidade por download (KB/s)</Label>
      <input type="number" min={0} className="field" value={s.speedLimitKb} onChange={(e) => set("speedLimitKb", Math.max(0, +e.target.value || 0))} />

      <Label>Tema</Label>
      <div className="flex gap-2">
        {(["dark", "light", "system"] as const).map((t) => (
          <button key={t} className={`btn flex-1 justify-center ${s.theme === t ? "!border-accent" : ""}`} onClick={() => set("theme", t)}>
            {t === "dark" ? "Escuro" : t === "light" ? "Claro" : "Sistema"}
          </button>
        ))}
      </div>

      <Label>Motores de vídeo</Label>
      <div className="rounded-xl border border-line bg-bg p-3 text-sm">
        <div className="flex justify-between"><span className="text-muted">yt-dlp</span><span className="num">{h?.ytdlp ?? "não instalado"}</span></div>
        <div className="mt-1 flex justify-between"><span className="text-muted">ffmpeg</span><span className="num">{h?.ffmpeg ?? "não instalado"}</span></div>
        {(!h?.ytdlp || !h?.ffmpeg) && (
          <button className="btn mt-3" disabled={busy} onClick={install}>{busy ? <><Loader2 size={15} className="animate-spin" />Instalando…</> : "Instalar yt-dlp + ffmpeg"}</button>
        )}
        {herr && <div className="mt-2 text-xs text-err">{herr}</div>}
      </div>

      <div className="mt-6 rounded-xl border border-line bg-bg p-3 text-xs text-muted">
        Interface baseada no motor do <b className="text-fg">Mister Download Manager</b> © Ahmed Nefzaoui, licenciado sob GPL-3.0-or-later.
        Este projeto é um fork e também é distribuído sob GPL-3.0.
      </div>
    </Modal>
  );
}
