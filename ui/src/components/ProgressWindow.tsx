import { useEffect, useRef, useState } from "react";
import { api, inTauri } from "../api";
import { bytes, eta, speed } from "../format";
import type { DownloadRecord, Overview } from "../types";

type Tab = "status" | "limiter" | "complete";

const STATUS_LABEL: Record<DownloadRecord["status"], string> = {
  queued: "Na fila",
  downloading: "Baixando...",
  paused: "Pausado",
  completed: "Completo",
  error: "Erro",
};

export function ProgressWindow({ id }: { id: string }) {
  const [d, setD] = useState<DownloadRecord | null>(null);
  const [tab, setTab] = useState<Tab>("status");
  const [details, setDetails] = useState(true);
  const [useLimit, setUseLimit] = useState(false);
  const [limitKb, setLimitKb] = useState(512);
  const [closeOnDone, setCloseOnDone] = useState(false);
  const [openFolderOnDone, setOpenFolderOnDone] = useState(false);
  const prevStatus = useRef<DownloadRecord["status"] | null>(null);

  useEffect(() => {
    const apply = (ov: Overview) => {
      const found = ov.downloads.find((x) => x.id === id) ?? null;
      if (found) setD(found);
    };
    api.list().then(apply);
    let un: (() => void) | undefined;
    let dead = false;
    api.subscribe(apply).then((u) => (dead ? u() : (un = u)));
    return () => { dead = true; un?.(); };
  }, [id]);

  useEffect(() => {
    if (!d) return;
    if (d.speedLimitKb > 0) {
      setUseLimit(true);
      setLimitKb(d.speedLimitKb);
    }
  }, [d?.id]);

  const p = d ? (d.status === "completed" ? 100 : d.totalBytes ? Math.min(100, (d.downloadedBytes / d.totalBytes) * 100) : 0) : 0;

  useEffect(() => {
    if (!d || !inTauri) return;
    import("@tauri-apps/api/window").then(({ getCurrentWindow }) => {
      getCurrentWindow().setTitle(`${Math.floor(p)}% ${d.filename}`).catch(() => {});
    });
  }, [d?.filename, Math.floor(p)]);

  useEffect(() => {
    if (!d) return;
    if (prevStatus.current && prevStatus.current !== "completed" && d.status === "completed") {
      if (openFolderOnDone && d.filePath) api.openPath(d.filePath, true);
      if (closeOnDone) closeWin();
    }
    prevStatus.current = d.status;
  }, [d?.status, closeOnDone, openFolderOnDone]);

  const closeWin = async () => {
    if (inTauri) {
      const { getCurrentWindow } = await import("@tauri-apps/api/window");
      await getCurrentWindow().close();
    } else {
      window.close();
    }
  };

  if (!d) {
    return (
      <div className="grid h-screen place-items-center bg-bg text-xs text-muted">
        Carregando informações do download…
      </div>
    );
  }

  const total = d.totalBytes ?? 0;
  const active = d.status === "downloading";

  return (
    <div className="flex h-screen select-none flex-col bg-bg p-3 text-xs text-fg">
      <div className="flex gap-1 border-b border-line">
        {([
          ["status", "Status do download"],
          ["limiter", "Limitador de Velocidade"],
          ["complete", "Opções ao concluir"],
        ] as [Tab, string][]).map(([k, label]) => (
          <button
            key={k}
            onClick={() => setTab(k)}
            className={`rounded-t-md border border-b-0 px-3 py-1.5 transition-colors ${
              tab === k ? "border-line bg-panel font-medium text-fg" : "border-transparent text-muted hover:text-fg"
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="rounded-b-md border border-t-0 border-line bg-panel p-3">
        {tab === "status" && (
          <div className="space-y-1.5">
            <div className="truncate text-[11px] text-muted" title={d.url}>{d.url}</div>
            <div className="grid grid-cols-[135px_1fr] gap-y-1">
              <span className="text-muted">Status</span>
              <span className={d.status === "error" ? "text-err" : d.status === "completed" ? "text-ok" : "text-fg"}>
                {STATUS_LABEL[d.status]}{d.error ? ` — ${d.error}` : ""}
              </span>
              <span className="text-muted">Tamanho do arquivo</span>
              <span className="num">{bytes(d.totalBytes)}</span>
              <span className="text-muted">Baixado</span>
              <span className="num">{bytes(d.downloadedBytes)} ( {p.toFixed(2).replace(".", ",")} % )</span>
              <span className="text-muted">Taxa de transferência</span>
              <span className="num">{active ? speed(d.speedBps) : ""}</span>
              <span className="text-muted">Tempo restante</span>
              <span className="num">{active ? eta(d.etaSecs) : ""}</span>
              <span className="text-muted">Capacidade de retomar</span>
              <span>{d.resumable == null ? "—" : d.resumable ? "Sim" : "Não"}</span>
              {d.server && (
                <>
                  <span className="text-muted">Servidor</span>
                  <span className="flex items-center gap-1.5">
                    {d.server.flagX != null && d.server.flagY != null && (
                      <span
                        className="inline-block h-[15px] w-[20px] shrink-0 rounded-[2px] border border-line/60"
                        style={{
                          backgroundImage: "url('/flags.png')",
                          backgroundSize: "320px auto",
                          backgroundPosition: `-${(d.server.flagX / 32) * 20}px -${(d.server.flagY / 24) * 15}px`,
                        }}
                      />
                    )}
                    <span>
                      {d.server.countryCode
                        ? (new Intl.DisplayNames(["pt-BR"], { type: "region" }).of(d.server.countryCode) ?? d.server.countryCode)
                        : "—"}
                    </span>
                    {d.server.rttMs != null && (
                      <span
                        className={
                          d.server.rttMs < 80
                            ? "text-emerald-400"
                            : d.server.rttMs < 200
                              ? "text-amber-400"
                              : "text-rose-400"
                        }
                      >
                        • cerca de {d.server.rttMs} ms ({d.server.rttMs < 80 ? "perto" : d.server.rttMs < 200 ? "médio" : "longe"})
                      </span>
                    )}
                  </span>
                </>
              )}
            </div>
          </div>
        )}

        {tab === "limiter" && (
          <div className="space-y-3 py-2">
            <label className="flex cursor-pointer items-center gap-2">
              <input
                type="checkbox"
                checked={useLimit}
                onChange={(e) => {
                  const on = e.target.checked;
                  setUseLimit(on);
                  api.setDownloadSpeedLimit(d.id, on ? limitKb : 0);
                }}
                className="accent-[var(--accent)]"
              />
              <span>Usar limitador de velocidade</span>
            </label>
            <div className="flex items-center gap-2">
              <span className="text-muted">Velocidade máxima (KB/s):</span>
              <input
                type="number"
                min={1}
                disabled={!useLimit}
                value={limitKb}
                onChange={(e) => {
                  const v = Math.max(1, +e.target.value || 1);
                  setLimitKb(v);
                  if (useLimit) api.setDownloadSpeedLimit(d.id, v);
                }}
                className="field !w-28 !py-1 !text-xs disabled:opacity-40"
              />
            </div>
          </div>
        )}

        {tab === "complete" && (
          <div className="space-y-2.5 py-2">
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={closeOnDone} onChange={(e) => setCloseOnDone(e.target.checked)} className="accent-[var(--accent)]" />
              <span>Fechar esta janela ao concluir</span>
            </label>
            <label className="flex cursor-pointer items-center gap-2">
              <input type="checkbox" checked={openFolderOnDone} onChange={(e) => setOpenFolderOnDone(e.target.checked)} className="accent-[var(--accent)]" />
              <span>Abrir pasta de destino ao concluir</span>
            </label>
          </div>
        )}
      </div>

      <div className="my-2.5 h-4 overflow-hidden rounded border border-line bg-panel">
        <div
          className="h-full transition-all duration-200"
          style={{ width: `${p}%`, background: d.status === "error" ? "var(--err)" : "#16a34a" }}
        />
      </div>

      <div className="flex items-center justify-between gap-2">
        <button
          className="btn !px-3 !py-1.5 !text-xs"
          onClick={async () => {
            const next = !details;
            setDetails(next);
            if (inTauri) {
              const { getCurrentWindow, LogicalSize } = await import("@tauri-apps/api/window");
              const win = getCurrentWindow();
              const size = await win.innerSize();
              const scale = await win.scaleFactor();
              const w = Math.max(460, Math.round(size.width / scale));
              await win.setSize(new LogicalSize(w, next ? 465 : 265)).catch(() => {});
            }
          }}
        >
          {details ? "<< Ocultar detalhes" : "Mostrar detalhes >>"}
        </button>
        <div className="flex gap-2">
          {d.status === "downloading" || d.status === "queued" ? (
            <button className="btn !px-4 !py-1.5 !text-xs" onClick={() => api.pause(d.id)}>Pausar</button>
          ) : d.status !== "completed" ? (
            <button className="btn !px-4 !py-1.5 !text-xs" onClick={() => api.resume(d.id)}>Retomar</button>
          ) : null}
          <button
            className="btn !px-4 !py-1.5 !text-xs"
            onClick={async () => {
              if (d.status === "downloading" || d.status === "queued") {
                await api.pause(d.id);
              }
              await closeWin();
            }}
          >
            Cancelar
          </button>
        </div>
      </div>

      {details && (
        <div className="mt-2.5 flex min-h-0 flex-1 flex-col">
          <div className="mb-1 text-center text-[11px] text-muted">
            Posições iniciais e progresso do download por conexão
          </div>
          <div className="relative h-5 shrink-0 overflow-hidden rounded border border-line bg-panel">
            {total > 0 && d.segments.map((s, i) => {
              const left = (s.start / total) * 100;
              const width = (Math.max(0, s.cursor - s.start) / total) * 100;
              return (
                <div key={i}>
                  <div className="absolute inset-y-0 w-px bg-red-500/80" style={{ left: `${left}%` }} />
                  <div
                    className="absolute inset-y-0"
                    style={{
                      left: `${left}%`,
                      width: `${width}%`,
                      background: "linear-gradient(180deg, #60a5fa 0%, #2563eb 55%, #1d4ed8 100%)",
                    }}
                  />
                </div>
              );
            })}
            {d.status === "completed" && <div className="absolute inset-0 bg-emerald-600" />}
          </div>

          <div className="mt-2 flex-1 overflow-auto rounded border border-line bg-panel">
            <table className="w-full border-collapse text-[11px]">
              <thead className="sticky top-0 bg-card text-muted">
                <tr>
                  <th className="w-10 border-b border-r border-line px-2 py-1 text-left font-medium">Nº</th>
                  <th className="w-28 border-b border-r border-line px-2 py-1 text-left font-medium">Baixado</th>
                  <th className="border-b border-line px-2 py-1 text-left font-medium">Informações</th>
                </tr>
              </thead>
              <tbody>
                {(d.conns ?? []).map((c) => (
                  <tr key={c.id} className="border-b border-line/40 last:border-0">
                    <td className="num border-r border-line/40 px-2 py-1 text-muted">{c.id}</td>
                    <td className="num border-r border-line/40 px-2 py-1">{bytes(c.downloaded)}</td>
                    <td className="px-2 py-1 text-muted">{c.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
