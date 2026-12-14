import { useEffect, useMemo, useState } from "react";
import { api, errMsg, type Bucket, type DashboardOut as DashData, type VPN } from "../api/client";
import { usePoll } from "../context/app-context";
import { ThemeToggle } from "../components/ThemeToggle";
import { TrafficChart, TrafficLegend } from "../components/TrafficChart";
import { useVPNActions } from "../components/useVPNActions";
import { VPNCard } from "../components/VPNCard";
import { Alert, Button, Card, Chip, Empty, FilterChip, PageHeader, SearchInput, Segmented, Spinner, T, cx } from "../components/ui";
import { bps, bucketLabel, downloadCSV, engineLabel, fmtHM, ms, pct, statusLabel } from "../lib/format";

type Range = "1h" | "24h" | "7d";

export function Dashboard() {
  const [vpns, setVpns] = useState<VPN[] | null>(null);
  const [podmanOK, setPodmanOK] = useState(true);
  const [dash, setDash] = useState<DashData | null>(null);
  const [range, setRange] = useState<Range>("24h");
  const [error, setError] = useState("");
  const [filter, setFilter] = useState<Bucket | "all">("all");
  const [query, setQuery] = useState("");
  const [table, setTable] = useState(false);

  const loadVPNs = () =>
    api
      .vpns()
      .then((r) => {
        setVpns(r.vpns);
        setPodmanOK(r.podman_ok);
        setError("");
      })
      .catch((e) => setError(errMsg(e)));
  usePoll(loadVPNs, 10000);
  useEffect(() => {
    api.dashboard(range).then(setDash).catch((e) => setError(errMsg(e)));
  }, [range]);
  usePoll(() => api.dashboard(range).then(setDash).catch((e) => setError(errMsg(e))), 60000);

  const { run, busy, dialog } = useVPNActions(loadVPNs);

  const counts = useMemo(() => {
    const c = { all: 0, active: 0, degraded: 0, offline: 0 };
    for (const v of vpns ?? []) {
      c.all++;
      c[v.bucket]++;
    }
    return c;
  }, [vpns]);

  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return (vpns ?? []).filter(
      (v) =>
        (filter === "all" || v.bucket === filter) &&
        (!q ||
          [v.display_name, v.container_name, engineLabel[v.type], ...v.routes, ...v.tunnel_addrs].some((s) => s.toLowerCase().includes(q))),
    );
  }, [vpns, filter, query]);

  if (!vpns && !error) return <Spinner />;
  const list = vpns ?? [];
  const running = list.filter((v) => v.container_state === "running").length;
  const nowTraffic = list.reduce((s, v) => s + v.rx_bps + v.tx_bps, 0);
  const lat = list.map((v) => v.latency_ms).filter((x): x is number => x != null);
  const latAvg = lat.length ? lat.reduce((a, b) => a + b, 0) / lat.length : null;
  const sla = 40;
  const alerts = list.filter((v) => v.bucket !== "active" && v.status !== "stopped");
  const onlinePct = list.length ? running / list.length : null;

  const exportCSV = () =>
    downloadCSV(
      `tuneis-${new Date().toISOString().slice(0, 10)}.csv`,
      ["Túnel", "Container", "Engine", "Status", "Motivo", "RX (bps)", "TX (bps)", "Latência (ms)", "Perda (%)", "Rotas"],
      list.map((v) => [
        v.display_name,
        v.container_name,
        engineLabel[v.type],
        statusLabel[v.status],
        v.reason,
        Math.round(v.rx_bps * 8),
        Math.round(v.tx_bps * 8),
        v.latency_ms ?? "",
        v.loss_pct ?? "",
        v.routes.join(" "),
      ]),
    );

  return (
    <>
      <PageHeader title="Dashboard geral das VPNs" description="Monitoramento em tempo real dos túneis e containers Podman da malha.">
        <SearchInput value={query} onChange={setQuery} placeholder="Buscar túnel ou sub-rede..." />
        <ThemeToggle />
        <Button icon="download" onClick={exportCSV} disabled={!list.length}>
          Exportar relatório
        </Button>
      </PageHeader>

      {error && <Alert>{error}</Alert>}
      {!podmanOK && <Alert tone="warning">O painel não conseguiu falar com o Podman; os status abaixo podem estar desatualizados.</Alert>}

      <section aria-label="Indicadores gerais" className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-gutter-lg items-stretch">
        <KPI
          title="Containers VPN"
          chip={onlinePct == null ? undefined : <Chip tone={onlinePct === 1 ? "success" : "warning"}>{pct(onlinePct, 0)} online</Chip>}
          value={`${running} / ${list.length}`}
          sub="Containers Podman em execução"
        />
        <KPI
          title="Tráfego"
          chip={<Chip tone="neutral">agora</Chip>}
          value={bps(nowTraffic)}
          sub={
            dash?.summary.peak_at ? `Pico de ${bps(dash.summary.peak_bps)} às ${fmtHM(new Date(dash.summary.peak_at))}` : "Sem pico registrado"
          }
        />
        <KPI
          title="Latência"
          chip={<Chip tone={latAvg != null && latAvg > sla ? "warning" : "neutral"}>SLA &lt; {sla} ms</Chip>}
          value={ms(latAvg)}
          sub={dash?.summary.availability != null ? `Disponibilidade de ${pct(dash.summary.availability)}` : "Disponibilidade sem dados"}
        />
        <KPI
          title="Alertas ativos"
          chip={alerts.length ? <Chip tone="warning">Atenção</Chip> : <Chip tone="success">Tudo certo</Chip>}
          value={`${alerts.length} ${alerts.length === 1 ? "túnel" : "túneis"}`}
          sub={
            alerts.length
              ? [counts.degraded && `${counts.degraded} degradado${counts.degraded > 1 ? "s" : ""}`, alerts.length - counts.degraded > 0 && `${alerts.length - counts.degraded} offline`]
                  .filter(Boolean)
                  .join(" · ")
              : "Nenhum túnel degradado ou offline"
          }
        />
      </section>

      <Card className="flex flex-col gap-gutter-lg" aria-label="Tráfego consolidado">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md">
          <div>
            <h2 className={cx("font-headline text-headline-sm", T.text)}>Tráfego consolidado dos túneis</h2>
            <p className={cx("font-body text-body-sm mt-gutter-xs", T.muted)}>
              Comparativo de entrada (RX) e saída (TX) somando os túneis que você acompanha
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-md">
            <TrafficLegend />
            <Segmented
              label="Período do gráfico"
              value={range}
              onChange={setRange}
              options={[
                { value: "1h", label: "1h" },
                { value: "24h", label: "24h" },
                { value: "7d", label: "7d" },
              ]}
            />
            <button
              type="button"
              onClick={() => setTable(!table)}
              aria-pressed={table}
              className={cx("inline-flex items-center gap-1 font-body text-label-md hover:underline", T.primary)}
            >
              {table ? "Ver gráfico" : "Ver tabela"}
            </button>
          </div>
        </div>
        {dash ? (
          <TrafficChart
            series={dash.series}
            since={dash.series[0]?.t ?? new Date(Date.now() - (range === "1h" ? 3600e3 : range === "24h" ? 86400e3 : 7 * 86400e3)).toISOString()}
            bucketSeconds={range === "1h" ? 60 : range === "24h" ? 900 : 3600}
            showTable={table}
          />
        ) : (
          <Spinner />
        )}
      </Card>

      <section aria-label="Túneis VPN" className="flex flex-col gap-gutter-lg">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-gutter-md">
          <div>
            <h2 className={cx("font-headline text-headline-md", T.text)}>Containers VPN</h2>
            <p className={cx("font-body text-body-sm mt-gutter-xs", T.muted)}>
              Exibindo {shown.length} de {list.length} containers Podman
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-gutter-sm" role="group" aria-label="Filtrar túneis por status">
            <FilterChip active={filter === "all"} onClick={() => setFilter("all")}>
              Todas ({counts.all})
            </FilterChip>
            {(["active", "degraded", "offline"] as Bucket[]).map((b) => (
              <FilterChip key={b} active={filter === b} onClick={() => setFilter(b)}>
                {bucketLabel[b]} ({counts[b]})
              </FilterChip>
            ))}
          </div>
        </div>
        {shown.length === 0 ? (
          <Card>
            <Empty icon="hub" title={list.length ? "Nenhum túnel neste filtro" : "Nenhum túnel disponível"}>
              {list.length
                ? "Ajuste a busca ou o filtro de status."
                : "Não há containers de VPN visíveis para o seu perfil. Containers com a label vpnhub.type ou com a imagem do vpn-hub são descobertos automaticamente."}
            </Empty>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-gutter-lg items-stretch">
            {shown.map((v) => (
              <VPNCard
                key={v.id}
                vpn={v}
                busy={busy === v.id}
                onPower={(on) => run(v, on ? "start" : "stop")}
                onRestart={() => run(v, "restart")}
              />
            ))}
          </div>
        )}
      </section>
      {dialog}
    </>
  );
}

function KPI({ title, chip, value, sub }: { title: string; chip?: React.ReactNode; value: string; sub: string }) {
  return (
    <article className={cx(T.card, "h-full p-gutter-lg flex flex-col gap-gutter-sm")}>
      <header className="flex items-center justify-between gap-gutter-sm">
        <h2 className={cx("font-body text-label-md whitespace-nowrap", T.muted)}>{title}</h2>
        {chip}
      </header>
      <p className={cx("font-headline text-headline-lg tabular-nums", T.text)}>{value}</p>
      <p className={cx("font-body text-body-sm", T.muted)}>{sub}</p>
    </article>
  );
}
