import { useState, type FormEvent } from "react";
import { api, errMsg } from "../api/client";
import { AuthShell } from "../components/AuthShell";
import { Alert, Button, Field, Input, T, cx } from "../components/ui";
import { useApp } from "../context/app-context";
import { navigate } from "../router";

export function Signup() {
  const { onboarding } = useApp();
  const [username, setUsername] = useState("");
  const [displayName, setDisplayName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState("");
  const [sentMessage, setSentMessage] = useState("");
  const [resendMsg, setResendMsg] = useState("");
  const [busy, setBusy] = useState(false);

  if (onboarding && !onboarding.self_signup_enabled) {
    return (
      <AuthShell
        title="Auto-cadastro desativado"
        description="Esta organização opera em modo somente por convite."
      >
        <Alert tone="warning">
          Solicite um convite a um administrador ou entre com uma conta existente.
        </Alert>
        <Button variant="primary" icon="arrow_back" onClick={() => navigate("/login")} className="w-full justify-center">
          Voltar para o login
        </Button>
      </AuthShell>
    );
  }

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (password !== confirm) {
      setError("As senhas não conferem.");
      return;
    }
    setBusy(true);
    setError("");
    setResendMsg("");
    try {
      const res = await api.signup({
        username: username.trim(),
        email: email.trim(),
        display_name: displayName.trim() || undefined,
        password,
      });
      setSentMessage(res.message || "Enviamos um link de confirmação para o seu e-mail.");
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  const resend = async () => {
    if (!email.trim()) return;
    setBusy(true);
    setError("");
    try {
      const res = await api.resendVerification(email.trim());
      setResendMsg(res.message || "E-mail de confirmação reenviado.");
    } catch (err) {
      setError(errMsg(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <AuthShell
      title="Criar conta"
      description="Cadastre-se com um e-mail corporativo autorizado para receber o link de verificação."
    >
      {error && <Alert>{error}</Alert>}

      {sentMessage ? (
        <div className="flex flex-col gap-gutter-md">
          <Alert tone="success">{sentMessage}</Alert>
          {resendMsg && <Alert tone="success">{resendMsg}</Alert>}
          <p className={cx("font-body text-body-sm", T.muted)}>
            Verifique sua caixa de entrada para <strong>{email}</strong> e clique no link recebido.
          </p>
          <div className="flex flex-col sm:flex-row gap-gutter-sm">
            <Button variant="ghost" icon="forward_to_inbox" busy={busy} onClick={resend} className="flex-1 justify-center">
              Reenviar e-mail
            </Button>
            <Button variant="primary" icon="login" onClick={() => navigate("/login")} className="flex-1 justify-center">
              Ir para login
            </Button>
          </div>
        </div>
      ) : (
        <form onSubmit={submit} className="flex flex-col gap-gutter-md">
          <Field label="Usuário" hint="3 a 40 caracteres (letras, números, . _ -).">
            <Input
              minLength={3}
              maxLength={40}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
            />
          </Field>
          <Field label="Nome de exibição (opcional)">
            <Input
              maxLength={80}
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
            />
          </Field>
          <Field label="E-mail">
            <Input
              type="email"
              maxLength={254}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              required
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
          <Button type="submit" variant="primary" icon="person_add" busy={busy} className="w-full justify-center">
            Cadastrar
          </Button>
        </form>
      )}

      <div className={cx("pt-gutter-sm border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40 flex items-center justify-between text-body-sm", T.muted)}>
        <span>Já tem conta verificada?</span>
        <button
          type="button"
          onClick={() => navigate("/login")}
          className="font-body text-label-md text-light-primary dark:text-dark-primary hover:underline"
        >
          Entrar
        </button>
      </div>
    </AuthShell>
  );
}
