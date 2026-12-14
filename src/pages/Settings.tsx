import { useEffect, useState } from "react";
import { api, errMsg, type Settings } from "../api/client";
import { useApp } from "../context/app-context";
import { PermToggle } from "../components/PermToggle";
import { ThemeToggle } from "../components/ThemeToggle";
import { Alert, Button, Field, Input, Modal, PageHeader, SectionTitle, Spinner, T, Textarea, cx } from "../components/ui";

const mono = "font-mono text-mono-md";

export function SettingsPage() {
  const { whoami, toast, refreshWhoami } = useApp();
  const isSuperadmin = Boolean(whoami?.access.admin);

  const [saved, setSaved] = useState<Settings | null>(null);
  const [s, setS] = useState<Settings | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [testingWebhook, setTestingWebhook] = useState(false);
  const [smtpTo, setSmtpTo] = useState(whoami?.user.email ?? "");
  const [testingSmtp, setTestingSmtp] = useState(false);
  const [revoking, setRevoking] = useState(false);

  useEffect(() => {
    api
      .settings()
      .then((r) => {
        setSaved(r);
        setS(r);
      })
      .catch((e) => setError(errMsg(e)));
  }, []);

  if (!s || !saved) return error ? <Alert>{error}</Alert> : <Spinner />;

  const dirty = JSON.stringify(s) !== JSON.stringify(saved);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS({ ...s, [k]: v });

  const numField = (
    k: "sla_latency_ms" | "handshake_max_s" | "auto_restart_min" | "sla_loss_pct" | "account_session_ttl_hours",
  ) => ({
    value: Number.isNaN(s[k]) ? "" : String(s[k]),
    onChange: (e: React.ChangeEvent<HTMLInputElement>) =>
      set(k, e.target.value === "" ? NaN : Number(e.target.value.replace(",", "."))),
  });

  const domainsText = (s.allowed_email_domains ?? []).join("\n");
  const setDomainsText = (raw: string) => {
    const list = raw
      .split(/[\n,;]+/)
      .map((d) => d.trim().toLowerCase())
      .filter(Boolean);
    set("allowed_email_domains", list);
  };

  const save = async () => {
    setBusy(true);
    setError("");
    try {
      const r = await api.updateSettings(s);
      setSaved(r);
      setS(r);
      toast("Configurações salvas.");
      await refreshWhoami();
    } catch (e) {
      setError(errMsg(e));
    } finally {
      setBusy(false);
    }
  };

  const testWebhook = async () => {
    setTestingWebhook(true);
    try {
      await api.testWebhook(s.webhook_url);
      toast("Notificação de teste enviada.");
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setTestingWebhook(false);
    }
  };

  const testSmtp = async () => {
    if (!smtpTo.trim()) return;
    setTestingSmtp(true);
    try {
      await api.testSmtp(smtpTo.trim());
      toast(`E-mail de teste enviado para ${smtpTo.trim()}.`);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setTestingSmtp(false);
    }
  };

  const revokeAll = async () => {
    try {
      const r = await api.revokeAllSessions();
      toast(`${r.revoked} ${r.revoked === 1 ? "sessão encerrada" : "sessões encerradas"}.`);
    } catch (e) {
      toast(errMsg(e), "error");
    } finally {
      setRevoking(false);
    }
  };

  const section = cx(T.card, "p-gutter-lg flex flex-col gap-gutter-lg");

  return (
    <>
      <PageHeader title="Configurações" description="Identidade do painel, limiares de SLA, notificações, onboarding e sessões.">
        <ThemeToggle />
        <Button onClick={() => setS(saved)} disabled={!dirty || busy}>
          Descartar
        </Button>
        <Button variant="primary" icon="save" busy={busy} disabled={!dirty} onClick={save}>
          Salvar alterações
        </Button>
      </PageHeader>

      {error && <Alert onClose={() => setError("")}>{error}</Alert>}

      <section className={section} aria-label="Organização">
        <SectionTitle title="Organização" description="Exibido na barra lateral, login público e título das páginas." />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
          <Field label="Nome da organização">
            <Input value={s.org_name} maxLength={40} onChange={(e) => set("org_name", e.target.value)} />
          </Field>
          <Field label="Subtítulo">
            <Input value={s.org_subtitle} maxLength={40} onChange={(e) => set("org_subtitle", e.target.value)} />
          </Field>
        </div>
      </section>

      {isSuperadmin && (
        <section className={section} aria-label="Onboarding e Sessões de Conta">
          <SectionTitle
            title="Onboarding & Sessão de Conta (Superadmin)"
            description="Domínios liberados para auto-cadastro e política de expiração da Zona 1."
          />
          <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg items-start">
            <Field
              label="Domínios permitidos para auto-cadastro"
              hint="Um domínio por linha (ou separados por vírgula). Vazio = somente por convite."
            >
              <Textarea
                rows={4}
                className={mono}
                placeholder="empresa.com.br"
                value={domainsText}
                onChange={(e) => setDomainsText(e.target.value)}
              />
            </Field>
            <div className="flex flex-col gap-gutter-md">
              <Field label="TTL da sessão de conta (horas)" hint="Duração da sessão Zona 1 (/api/v1/account/login).">
                <Input inputMode="numeric" className={mono} {...numField("account_session_ttl_hours")} />
              </Field>
              <PermToggle
                boxed={false}
                title="Renovação deslizante (sliding TTL)"
                description="Estende o prazo da sessão Zona 1 automaticamente a cada uso."
                on={s.account_session_sliding}
                onChange={(v) => set("account_session_sliding", v)}
              />
            </div>
          </div>
        </section>
      )}

      <section className={section} aria-label="Alertas e SLA">
        <SectionTitle title="Alertas e SLA" description="Limiares que colocam um túnel no estado Degradada." />
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
          <Field label="Latência máxima (ms)">
            <Input inputMode="numeric" className={mono} {...numField("sla_latency_ms")} />
          </Field>
          <Field label="Perda de pacotes (%)">
            <Input inputMode="decimal" className={mono} {...numField("sla_loss_pct")} />
          </Field>
          <Field label="Handshake WireGuard máximo (s)">
            <Input inputMode="numeric" className={mono} {...numField("handshake_max_s")} />
          </Field>
        </div>
      </section>

      <section className={section} aria-label="Notificações e SMTP">
        <SectionTitle title="Notificações & Teste SMTP" description="Configure webhook de eventos e valide o envio SMTP." />
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-gutter-sm items-end">
          <Field label="Webhook" hint="Compatível com Slack, Discord, Teams ou endpoint HTTP. Vazio desativa.">
            <Input value={s.webhook_url} type="url" placeholder="https://hooks.exemplo.com/..." className={mono} onChange={(e) => set("webhook_url", e.target.value)} />
          </Field>
          <Button icon="send" busy={testingWebhook} disabled={!s.webhook_url.trim()} onClick={testWebhook} className="md:mb-[22px]">
            Testar webhook
          </Button>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-gutter-sm items-end">
          <Field label="E-mail de teste SMTP" hint="Envia uma mensagem de validação usando as variáveis VPNHUB_SMTP_* do backend.">
            <Input type="email" placeholder="admin@empresa.com" value={smtpTo} onChange={(e) => setSmtpTo(e.target.value)} />
          </Field>
          <Button icon="mark_email_read" busy={testingSmtp} disabled={!smtpTo.trim()} onClick={testSmtp} className="md:mb-[22px]">
            Testar SMTP
          </Button>
        </div>
        <div className={cx("divide-y border-t", T.divide, "border-light-outline-variant/40 dark:border-dark-outline-variant/40")}>
          <PermToggle
            boxed={false}
            title="Notificar degradação"
            description="Além de quedas, avisa quando um túnel passa a Degradada."
            on={s.notify_warnings}
            onChange={(v) => set("notify_warnings", v)}
          />
        </div>
      </section>

      <section className={section} aria-label="Recuperação automática">
        <SectionTitle title="Recuperação automática" description="Reinicia automaticamente containers de túneis que ficarem fora do ar." />
        <div className={cx("divide-y", T.divide)}>
          <PermToggle
            boxed={false}
            title="Reiniciar túneis caídos"
            description="Não se aplica a túneis desligados manualmente pelo painel."
            on={s.auto_restart}
            onChange={(v) => set("auto_restart", v)}
          />
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-gutter-lg">
          <Field label="Aguardar antes de reiniciar (min)">
            <Input inputMode="numeric" className={mono} disabled={!s.auto_restart} {...numField("auto_restart_min")} />
          </Field>
        </div>
      </section>

      <section aria-label="Sessões" className={cx(T.card, "p-gutter-lg flex flex-col md:flex-row md:items-center md:justify-between gap-gutter-md border-light-error/40 dark:border-dark-error/40")}>
        <div>
          <h2 className={cx("font-headline text-headline-sm", T.error)}>Encerrar todas as sessões de conta</h2>
          <p className={cx("font-body text-body-sm mt-gutter-xs", T.muted)}>
            Revoga imediatamente todas as sessões Zona 1 ativas no servidor. Os túneis e chaves de API não são afetados.
          </p>
        </div>
        <Button variant="danger" icon="logout" onClick={() => setRevoking(true)} className="shrink-0">
          Encerrar sessões
        </Button>
      </section>

      {revoking && (
        <Modal
          title="Encerrar todas as sessões"
          onClose={() => setRevoking(false)}
          footer={
            <>
              <Button variant="outline" onClick={() => setRevoking(false)}>
                Cancelar
              </Button>
              <Button variant="danger" icon="logout" onClick={revokeAll}>
                Encerrar sessões
              </Button>
            </>
          }
        >
          <p className={cx("font-body text-body-md", T.muted)}>
            Todos os usuários precisarão entrar novamente na Zona 1. Os túneis não são afetados.
          </p>
        </Modal>
      )}
    </>
  );
}
