import { useState } from "react";
import { api, errMsg, type BatchImportInput, type BatchImportOut, type ExportedTunnel, type TunnelBundle, type TunnelSpec, type VPN } from "../api/client";
import { engineLabel } from "../lib/format";
import { checkboxCls } from "./PermToggle";
import { Alert, Button, Chip, Modal, T, cx } from "./ui";

const MAX_BYTES = 1024 * 1024;

function parseBundle(text: string): TunnelBundle {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("O arquivo não é um JSON válido.");
  }
  const root = data && typeof data === "object" && !Array.isArray(data) ? (data as Record<string, unknown>) : null;
  if (!root || root.format !== "vpnhub-tunnels") {
    throw new Error("Este arquivo não é uma exportação de túneis do painel.");
  }
  if (root.version !== 1) {
    throw new Error(`Versão ${String(root.version)} do arquivo não suportada.`);
  }
  if (!Array.isArray(root.tunnels) || root.tunnels.length === 0) {
    throw new Error("O arquivo não contém túneis.");
  }
  return root as unknown as TunnelBundle;
}

const engineOf = (s: TunnelSpec | undefined) => (s?.forti ? "forti" : s?.wireguard ? "wireguard" : "snx");

export function TunnelImport({
  existing,
  onClose,
  onDone,
}: {
  existing: VPN[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [bundle, setBundle] = useState<TunnelBundle | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<BatchImportOut | null>(null);
  const [error, setError] = useState("");
  const taken = new Set(existing.map((v) => v.container_name));

  const tunnels: ExportedTunnel[] = bundle?.tunnels ?? [];

  const load = async (file: File | undefined) => {
    setError("");
    setResult(null);
    if (!file) return;
    if (file.size > MAX_BYTES) {
      setError("Arquivo grande demais (limite de 1 MB).");
      return;
    }
    try {
      const parsed = parseBundle(await file.text());
      setBundle(parsed);
      const list = parsed.tunnels ?? [];
      setSelected(new Set(list.map((t, i) => (taken.has(t.container_name) ? -1 : i)).filter((i) => i >= 0)));
    } catch (e) {
      setError(errMsg(e));
    }
  };

  const toggle = (i: number) => {
    const next = new Set(selected);
    if (next.has(i)) next.delete(i);
    else next.add(i);
    setSelected(next);
  };

  const submitBatch = async () => {
    if (!bundle) return;
    const chosen = tunnels.filter((_, i) => selected.has(i));
    if (!chosen.length) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.importTunnelsBatch({
        version: bundle.version,
        format: bundle.format,
        tunnels: chosen as unknown as BatchImportInput["tunnels"],
      });
      setResult(res);
      onDone();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  if (result) {
    const rows = result.results ?? [];
    return (
      <Modal
        title="Resultado da importação em lote"
        onClose={onClose}
        footer={
          <Button variant="primary" icon="check" onClick={onClose}>
            Concluir
          </Button>
        }
      >
        <div className="flex flex-col gap-gutter-sm">
          {rows.map((r) => (
            <div
              key={r.container_name}
              className="flex items-center justify-between gap-gutter-sm py-gutter-xs border-b border-light-outline-variant/40 dark:border-dark-outline-variant/40 last:border-b-0"
            >
              <div className="min-w-0">
                <p className={cx("font-mono text-mono-sm truncate", T.text)}>{r.container_name}</p>
                {r.detail && <p className={cx("font-body text-body-sm", T.muted)}>{r.detail}</p>}
              </div>
              <Chip tone={r.status === "imported" || r.status === "created" ? "success" : r.status === "error" ? "error" : "neutral"}>
                {r.status}
              </Chip>
            </div>
          ))}
        </div>
      </Modal>
    );
  }

  return (
    <Modal
      title="Importar túneis em lote"
      onClose={onClose}
      footer={
        bundle && (
          <>
            <Button variant="ghost" onClick={() => setBundle(null)}>
              Outro arquivo
            </Button>
            <Button variant="primary" icon="upload" busy={busy} disabled={!selected.size} onClick={submitBatch}>
              Importar {selected.size} {selected.size === 1 ? "túnel" : "túneis"}
            </Button>
          </>
        )
      }
    >
      <div className="flex flex-col gap-gutter-md">
        {error && <Alert>{error}</Alert>}
        {!bundle ? (
          <label
            className={cx(
              "flex flex-col items-center justify-center gap-gutter-sm p-gutter-xl rounded-lg border-2 border-dashed cursor-pointer text-center transition-colors duration-state-change",
              "border-light-outline-variant dark:border-dark-outline-variant hover:border-light-primary dark:hover:border-dark-primary",
            )}
          >
            <span className={cx("font-body text-label-lg", T.text)}>Selecione o arquivo .json exportado pelo painel</span>
            <span className={cx("font-body text-body-sm", T.muted)}>
              Formato <span className="font-mono">vpnhub-tunnels v1</span> — validação e importação executadas em lote no servidor.
            </span>
            <input type="file" accept=".json,application/json" onChange={(e) => load(e.target.files?.[0])} className="sr-only" />
          </label>
        ) : (
          <div className="flex flex-col gap-gutter-xs">
            <div className="flex items-center justify-between">
              <span className={cx("font-body text-label-md", T.muted)}>{tunnels.length} túneis no arquivo</span>
              <button
                type="button"
                onClick={() => setSelected(selected.size === tunnels.length ? new Set() : new Set(tunnels.map((_, i) => i)))}
                className="font-body text-label-sm text-light-primary dark:text-dark-primary hover:underline"
              >
                {selected.size === tunnels.length ? "Desmarcar todos" : "Selecionar todos"}
              </button>
            </div>
            {tunnels.map((t, i) => {
              const exists = taken.has(t.container_name);
              return (
                <label
                  key={t.container_name + i}
                  className={cx(
                    "flex items-center gap-gutter-md px-gutter-md py-gutter-sm rounded border cursor-pointer",
                    "border-light-outline-variant/60 dark:border-dark-outline-variant/60 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container",
                  )}
                >
                  <input type="checkbox" checked={selected.has(i)} onChange={() => toggle(i)} className={checkboxCls} />
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-gutter-xs flex-wrap">
                      <span className={cx("font-body text-label-lg truncate", T.text)}>{t.display_name || t.container_name}</span>
                      <Chip>{engineLabel[engineOf(t.spec)]}</Chip>
                      {exists && <Chip tone="warning">já existe</Chip>}
                    </div>
                    <p className={cx("font-mono text-mono-sm truncate", T.muted)}>{t.container_name}</p>
                  </div>
                </label>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
