import { useState } from "react";
import { api, errMsg, type BatchImportInput, type BatchImportOut, type ExportedTunnel, type TunnelBundle, type TunnelSpec, type VPN } from "../api/client";
import { engineLabel } from "../lib/format";
import { checkboxCls } from "./PermToggle";
import { Alert, Button, Chip, Field, Input, Modal, T, cx } from "./ui";

type BatchItem = NonNullable<BatchImportInput["tunnels"]>[number];
type ItemSecrets = NonNullable<BatchItem["secrets"]>;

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
  const [secretsByIdx, setSecretsByIdx] = useState<Record<number, ItemSecrets>>({});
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
      setSecretsByIdx({});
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

  const setSecret = (i: number, patch: Partial<ItemSecrets>) => {
    setSecretsByIdx((prev) => ({ ...prev, [i]: { ...prev[i], ...patch } }));
  };

  const submitBatch = async () => {
    if (!bundle) return;
    const chosen: BatchItem[] = tunnels
      .map((t, i): BatchItem | null => {
        if (!selected.has(i)) return null;
        const sec = secretsByIdx[i];
        const hasSecrets = sec && (sec.password || sec.private_key || sec.generate_key || (sec.psk && Object.keys(sec.psk).length > 0));
        return hasSecrets ? { ...t, secrets: sec } : t;
      })
      .filter((x): x is BatchItem => x !== null);
    if (!chosen.length) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.importTunnelsBatch({
        version: bundle.version,
        format: bundle.format,
        tunnels: chosen,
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
              const checked = selected.has(i);
              const pskPeers = t.needs?.psk_peers ?? [];
              const needsSecrets = Boolean(t.needs?.password || t.needs?.private_key || pskPeers.length > 0);
              const sec = secretsByIdx[i] ?? {};
              return (
                <div
                  key={t.container_name + i}
                  className={cx(
                    "rounded border",
                    "border-light-outline-variant/60 dark:border-dark-outline-variant/60",
                  )}
                >
                  <label
                    className={cx(
                      "flex items-center gap-gutter-md px-gutter-md py-gutter-sm cursor-pointer",
                      "hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container",
                    )}
                  >
                    <input type="checkbox" checked={checked} onChange={() => toggle(i)} className={checkboxCls} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-gutter-xs flex-wrap">
                        <span className={cx("font-body text-label-lg truncate", T.text)}>{t.display_name || t.container_name}</span>
                        <Chip>{engineLabel[engineOf(t.spec)]}</Chip>
                        {exists && <Chip tone="warning">já existe</Chip>}
                      </div>
                      <p className={cx("font-mono text-mono-sm truncate", T.muted)}>{t.container_name}</p>
                    </div>
                  </label>
                  {checked && needsSecrets && (
                    <div className="flex flex-col gap-gutter-sm px-gutter-md pb-gutter-md pt-gutter-xs border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
                      {t.needs?.password && (
                        <Field label="Senha">
                          <Input
                            type="password"
                            value={sec.password ?? ""}
                            placeholder="Senha exigida pelo túnel"
                            onChange={(e) => setSecret(i, { password: e.target.value })}
                          />
                        </Field>
                      )}
                      {t.needs?.private_key && (
                        <div className="flex flex-col gap-gutter-xs">
                          <label className={cx("flex items-center gap-gutter-xs font-body text-body-sm cursor-pointer", T.text)}>
                            <input
                              type="checkbox"
                              checked={sec.generate_key === true}
                              onChange={(e) => setSecret(i, { generate_key: e.target.checked })}
                              className={checkboxCls}
                            />
                            <span>Gerar nova chave privada WireGuard</span>
                          </label>
                          {!sec.generate_key && (
                            <Field label="Chave privada">
                              <Input
                                type="password"
                                className="font-mono"
                                value={sec.private_key ?? ""}
                                placeholder="Chave privada base64"
                                onChange={(e) => setSecret(i, { private_key: e.target.value })}
                              />
                            </Field>
                          )}
                        </div>
                      )}
                      {pskPeers.map((pubKey) => (
                        <Field key={pubKey} label={`PSK do peer ${pubKey.slice(0, 12)}…`}>
                          <Input
                            type="password"
                            className="font-mono"
                            value={sec.psk?.[pubKey] ?? ""}
                            placeholder="PresharedKey base64"
                            onChange={(e) =>
                              setSecret(i, {
                                psk: { ...(sec.psk ?? {}), [pubKey]: e.target.value },
                              })
                            }
                          />
                        </Field>
                      ))}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </Modal>
  );
}
