import { useApp } from "../context/app-context";
import { navigate } from "../router";
import { Button, Icon, T, cx } from "./ui";

export function BootstrapBanner() {
  const { whoami } = useApp();
  if (!whoami?.bootstrap_warning) return null;

  const canManageUsers = Boolean(whoami.access.admin || whoami.access.settings);

  return (
    <div
      role="alert"
      className="rounded-lg border-2 border-warning/60 dark:border-dark-secondary/60 bg-warning-container/70 dark:bg-dark-secondary-container/30 p-gutter-md flex flex-col sm:flex-row sm:items-center justify-between gap-gutter-md"
    >
      <div className="flex items-start sm:items-center gap-gutter-md min-w-0">
        <div className="w-10 h-10 rounded-md bg-warning dark:bg-dark-secondary text-on-warning dark:text-dark-on-secondary flex items-center justify-center shrink-0">
          <Icon name="security_update_warning" className="text-headline-sm" />
        </div>
        <div className="min-w-0">
          <p className={cx("font-body text-label-lg", T.text)}>
            Conta de bootstrap temporária ativa
          </p>
          <p className={cx("font-body text-body-sm", T.muted)}>
            Convide e verifique um superadministrador permanente por e-mail e remova a conta descartável em Usuários para encerrar este alerta.
          </p>
        </div>
      </div>
      {canManageUsers && (
        <Button
          variant="ghost"
          icon="group"
          onClick={() => navigate("/usuarios")}
          className="shrink-0"
        >
          Ir para Usuários
        </Button>
      )}
    </div>
  );
}
