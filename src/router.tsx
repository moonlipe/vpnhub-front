import { useCallback, useEffect, useState } from "react";

export interface RouteState {
  pathname: string;
  search: string;
  params: URLSearchParams;
}

function readLocation(): RouteState {
  if (typeof window === "undefined") {
    return { pathname: "/", search: "", params: new URLSearchParams() };
  }
  // Support legacy hash URLs (#/tuneis -> /tuneis)
  if (window.location.hash.startsWith("#/")) {
    const target = window.location.hash.slice(1);
    window.history.replaceState(null, "", target);
  }
  return {
    pathname: window.location.pathname || "/",
    search: window.location.search || "",
    params: new URLSearchParams(window.location.search),
  };
}

export function navigate(to: string, replace = false): void {
  if (typeof window === "undefined") return;
  const url = new URL(to, window.location.origin);
  if (url.pathname === window.location.pathname && url.search === window.location.search) {
    return;
  }
  if (replace) {
    window.history.replaceState(null, "", url.pathname + url.search);
  } else {
    window.history.pushState(null, "", url.pathname + url.search);
  }
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function useRoute(): [RouteState, (to: string, replace?: boolean) => void] {
  const [route, setRoute] = useState<RouteState>(readLocation);

  useEffect(() => {
    const onChange = () => setRoute(readLocation());
    window.addEventListener("popstate", onChange);
    return () => window.removeEventListener("popstate", onChange);
  }, []);

  const go = useCallback((to: string, replace = false) => {
    navigate(to, replace);
  }, []);

  return [route, go];
}
