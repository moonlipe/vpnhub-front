import { useState } from "react";
import { api, type MfaItem } from "../api/client";
import { usePoll } from "../context/app-context";
import { ago } from "../lib/format";
import { navigate } from "../router";
import { Icon, T, cx } from "./ui";

export function MFABanner() {
  const [pending, setPending] = useState<MfaItem[]>([]);
  usePoll(() => {
    api
      .mfa()
      .then((r) => setPending(r.mfa ?? []))
      .catch(() => {});
  }, 3000);

  if (!pending.length) return null;
  return (
    <section aria-label="Aprovações de MFA pendentes" aria-live="assertive" className="flex flex-col gap-gutter-sm">
      {pending.map((p) => (
        <MFACard key={p.vpn_id} item={p} />
      ))}
    </section>
  );
}

export function MFACard({ item, compact }: { item: MfaItem; compact?: boolean }) {
  const error = item.kind === "error";
  return (
    <div
      role={error ? "alert" : "status"}
      className={cx(
        "animate-surface-enter flex flex-col gap-gutter-md rounded-lg border-2 p-gutter-md shadow-sm",
        !compact && "sm:flex-row sm:items-center",
        error
          ? "border-light-error/60 dark:border-dark-error/60 bg-light-error-container/40 dark:bg-dark-error-container/30"
          : "border-warning/60 dark:border-dark-secondary/60 bg-warning-container/60 dark:bg-dark-secondary-container/30",
      )}
    >
      <div className="flex items-center gap-gutter-md flex-1 min-w-0">
        <div
          className={cx(
            "w-11 h-11 rounded-md flex items-center justify-center shrink-0",
            error
              ? "bg-light-error dark:bg-dark-error text-light-on-error dark:text-dark-on-error"
              : "bg-warning dark:bg-dark-secondary text-on-warning dark:text-dark-on-secondary",
          )}
        >
          <Icon name={error ? "gpp_bad" : "phonelink_lock"} className="text-headline-sm" />
        </div>
        <div className="min-w-0">
          <p className={cx("font-body text-label-lg", T.text)}>
            {error ? "MFA não aprovado" : "Aprovação de MFA pendente"} ·{" "}
            <a
              href={`/tuneis/${item.vpn_id}`}
              onClick={(e) => {
                e.preventDefault();
                navigate(`/tuneis/${item.vpn_id}`);
              }}
              className="hover:underline"
            >
              {item.display_name}
            </a>
          </p>
          <p className={cx("font-body text-body-sm", T.muted)}>
            {item.message} · <span className="tabular-nums">{ago(item.at)}</span>
          </p>
        </div>
      </div>
      {item.number && (
        <div className="flex items-center gap-gutter-sm shrink-0">
          <span className={cx("font-body text-label-sm", T.muted)}>Número no app:</span>
          <span className="font-mono text-headline-md px-gutter-md py-gutter-xs rounded bg-light-surface-container-lowest dark:bg-dark-surface-container-high border border-light-outline-variant dark:border-dark-outline-variant tabular-nums">
            {item.number}
          </span>
        </div>
      )}
    </div>
  );
}
