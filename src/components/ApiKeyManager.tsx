import { useCallback, useEffect, useState, type FormEvent } from "react";
import { api, bff, errMsg, type APIKey } from "../api/client";
import { useApp } from "../context/app-context";
import { fmtDateTime } from "../lib/format";
import { Alert, Button, Chip, Field, Input, Modal, SectionTitle, T, cx } from "./ui";

export interface RevealedKeyPair {
  name: string;
  api_key: string;
  api_secret: string;
  pairedInZone2?: boolean;
}

export function ApiKeySecretModal({
  revealed,
  onClose,
  confirmLabel = "Entendi, já salvei",
}: {
  revealed: RevealedKeyPair | null;
  onClose: () => void;
  confirmLabel?: string;
}) {
  const { toast } = useApp();
  if (!revealed) return null;

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast(`${label} copiado.`);
    } catch {
      toast(`Não foi possível copiar ${label}.`, "error");
    }
  };

  return (
    <Modal onClose={onClose} title={`Chave criada: ${revealed.name}`}>
      <div className="flex flex-col gap-gutter-md">
        <Alert tone="warning">
          Guarde o <strong>api_secret</strong> agora. Ele é exibido apenas uma única vez e não pode ser recuperado depois.
          {revealed.pairedInZone2 ? " Esta chave já foi vinculada à sua sessão da Zona 2." : ""}
        </Alert>

        <div className="flex flex-col gap-gutter-xs">
          <span className={cx("font-body text-label-sm", T.muted)}>API Key (X-API-Key)</span>
          <div className="flex items-center gap-gutter-sm">
            <code className={cx("flex-1 font-mono text-mono-sm p-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container-high break-all", T.text)}>
              {revealed.api_key}
            </code>
            <Button variant="ghost" icon="content_copy" onClick={() => copy("API Key", revealed.api_key)}>
              Copiar
            </Button>
          </div>
        </div>

        <div className="flex flex-col gap-gutter-xs">
          <span className={cx("font-body text-label-sm", T.muted)}>API Secret (X-API-Secret)</span>
          <div className="flex items-center gap-gutter-sm">
            <code className={cx("flex-1 font-mono text-mono-sm p-gutter-sm rounded bg-light-surface-container dark:bg-dark-surface-container-high break-all", T.text)}>
              {revealed.api_secret}
            </code>
            <Button variant="ghost" icon="content_copy" onClick={() => copy("API Secret", revealed.api_secret)}>
              Copiar
            </Button>
          </div>
        </div>

        <div className="flex justify-end pt-gutter-sm">
          <Button variant="primary" icon="check" onClick={onClose}>
            {confirmLabel}
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function ApiKeyManager({
  onKeyPaired,
}: {
  onKeyPaired?: () => void;
}) {
  const { session, toast, disconnectZone2, refreshAll } = useApp();
  const [keys, setKeys] = useState<APIKey[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [expiresAt, setExpiresAt] = useState("");
  const [busy, setBusy] = useState(false);
  const [revealed, setRevealed] = useState<RevealedKeyPair | null>(null);
  const [revokingId, setRevokingId] = useState<number | null>(null);

  const loadKeys = useCallback(async () => {
    setError("");
    try {
      const res = await api.listKeys();
      setKeys(res.keys ?? []);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  const nowMs = Date.now();
  const activeKeys = keys.filter(
    (k) => !k.revoked_at && (!k.expires_at || new Date(k.expires_at).getTime() > nowMs),
  );
  const atLimit = activeKeys.length >= 3;
  const needsZone2ForMutations = !session.zone2 && activeKeys.length > 0;

  const create = async (e: FormEvent, alsoConnect: boolean) => {
    e.preventDefault();
    if (!name.trim()) return;
    setBusy(true);
    setError("");
    try {
      const isoExp = expiresAt ? new Date(expiresAt).toISOString() : undefined;
      if (alsoConnect) {
        const res = await bff.createAndConnectKey(name.trim(), isoExp);
        setRevealed({
          name: name.trim(),
          api_key: res.api_key,
          api_secret: res.api_secret,
          pairedInZone2: true,
        });
      } else {
        const res = await api.createKey(name.trim(), isoExp);
        setRevealed({
          name: name.trim(),
          api_key: res.api_key,
          api_secret: res.api_secret,
          pairedInZone2: false,
        });
      }
      setName("");
      setExpiresAt("");
      await loadKeys();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const revoke = async (k: APIKey) => {
    setRevokingId(k.id);
    setError("");
    try {
      await api.revokeKey(k.id);
      if (session.zone2 && session.zone2_key_id === k.key_id) {
        await disconnectZone2();
      }
      toast(`Chave "${k.name}" revogada.`);
      await loadKeys();
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setRevokingId(null);
    }
  };

  const closeModal = async () => {
    const wasPaired = revealed?.pairedInZone2;
    setRevealed(null);
    if (wasPaired) {
      await refreshAll();
      onKeyPaired?.();
    }
  };

  return (
    <div className="flex flex-col gap-gutter-lg">
      <SectionTitle
        title="Chaves de API Operacionais (Zona 2)"
        description={`Máximo de 3 chaves ativas por usuário (${activeKeys.length}/3 em uso).`}
      />

      {error && <Alert>{error}</Alert>}

      {needsZone2ForMutations && (
        <Alert tone="warning">
          Você já possui chave ativa. Conecte uma chave operacional (Zona 2) antes de gerar novas chaves ou revogar chaves existentes.
        </Alert>
      )}

      {!needsZone2ForMutations && atLimit && (
        <Alert tone="warning">
          Limite rígido de 3 chaves ativas atingido. Revogue uma chave existente antes de gerar outra.
        </Alert>
      )}

      {!needsZone2ForMutations && (
        <form onSubmit={(e) => create(e, false)} className="grid grid-cols-1 md:grid-cols-12 gap-gutter-md items-end">
          <div className="md:col-span-5">
            <Field label="Nome da chave">
              <Input
                placeholder="ex: painel-prod"
                maxLength={64}
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={atLimit || busy}
                required
              />
            </Field>
          </div>
          <div className="md:col-span-4">
            <Field label="Expiração (opcional)">
              <Input
                type="datetime-local"
                value={expiresAt}
                onChange={(e) => setExpiresAt(e.target.value)}
                disabled={atLimit || busy}
              />
            </Field>
          </div>
          <div className="md:col-span-3 flex gap-gutter-xs">
            <Button type="submit" variant="primary" icon="add" busy={busy} disabled={atLimit || !name.trim()}>
              Gerar chave
            </Button>
          </div>
        </form>
      )}

      {loading ? (
        <p className={cx("font-body text-body-sm", T.muted)}>Carregando chaves...</p>
      ) : activeKeys.length === 0 ? (
        <p className={cx("font-body text-body-sm", T.muted)}>Nenhuma chave ativa cadastrada.</p>
      ) : (
        <div className="flex flex-col divide-y divide-light-outline-variant/40 dark:divide-dark-outline-variant/40">
          {activeKeys.map((k) => {
            const isCurrentZ2 = session.zone2 && session.zone2_key_id === k.key_id;
            return (
              <div key={k.id} className="py-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md">
                <div className="min-w-0 flex flex-col gap-gutter-xs">
                  <div className="flex items-center gap-gutter-sm flex-wrap">
                    <span className={cx("font-title text-title-sm", T.text)}>{k.name}</span>
                    <code className={cx("font-mono text-mono-sm", T.muted)}>{k.key_id}</code>
                    {isCurrentZ2 && <Chip tone="success">Conectada nesta sessão</Chip>}
                  </div>
                  <div className={cx("font-body text-body-sm flex flex-wrap gap-x-gutter-md gap-y-1", T.muted)}>
                    <span>Segredo: {k.secret_hint}</span>
                    <span>Criada em {fmtDateTime(k.created_at)}</span>
                    {k.last_used_at && <span>Último uso: {fmtDateTime(k.last_used_at)}</span>}
                    {k.expires_at && <span>Expira em: {fmtDateTime(k.expires_at)}</span>}
                  </div>
                </div>
                {session.zone2 && (
                  <div className="shrink-0">
                    <Button
                      variant="danger"
                      icon="delete"
                      busy={revokingId === k.id}
                      onClick={() => revoke(k)}
                    >
                      Revogar
                    </Button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ApiKeySecretModal revealed={revealed} onClose={closeModal} />
    </div>
  );
}
