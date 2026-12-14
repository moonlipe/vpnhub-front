import { useState, type FormEvent } from "react";
import { api, errMsg } from "../api/client";
import { AuthShell } from "../components/AuthShell";
import { Alert, Button, Field, Input, T, cx } from "../components/ui";
import { navigate, useRoute } from "../router";

export function Verify() {
  const [route] = useRoute();
  const initialToken = route.params.get("token") ?? "";
  const [token, setToken] = useState(initialToken);
  const [isInvite, setIsInvite] = useState(false);
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [doneUser, setDoneUser] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!token.trim()) {
      setError("Token de verificação ausente.");
      return;
    }
    if (isInvite) {
      if (password.length < 8) {
        setError("A senha deve ter pelo menos 8 caracteres.");
        return;
      }
      if (password !== confirm) {
        setError("As senhas não conferem.");
        return;
      }
    }

    setBusy(true);
    setError("");
    try {
      const res = await api.verify({
        token: token.trim(),
        ...(isInvite
          ? {
              username: username.trim() || undefined,
              display_name: displayName.trim() || undefined,
              password,
            }
          : {}),
      });
      setDoneUser(res.user.username);
    } catch (err) {
      const msg = errMsg(err);
      // If the token is an invitation, vpnhub-api returns 400 before consuming it
      if (!isInvite && (msg.includes("invitation") || msg.includes("password must be at least"))) {
        setIsInvite(true);
        setError("Este token é de um convite. Defina sua senha (e usuário, se necessário) para concluir.");
      } else {
        setError(msg);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title={isInvite ? "Aceitar convite" : "Confirmar e-mail"}
      description={
        isInvite
          ? "Defina sua senha de acesso para ativar a conta convidada."
          : "Confirme seu endereço de e-mail para ativar sua conta."
      }
    >
      {error && <Alert tone={isInvite ? "warning" : "error"}>{error}</Alert>}

      {doneUser ? (
        <div className="flex flex-col gap-gutter-md">
          <Alert tone="success">
            Conta <strong>{doneUser}</strong> verificada com sucesso! Agora você já pode entrar no painel.
          </Alert>
          <Button variant="primary" icon="login" onClick={() => navigate("/login")} className="w-full justify-center">
            Ir para o login
          </Button>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-gutter-md">
          {!initialToken && (
            <Field label="Token de verificação">
              <Input
                className="font-mono"
                value={token}
                onChange={(e) => setToken(e.target.value)}
                required
              />
            </Field>
          )}

          <div className="flex items-center justify-between">
            <span className={cx("font-body text-body-sm", T.muted)}>
              {isInvite ? "Fluxo de convite (definir senha)" : "Auto-cadastro (somente confirmar)"}
            </span>
            <button
              type="button"
              onClick={() => {
                setIsInvite((v) => !v);
                setError("");
              }}
              className="font-body text-label-md text-light-primary dark:text-dark-primary hover:underline"
            >
              {isInvite ? "Sou auto-cadastro" : "Recebi um convite"}
            </button>
          </div>

          {isInvite && (
            <>
              <Field label="Usuário" hint="Opcional caso o convite já tenha definido um usuário.">
                <Input
                  maxLength={40}
                  value={username}
                  onChange={(e) => setUsername(e.target.value)}
                />
              </Field>
              <Field label="Nome de exibição (opcional)">
                <Input
                  maxLength={80}
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                />
              </Field>
              <Field label="Senha" hint="Mínimo de 8 caracteres.">
                <Input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                />
              </Field>
              <Field label="Confirmar senha">
                <Input
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  value={confirm}
                  onChange={(e) => setConfirm(e.target.value)}
                  required
                />
              </Field>
            </>
          )}

          <Button type="submit" variant="primary" icon="verified_user" busy={busy} className="w-full justify-center">
            {isInvite ? "Ativar conta" : "Confirmar e-mail"}
          </Button>
        </form>
      )}
    </AuthShell>
  );
}
