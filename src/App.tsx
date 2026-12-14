import { useEffect } from "react";
import { Layout } from "./components/Layout";
import { Spinner } from "./components/ui";
import { AppProvider, useApp } from "./context/app-context";
import { Account } from "./pages/Account";
import { ConnectKey } from "./pages/ConnectKey";
import { Dashboard } from "./pages/Dashboard";
import { Login } from "./pages/Login";
import { Logs } from "./pages/Logs";
import { NotFound } from "./pages/NotFound";
import { Profiles } from "./pages/Profiles";
import { SettingsPage } from "./pages/Settings";
import { Signup } from "./pages/Signup";
import { Tunnels } from "./pages/Tunnels";
import { Users } from "./pages/Users";
import { Verify } from "./pages/Verify";
import { useRoute } from "./router";

const titles: Record<string, string> = {
  dashboard: "Dashboard",
  tuneis: "Túneis VPN",
  logs: "Logs & Auditoria",
  perfis: "Perfis de Acesso",
  usuarios: "Usuários",
  configuracoes: "Configurações",
  conta: "Minha conta",
  login: "Entrar",
  signup: "Criar conta",
  verify: "Verificar e-mail",
  connect: "Conectar chave",
};

function AppContent() {
  const { loading, onboarding, session, whoami } = useApp();
  const [route] = useRoute();

  const parts = route.pathname.split("/").filter(Boolean);
  const section = parts[0] ?? "dashboard";

  useEffect(() => {
    const org = whoami?.org?.name?.trim() || onboarding?.org_name?.trim() || "Hub VPN";
    document.title = titles[section] ? `${titles[section]} · ${org}` : org;
  }, [section, whoami, onboarding]);

  if (loading) return <Spinner />;

  // Public verification route works regardless of session state
  if (section === "verify") {
    return <Verify />;
  }

  // Zone 0: neither Zone 1 nor Zone 2 active
  if (!session.zone1 && !session.zone2) {
    if (section === "signup") return <Signup />;
    return <Login />;
  }

  // Zone 1 active, Zone 2 not yet paired
  if (!session.zone2 || !whoami) {
    if (section === "conta") {
      return (
        <main className="min-h-screen p-gutter-md sm:p-gutter-lg lg:p-page-margin">
          <div className="max-w-6xl mx-auto">
            <Account />
          </div>
        </main>
      );
    }
    return <ConnectKey />;
  }

  // Zone 2 operational panel
  const a = whoami.access;
  let page;
  switch (section) {
    case "":
    case "login":
    case "signup":
    case "connect":
    case "dashboard":
      page = <Dashboard />;
      break;
    case "tuneis":
      page = <Tunnels selectedId={parts[1] ? Number(parts[1]) : undefined} />;
      break;
    case "logs":
      page = <Logs key={route.pathname + route.search} />;
      break;
    case "perfis":
      page = a.settings ? <Profiles /> : <NotFound />;
      break;
    case "usuarios":
      page = a.settings ? <Users /> : <NotFound />;
      break;
    case "configuracoes":
      page = a.settings ? <SettingsPage /> : <NotFound />;
      break;
    case "conta":
      page = <Account />;
      break;
    default:
      page = <NotFound />;
  }

  return <Layout route={"/" + (parts[0] || "dashboard")}>{page}</Layout>;
}

export function App() {
  return (
    <AppProvider>
      <AppContent />
    </AppProvider>
  );
}
