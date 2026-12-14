import type { ReactNode } from "react";
import { useApp } from "../context/app-context";
import { ThemeToggle } from "./ThemeToggle";
import { Alert, Icon, T, cx } from "./ui";

export function AuthShell({
  title,
  description,
  maxWidth = "max-w-md",
  children,
}: {
  title: string;
  description: string;
  maxWidth?: string;
  children: ReactNode;
}) {
  const { onboarding } = useApp();
  const orgName = onboarding?.org_name?.trim() || "Hub VPN";
  const orgSubtitle = onboarding?.org_subtitle?.trim() || "Painel de administração";

  return (
    <div className="min-h-screen flex flex-col">
      <div className="flex justify-end p-gutter-md">
        <ThemeToggle compact />
      </div>
      <div className="flex-1 flex items-center justify-center px-gutter-md pb-section">
        <div className={cx("w-full flex flex-col gap-gutter-lg animate-surface-enter", maxWidth)}>
          <div className="flex items-center gap-gutter-sm">
            <div className="w-10 h-10 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
              <Icon name="vpn_lock" className="text-headline-sm" />
            </div>
            <div className="min-w-0">
              <span className={cx("font-headline text-title-md block truncate", T.text)}>{orgName}</span>
              <span className={cx("font-body text-body-sm block truncate", T.muted)}>{orgSubtitle}</span>
            </div>
          </div>

          {onboarding?.bootstrap_warning && (
            <Alert tone="warning">
              Conta de bootstrap temporária ativa. Após entrar, convide e verifique um superadministrador permanente e remova a conta descartável.
            </Alert>
          )}

          <div className={cx(T.card, "p-gutter-lg flex flex-col gap-gutter-md")}>
            <div>
              <h1 className={cx("font-headline text-headline-md", T.text)}>{title}</h1>
              <p className={cx("font-body text-body-md mt-gutter-xs", T.muted)}>{description}</p>
            </div>
            {children}
          </div>

          <p className={cx("font-body text-body-sm text-center", T.muted)}>
            <Icon name="lock" className="text-[14px] mr-1" />
            Credenciais protegidas exclusivamente no servidor BFF (cookie HttpOnly).
          </p>
        </div>
      </div>
    </div>
  );
}
