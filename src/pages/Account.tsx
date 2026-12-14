import { useState } from "react";
import { api, errMsg } from "../api/client";
import { ApiKeyManager } from "../components/ApiKeyManager";
import { PasswordForm } from "../components/PasswordForm";
import { ThemeToggle } from "../components/ThemeToggle";
import { Alert, Avatar, Button, Card, Chip, Field, Input, PageHeader, SectionTitle, T, cx } from "../components/ui";
import { useApp } from "../context/app-context";
import { fmtDateTime, initials } from "../lib/format";
import { navigate } from "../router";

export function Account() {
  const { session, accountMe, whoami, toast, refreshAccount, refreshWhoami, disconnectZone2 } = useApp();

  const user = accountMe?.user ?? whoami?.user;
  const [name, setName] = useState(user?.display_name ?? "");
  const [email, setEmail] = useState(user?.email ?? "");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (!user) return null;

  const dirty = name !== user.display_name || email !== user.email;
  const a = whoami?.access;
  const perms = a
    ? ([
        a.power && "Ligar/desligar túneis",
        a.edit && "Editar túneis",
        a.reveal && "Revelar endpoints e chaves",
        a.settings && "Configurações globais",
      ].filter(Boolean) as string[])
    : [];

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      await api.updateAccountMe(name, email);
      toast("Dados da conta atualizados.");
      await Promise.all([refreshAccount(), session.zone2 ? refreshWhoami() : Promise.resolve()]);
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <PageHeader title="Minha conta" description="Perfil, senha (Zona 1), chaves de API e conexão operacional (Zona 2).">
        <ThemeToggle />
        {!session.zone2 && session.zone1 && (
          <Button variant="primary" icon="vpn_key" onClick={() => navigate("/connect")}>
            Conectar painel (Zona 2)
          </Button>
        )}
      </PageHeader>

      <section className="grid grid-cols-1 xl:grid-cols-12 gap-gutter-lg items-start">
        <div className="xl:col-span-8 flex flex-col gap-gutter-lg">
          {session.zone1 ? (
            <>
              <Card className="flex flex-col gap-gutter-lg">
                <SectionTitle title="Dados pessoais (Zona 1)" />
                {error && <Alert>{error}</Alert>}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
                  <Field label="Nome de exibição">
                    <Input value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
                  </Field>
                  <Field label="E-mail">
                    <Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
                  </Field>
                </div>
                <div>
                  <Button variant="primary" icon="save" busy={busy} disabled={!dirty} onClick={save}>
                    Salvar
                  </Button>
                </div>
              </Card>

              <Card className="flex flex-col gap-gutter-lg">
                <SectionTitle title="Alterar senha" description="As outras sessões Zona 1 da sua conta serão encerradas." />
                <PasswordForm onDone={() => toast("Senha alterada.")} />
              </Card>

              <Card>
                <ApiKeyManager />
              </Card>
            </>
          ) : (
            <Card className="flex flex-col gap-gutter-md">
              <SectionTitle
                title="Sessão de conta (Zona 1) não iniciada"
                description="Você conectou diretamente via API Key (Zona 2). Para editar perfil, senha ou gerenciar chaves, entre com usuário e senha."
              />
              <div>
                <Button variant="primary" icon="login" onClick={() => navigate("/login")}>
                  Entrar na Zona 1
                </Button>
              </div>
            </Card>
          )}
        </div>

        <Card as="aside" className="xl:col-span-4 flex flex-col gap-gutter-md">
          <div className="flex items-center gap-gutter-sm">
            <Avatar text={initials(user.display_name || user.username)} />
            <div className="min-w-0">
              <p className={cx("font-title text-title-md truncate", T.text)}>{user.display_name || user.username}</p>
              <p className={cx("font-mono text-mono-sm truncate", T.muted)}>{user.username}</p>
            </div>
          </div>

          <div className="flex flex-col gap-gutter-xs pt-gutter-sm border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40">
            <span className={cx("font-body text-label-sm", T.muted)}>Conexão Zona 2</span>
            {session.zone2 ? (
              <div className="flex flex-col gap-gutter-xs">
                <div className="flex items-center gap-gutter-xs flex-wrap">
                  <Chip tone="success">Conectada</Chip>
                  {session.zone2_key_id && <code className={cx("font-mono text-mono-sm", T.muted)}>{session.zone2_key_id}</code>}
                </div>
                <div>
                  <Button
                    variant="ghost"
                    icon="link_off"
                    onClick={async () => {
                      await disconnectZone2();
                      navigate(session.zone1 ? "/connect" : "/login", true);
                    }}
                  >
                    Desconectar chave
                  </Button>
                </div>
              </div>
            ) : (
              <Chip tone="warning">Desconectada</Chip>
            )}
          </div>

          {whoami && a && (
            <>
              <div className="flex flex-col gap-gutter-xs">
                <span className={cx("font-body text-label-sm", T.muted)}>Perfis</span>
                <div className="flex flex-wrap gap-gutter-xs">
                  {a.admin && <Chip tone="warning">Superadministrador</Chip>}
                  {(whoami.profiles ?? []).map((p) => (
                    <Chip key={p} tone="success">
                      {p}
                    </Chip>
                  ))}
                  {!a.admin && (whoami.profiles ?? []).length === 0 && (
                    <span className={cx("font-body text-body-sm", T.muted)}>Nenhum — peça acesso a um administrador.</span>
                  )}
                </div>
              </div>
              <div className="flex flex-col gap-gutter-xs">
                <span className={cx("font-body text-label-sm", T.muted)}>Permissões</span>
                <ul className={cx("font-body text-body-sm list-disc pl-5", T.text)}>
                  <li>Visualizar status, métricas e logs</li>
                  {perms.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            </>
          )}

          <p className={cx("font-body text-body-sm pt-gutter-sm border-t border-light-outline-variant/40 dark:border-dark-outline-variant/40", T.muted)}>
            Conta criada em {fmtDateTime(user.created_at)}
          </p>
        </Card>
      </section>
    </>
  );
}
