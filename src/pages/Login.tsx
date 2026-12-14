import { useState, type FormEvent } from "react";
import { bff, errMsg } from "../api/client";
import { AuthShell } from "../components/AuthShell";
import { Alert, Button, Field, Input, T, cx } from "../components/ui";
import { useApp } from "../context/app-context";
import { navigate } from "../router";

export function Login() {
  const { onboarding, refreshAll, toast } = useApp();
  const [tab, setTab] = useState<"account" | "apikey">("account");
  const [login, setLogin] = useState("");
  const [password, setPassword] = useState("");
  const [apiKey, setApiKey] = useState("");
  const [apiSecret, setApiSecret] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submitAccount = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await bff.login(login.trim(), password);
      await refreshAll();
      toast("Sessão de conta iniciada.");
      navigate("/connect", true);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const submitApiKey = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      await bff.connectKey(apiKey.trim(), apiSecret.trim());
      await refreshAll();
      toast("Conectado ao painel operacional.");
      navigate("/dashboard", true);
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title={tab === "account" ? "Entrar na conta" : "Conectar com API Key"}
      description={
        tab === "account"
          ? "Autentique-se na Zona 1 para gerenciar suas chaves e acessar o painel."
          : "Informe seu par X-API-Key e X-API-Secret para acesso direto à Zona 2."
      }
    >
      <div className="grid grid-cols-2 gap-gutter-xs p-1 rounded bg-light-surface-container dark:bg-dark-surface-container">
        <button
          type="button"
          onClick={() => {
            setTab("account");
            setError("");
          }}
          className={cx(
            "py-gutter-xs px-gutter-sm rounded font-body text-label-md transition-colors duration-state-change",
            tab === "account"
              ? "bg-light-surface-container-lowest dark:bg-dark-surface-container-high shadow-sm " + T.text
              : T.muted,
          )}
        >
          Conta (Zona 1)
        </button>
        <button
          type="button"
          onClick={() => {
            setTab("apikey");
            setError("");
          }}
          className={cx(
            "py-gutter-xs px-gutter-sm rounded font-body text-label-md transition-colors duration-state-change",
            tab === "apikey"
              ? "bg-light-surface-container-lowest dark:bg-dark-surface-container-high shadow-sm " + T.text
              : T.muted,
          )}
        >
          API Key (Zona 2)
        </button>
      </div>

      {error && <Alert>{error}</Alert>}

      {tab === "account" ? (
        <form onSubmit={submitAccount} className="flex flex-col gap-gutter-md">
          <Field label="Usuário ou e-mail">
            <Input
              autoComplete="username"
              autoFocus
              value={login}
              onChange={(e) => setLogin(e.target.value)}
              required
            />
          </Field>
          <Field label="Senha">
            <Input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
            />
          </Field>
          <Button type="submit" variant="primary" icon="login" busy={busy} className="w-full justify-center">
            Entrar
          </Button>
        </form>
      ) : (
        <form onSubmit={submitApiKey} className="flex flex-col gap-gutter-md">
          <Field label="API Key (X-API-Key)">
            <Input
              autoFocus
              className="font-mono"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              required
            />
          </Field>
          <Field label="API Secret (X-API-Secret)">
            <Input
              type="password"
              className="font-mono"
              value={apiSecret}
              onChange={(e) => setApiSecret(e.target.value)}
              required
            />
          </Field>
          <Button type="submit" variant="primary" icon="vpn_key" busy={busy} className="w-full justify-center">
            Conectar painel
          </Button>
        </form>
      )}

      {onboarding?.self_signup_enabled && (
        <div className={cx("pt-gutter-sm border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40 flex items-center justify-between text-body-sm", T.muted)}>
          <span>Não possui conta?</span>
          <button
            type="button"
            onClick={() => navigate("/signup")}
            className="font-body text-label-md text-light-primary dark:text-dark-primary hover:underline"
          >
            Criar conta
          </button>
        </div>
      )}
    </AuthShell>
  );
}
