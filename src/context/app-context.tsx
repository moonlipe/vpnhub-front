import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  api,
  bff,
  sessionEvents,
  type AccountMe,
  type AuthZone,
  type BffSessionStatus,
  type OnboardingConfig,
  type WhoamiOut,
} from "../api/client";

export type Theme = "dark" | "light";

interface ToastItem {
  id: number;
  message: string;
  tone: "ok" | "error";
}

interface AppContextValue {
  loading: boolean;
  onboarding: OnboardingConfig | null;
  session: BffSessionStatus;
  accountMe: AccountMe | null;
  whoami: WhoamiOut | null;
  toast: (message: string, tone?: "ok" | "error") => void;
  refreshAll: () => Promise<void>;
  refreshWhoami: () => Promise<void>;
  refreshAccount: () => Promise<void>;
  disconnectZone2: () => Promise<void>;
  logout: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [onboarding, setOnboarding] = useState<OnboardingConfig | null>(null);
  const [session, setSession] = useState<BffSessionStatus>({ zone1: false, zone2: false });
  const [accountMe, setAccountMe] = useState<AccountMe | null>(null);
  const [whoami, setWhoami] = useState<WhoamiOut | null>(null);
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const nextToastId = useRef(1);

  const toast = useCallback((message: string, tone: "ok" | "error" = "ok") => {
    const id = nextToastId.current++;
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const refreshAccount = useCallback(async () => {
    try {
      const me = await api.accountMe();
      setAccountMe(me);
    } catch {
      setAccountMe(null);
    }
  }, []);

  const refreshWhoami = useCallback(async () => {
    try {
      const w = await api.whoami();
      setWhoami(w);
    } catch {
      setWhoami(null);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    try {
      const [cfg, sess] = await Promise.all([
        api.onboardingConfig().catch(() => null),
        bff.session().catch(() => ({ zone1: false, zone2: false })),
      ]);
      setOnboarding(cfg);
      setSession(sess);

      const tasks: Promise<void>[] = [];
      if (sess.zone1) {
        tasks.push(
          api
            .accountMe()
            .then((m) => setAccountMe(m))
            .catch(() => setAccountMe(null)),
        );
      } else {
        setAccountMe(null);
      }

      if (sess.zone2) {
        tasks.push(
          api
            .whoami()
            .then((w) => setWhoami(w))
            .catch(() => setWhoami(null)),
        );
      } else {
        setWhoami(null);
      }
      await Promise.all(tasks);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshAll();
  }, [refreshAll]);

  useEffect(() => {
    const onExpired = (ev: Event) => {
      const zone = (ev as CustomEvent<{ zone: AuthZone }>).detail?.zone;
      if (zone === "zone1") {
        setAccountMe(null);
        setSession((s) => ({ ...s, zone1: false, zone1_expires_at: undefined }));
      } else if (zone === "zone2") {
        setWhoami(null);
        setSession((s) => ({ ...s, zone2: false, zone2_key_id: undefined }));
      }
    };
    sessionEvents.addEventListener("expired", onExpired);
    return () => sessionEvents.removeEventListener("expired", onExpired);
  }, []);

  const disconnectZone2 = useCallback(async () => {
    await bff.disconnectKey().catch(() => {});
    setWhoami(null);
    setSession((s) => ({ ...s, zone2: false, zone2_key_id: undefined }));
  }, []);

  const logout = useCallback(async () => {
    await bff.logout().catch(() => {});
    setWhoami(null);
    setAccountMe(null);
    setSession({ zone1: false, zone2: false });
  }, []);

  return (
    <AppContext.Provider
      value={{
        loading,
        onboarding,
        session,
        accountMe,
        whoami,
        toast,
        refreshAll,
        refreshWhoami,
        refreshAccount,
        disconnectZone2,
        logout,
      }}
    >
      {children}
      {toasts.length > 0 && (
        <div
          aria-live="polite"
          className="fixed bottom-4 right-4 z-50 flex flex-col gap-gutter-sm max-w-sm w-full pointer-events-none px-4 sm:px-0"
        >
          {toasts.map((t) => (
            <div
              key={t.id}
              className={
                t.tone === "error"
                  ? "pointer-events-auto rounded-md px-gutter-md py-gutter-sm shadow-lg border bg-light-error-container dark:bg-dark-error-container text-light-on-error-container dark:text-dark-on-error-container border-light-error/30 dark:border-dark-error/30 font-body text-body-md"
                  : "pointer-events-auto rounded-md px-gutter-md py-gutter-sm shadow-lg border bg-light-surface-container-lowest dark:bg-dark-surface-container-high text-light-on-surface dark:text-dark-on-surface border-light-outline-variant/40 dark:border-dark-outline-variant/40 font-body text-body-md"
              }
            >
              {t.message}
            </div>
          ))}
        </div>
      )}
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside AppProvider");
  return ctx;
}

export function useTheme(): [boolean, (dark: boolean) => void] {
  const [dark, setDarkState] = useState<boolean>(() => {
    if (typeof document === "undefined") return true;
    return document.documentElement.classList.contains("dark");
  });

  const setDark = useCallback((next: boolean) => {
    setDarkState(next);
    document.documentElement.classList.toggle("dark", next);
    try {
      localStorage.setItem("vpnhub-theme", next ? "dark" : "light");
    } catch {
      /* ignore */
    }
  }, []);

  return [dark, setDark];
}

export function usePoll(fn: () => void, intervalMs: number): void {
  const saved = useRef(fn);
  saved.current = fn;

  useEffect(() => {
    saved.current();
    const id = setInterval(() => {
      if (document.visibilityState === "visible") {
        saved.current();
      }
    }, intervalMs);
    const onVisible = () => {
      if (document.visibilityState === "visible") {
        saved.current();
      }
    };
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [intervalMs]);
}
