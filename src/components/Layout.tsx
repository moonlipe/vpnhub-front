import { useState, type ReactNode } from "react";
import { api } from "../api/client";
import { useApp, usePoll } from "../context/app-context";
import { initials } from "../lib/format";
import { navigate } from "../router";
import { BootstrapBanner } from "./BootstrapBanner";
import { MFABanner } from "./MFABanner";
import { Avatar, Icon, T, cx } from "./ui";

interface NavItem {
  to: string;
  label: string;
  icon: string;
  show: boolean;
  count?: number;
  alert?: number;
}

export function Layout({ route, children }: { route: string; children: ReactNode }) {
  const { whoami, session, disconnectZone2, logout } = useApp();
  const [collapsed, setCollapsed] = useState(() => {
    try {
      return localStorage.getItem("vpnhub-sidebar") === "collapsed";
    } catch {
      return false;
    }
  });
  const [counts, setCounts] = useState<{ vpns?: number; critical?: number }>({});

  usePoll(() => {
    if (!whoami) return;
    api
      .vpns()
      .then((r) => setCounts((c) => ({ ...c, vpns: (r.vpns ?? []).length })))
      .catch(() => {});
    api
      .events({ limit: 1 })
      .then((r) => setCounts((c) => ({ ...c, critical: r.counts?.critical_24h ?? 0 })))
      .catch(() => {});
  }, 30000);

  const toggle = () => {
    setCollapsed((c) => {
      try {
        localStorage.setItem("vpnhub-sidebar", c ? "open" : "collapsed");
      } catch {
        /* ignore */
      }
      return !c;
    });
  };

  if (!whoami) return null;

  const a = whoami.access;
  const profiles = whoami.profiles ?? [];
  const orgName = whoami.org?.name?.trim() || "Hub VPN";
  const orgSubtitle = whoami.org?.subtitle?.trim() || "Painel operacional";

  const items: NavItem[] = [
    { to: "/dashboard", label: "Dashboard", icon: "dashboard", show: true },
    { to: "/tuneis", label: "Túneis VPN", icon: "hub", show: true, count: counts.vpns },
    { to: "/perfis", label: "Perfis de Acesso", icon: "admin_panel_settings", show: a.settings },
    { to: "/usuarios", label: "Usuários", icon: "group", show: a.settings },
    { to: "/logs", label: "Logs & Auditoria", icon: "receipt_long", show: true, alert: counts.critical },
    { to: "/configuracoes", label: "Configurações", icon: "tune", show: a.settings },
  ];

  const name = whoami.user.display_name || whoami.user.username;
  const role = a.admin ? "Superadministrador" : profiles[0] ?? "Sem perfil";

  const handleDisconnectKey = async () => {
    await disconnectZone2();
    navigate(session.zone1 ? "/connect" : "/login", true);
  };

  const handleLogout = async () => {
    await logout();
    navigate("/login", true);
  };

  return (
    <div className="min-h-screen flex flex-col lg:flex-row">
      <aside
        className={cx(
          "w-full shrink-0 bg-light-surface-container-lowest dark:bg-dark-surface-container-low border-b lg:border-b-0 lg:border-r flex flex-col justify-between gap-gutter-lg p-gutter-md lg:p-gutter-lg lg:sticky lg:top-0 lg:h-screen transition-[width] duration-surface-enter",
          T.border,
          collapsed ? "lg:w-20" : "lg:w-64",
        )}
      >
        <div className="flex flex-col gap-gutter-xl min-h-0">
          <div className={cx("flex items-center gap-gutter-sm", collapsed ? "lg:flex-col" : "justify-between")}>
            <div className="flex items-center gap-gutter-sm min-w-0">
              <div className="w-10 h-10 rounded-md bg-light-primary dark:bg-dark-primary text-light-on-primary dark:text-dark-on-primary flex items-center justify-center shrink-0">
                <Icon name="vpn_lock" className="text-headline-sm" />
              </div>
              <div className={cx("min-w-0", collapsed && "lg:hidden")}>
                <span className={cx("font-headline text-title-md block truncate", T.text)}>{orgName}</span>
                <span className={cx("font-body text-body-sm block truncate", T.muted)}>{orgSubtitle}</span>
              </div>
            </div>
            <button
              type="button"
              onClick={toggle}
              aria-expanded={!collapsed}
              aria-label={collapsed ? "Expandir barra lateral" : "Recolher barra lateral"}
              title={collapsed ? "Expandir barra lateral" : "Recolher barra lateral"}
              className={cx(
                "hidden lg:inline-flex items-center justify-center w-8 h-8 rounded hover:bg-light-surface-container dark:hover:bg-dark-surface-container-high transition-colors duration-state-change",
                T.muted,
              )}
            >
              <Icon name={collapsed ? "chevron_right" : "chevron_left"} className="text-title-md" />
            </button>
          </div>

          <nav aria-label="Navegação principal" className="flex flex-row lg:flex-col gap-gutter-xs overflow-x-auto lg:overflow-visible">
            {items
              .filter((i) => i.show)
              .map((i) => {
                const active = route === i.to || route.startsWith(i.to + "/");
                return (
                  <a
                    key={i.to}
                    href={i.to}
                    onClick={(e) => {
                      e.preventDefault();
                      navigate(i.to);
                    }}
                    aria-current={active ? "page" : undefined}
                    title={i.label}
                    className={cx(
                      "relative flex items-center justify-between gap-gutter-sm px-gutter-md py-gutter-sm rounded transition-colors duration-state-change shrink-0",
                      collapsed && "lg:justify-center lg:px-0",
                      active
                        ? "bg-light-surface-variant/70 dark:bg-dark-surface-container-high text-light-primary dark:text-dark-primary"
                        : "text-light-on-surface-variant dark:text-dark-on-surface-variant hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container hover:text-light-on-surface dark:hover:text-dark-on-surface",
                    )}
                  >
                    <span className="flex items-center gap-gutter-sm">
                      <Icon name={i.icon} fill={active} className="text-title-md shrink-0" />
                      <span className={cx("font-body text-label-lg whitespace-nowrap", collapsed && "lg:hidden")}>
                        {i.label}
                      </span>
                    </span>
                    {i.count != null && (
                      <span
                        className={cx(
                          "font-mono text-label-sm bg-light-surface-container dark:bg-dark-surface-container-high px-gutter-sm py-0.5 rounded-full tabular-nums",
                          T.text,
                          collapsed && "lg:hidden",
                        )}
                      >
                        {i.count}
                      </span>
                    )}
                    {!!i.alert && (
                      <span
                        role="status"
                        aria-label={`${i.alert} erros críticos nas últimas 24h`}
                        className={cx(
                          "inline-flex items-center justify-center min-w-6 h-5 px-2 rounded-full bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error tabular-nums shrink-0 font-body text-label-sm",
                          collapsed && "lg:absolute lg:-top-1 lg:-right-1 lg:min-w-5 lg:h-4 lg:px-1",
                        )}
                      >
                        {i.alert}
                      </span>
                    )}
                  </a>
                );
              })}
          </nav>
        </div>

        <div className={cx("hidden lg:flex flex-col gap-gutter-sm pt-gutter-md border-t", "border-light-outline-variant/50 dark:border-dark-outline-variant/50")}>
          <a
            href="/conta"
            onClick={(e) => {
              e.preventDefault();
              navigate("/conta");
            }}
            title="Minha conta"
            className={cx(
              "flex items-center gap-gutter-sm rounded p-1 -m-1 hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors duration-state-change",
              collapsed && "justify-center",
            )}
          >
            <Avatar text={initials(name)} />
            <div className={cx("min-w-0", collapsed && "hidden")}>
              <p className={cx("font-body text-label-md truncate", T.text)}>{name}</p>
              <p className={cx("font-body text-body-sm truncate", T.muted)}>{role}</p>
            </div>
          </a>
          {session.zone2_key_id && !collapsed && (
            <p className={cx("font-mono text-[11px] truncate", T.muted)} title={`Chave ativa: ${session.zone2_key_id}`}>
              key: {session.zone2_key_id}
            </p>
          )}
          <button
            type="button"
            onClick={handleDisconnectKey}
            title="Trocar chave Zona 2"
            className={cx(
              "flex items-center gap-gutter-sm px-gutter-sm py-1 rounded font-body text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container transition-colors duration-state-change",
              T.muted,
              collapsed && "justify-center",
            )}
          >
            <Icon name="vpn_key" className="text-title-md" />
            <span className={cx(collapsed && "hidden")}>Trocar chave</span>
          </button>
          <button
            type="button"
            onClick={handleLogout}
            title="Sair"
            className={cx(
              "flex items-center gap-gutter-sm px-gutter-sm py-1 rounded font-body text-label-md hover:bg-light-surface-container-low dark:hover:bg-dark-surface-container hover:text-light-error dark:hover:text-dark-error transition-colors duration-state-change",
              T.muted,
              collapsed && "justify-center",
            )}
          >
            <Icon name="logout" className="text-title-md" />
            <span className={cx(collapsed && "hidden")}>Sair</span>
          </button>
        </div>

        <div className="flex lg:hidden items-center justify-between gap-gutter-sm">
          <a
            href="/conta"
            onClick={(e) => {
              e.preventDefault();
              navigate("/conta");
            }}
            className={cx("flex items-center gap-gutter-sm font-body text-label-md", T.text)}
          >
            <Avatar text={initials(name)} />
            {name}
          </a>
          <div className="flex items-center gap-gutter-md">
            <button type="button" onClick={handleDisconnectKey} className={cx("inline-flex items-center gap-1 font-body text-label-md", T.muted)}>
              <Icon name="vpn_key" className="text-title-md" /> Chave
            </button>
            <button type="button" onClick={handleLogout} className={cx("inline-flex items-center gap-1 font-body text-label-md", T.muted)}>
              <Icon name="logout" className="text-title-md" /> Sair
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 min-w-0 p-gutter-md sm:p-gutter-lg lg:p-page-margin">
        <div className="max-w-7xl mx-auto flex flex-col gap-gutter-xl">
          <BootstrapBanner />
          <MFABanner />
          {children}
        </div>
      </main>
    </div>
  );
}
