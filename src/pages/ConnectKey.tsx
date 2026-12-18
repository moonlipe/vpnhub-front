import { useEffect, useState, type FormEvent } from "react";
import { api, bff, errMsg, type APIKey } from "../api/client";
import { ApiKeySecretModal, type RevealedKeyPair } from "../components/ApiKeyManager";
import { AuthShell } from "../components/AuthShell";
import { Alert, Button, Field, Input, Spinner, T, cx } from "../components/ui";
import { useApp } from "../context/app-context";
import { navigate } from "../router";

export function ConnectKey() {
  const { accountMe, refreshAll, logout, toast } = useApp();
  const [keys, setKeys] = useState<APIKey[]>([]);
  const [keysLoading, setKeysLoading] = useState(true);
  const [keyName, setKeyName] = useState("painel-web");
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [error, setError] = useState("");
  const [busyCreate, setBusyCreate] = useState(false);
  const [busyConnect, setBusyConnect] = useState(false);
  const [revealed, setRevealed] = useState<RevealedKeyPair | null>(null);

  useEffect(() => {
    api
      .listKeys()
      .then((r) => setKeys(r.keys ?? []))
      .catch(() => {})
      .finally(() => setKeysLoading(false));
  }, []);

  const nowMs = Date.now();
  const activeKeys = keys.filter(
    (k) => !k.revoked_at && (!k.expires_at || new Date(k.expires_at).getTime() > nowMs),
  );
  const hasActiveKey = activeKeys.length > 0;

  const createAndConnect = async (e: FormEvent) => {
    e.preventDefault();
    if (!keyName.trim()) return;
    setBusyCreate(true);
    setError("");
    try {
      const res = await bff.createAndConnectKey(keyName.trim());
      // Reuse the exact same one-time reveal modal used for all users
      setRevealed({
        name: keyName.trim(),
        api_key: res.api_key,
        api_secret: res.api_secret,
        pairedInZone2: true,
      });
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusyCreate(false);
    }
  };

  const connectExisting = async (e: FormEvent) => {
    e.preventDefault();
    setBusyConnect(true);
    setError("");
    try {
      await bff.connectKey(apiKey.trim(), apiSecret.trim());
      await refreshAll();
      toast("Chave operacional conectada.");
      navigate("/dashboard", true);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusyConnect(false);
    }
  };

  const handleCloseReveal = async () => {
    setRevealed(null);
    await refreshAll();
    toast("Chave criada e conectada ao painel.");
    navigate("/dashboard", true);
  };

  return (
    <AuthShell
      maxWidth="max-w-lg"
      title="Conectar chave operacional (Zona 2)"
      description={`Olá, ${accountMe?.user.display_name || accountMe?.user.username || "operador"}. Vincule uma chave de API ao servidor BFF para acessar túneis, logs e configurações.`}
    >
      {error && <Alert>{error}</Alert>}

      {keysLoading ? (
        <Spinner />
      ) : (
        <div className="flex flex-col gap-gutter-lg">
          {!hasActiveKey ? (
            <form onSubmit={createAndConnect} className="flex flex-col gap-gutter-sm">
              <div className="flex items-center justify-between">
                <span className={cx("font-title text-title-sm", T.text)}>Opção 1: Criar primeira chave e conectar</span>
                <span className={cx("font-mono text-mono-sm", T.muted)}>0/3 ativas</span>
              </div>
              <div className="flex flex-col sm:flex-row gap-gutter-sm items-end">
                <div className="flex-1 w-full">
                  <Field label="Rótulo da chave">
                    <Input
                      maxLength={64}
                      value={keyName}
                      onChange={(e) => setKeyName(e.target.value)}
                      required
                    />
                  </Field>
                </div>
                <Button type="submit" variant="primary" icon="bolt" busy={busyCreate}>
                  Criar e conectar
                </Button>
              </div>
            </form>
          ) : (
            <Alert tone="warning">
              Esta conta já possui {activeKeys.length} {activeKeys.length === 1 ? "chave operacional ativa" : "chaves operacionais ativas"}. Por segurança, novas chaves só podem ser geradas dentro do sistema após autenticar com uma chave existente.
            </Alert>
          )}

          <div className={cx(!hasActiveKey && "border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40 pt-gutter-md")}>
            <form onSubmit={connectExisting} className="flex flex-col gap-gutter-sm">
              <span className={cx("font-title text-title-sm", T.text)}>
                {hasActiveKey ? "Conectar chave existente" : "Opção 2: Conectar chave existente"}
              </span>
              <Field label="API Key">
                <Input
                  className="font-mono"
                  value={apiKey}
                  onChange={(e) => setApiKey(e.target.value)}
                  required
                />
              </Field>
              <Field label="API Secret">
                <Input
                  type="password"
                  className="font-mono"
                  value={apiSecret}
                  onChange={(e) => setApiSecret(e.target.value)}
                  required
                />
              </Field>
              <Button type="submit" variant={hasActiveKey ? "primary" : "ghost"} icon="vpn_key" busy={busyConnect}>
                Conectar par existente
              </Button>
            </form>
          </div>

          <div className="pt-gutter-sm border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40 flex items-center justify-between gap-gutter-sm">
            <Button variant="ghost" icon="manage_accounts" onClick={() => navigate("/conta")}>
              Gerenciar conta e chaves
            </Button>
            <Button
              variant="ghost"
              icon="logout"
              onClick={async () => {
                await logout();
                navigate("/login", true);
              }}
            >
              Sair
            </Button>
          </div>
        </div>
      )}

      <ApiKeySecretModal
        revealed={revealed}
        onClose={handleCloseReveal}
        confirmLabel="Entendi, entrar no painel"
      />
    </AuthShell>
  );
}
