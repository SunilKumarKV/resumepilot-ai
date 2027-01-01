"use client";

import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from "react";
import { toast } from "sonner";
import { SubscriptionDirectory } from "./subscriptions";
import { candidateApi } from "../../lib/candidate-api";
import { Button } from "../../components/ui/button";
import { Input } from "../../components/ui/input";
import { Select } from "../../components/ui/select";

type Page<T> = { items: T[]; page: number; pageSize: number; total: number };
type Account = { id: string; email: string; suspendedAt: string | null; platformAdmin: boolean;
  createdAt: string; emailVerifiedAt: string | null };
type Feedback = { id: string; content: string; state: string; createdAt: string };
type Audit = { id: string; actorId: string | null; action: string; target: string; detail: Record<string, string | boolean>; createdAt: string };
type Configuration = { flags: { key: string; enabled: boolean; updatedAt: string | null }[];
  prompts: { task: string; version: string; model: string | null }[] };
type Health = { api: string; database: string; observedAt: string; worker?: {
  status: string; issues: string[]; lastHeartbeatAt: string | null; queuedCount: number;
  oldestQueuedAgeSeconds: number | null; expiredClaims: number; recentFailures: number; failureWindowMinutes: number;
} | null };
type Metrics = {
  asOf: string; from: string; to: string; task: string;
  jobs: { state: string; reused: boolean; _count: { _all: number } }[];
  currentQueue: { state: string; _count: { _all: number } }[];
  ai: { calls: number; measuredLatencyCalls: number; meanMs: number | null; knownTokens: number | null;
    unknownUsage: number; knownUsd: string | null; unknownCost: number; unsupported: number | null };
  api: { requests: number; serverErrors: number; clientErrors: number; serverErrorRate: number | null } | null;
  failures: { id: string; task: string; attempts: number; category: string; finishedAt: string }[];
  activity: { resumes: number; reports: number; applications: number; signups: number } | null;
  evaluations: { id: string; task: string; model: string; promptVersion: string; passed: boolean;
    successfulFixtures: number; totalFixtures: number; createdAt: string }[];
};

const box = "rounded-xl border border-border bg-surface-muted p-4";
const labelStyle = "grid min-w-0 gap-1 text-sm font-medium";
const failureLabels: Record<string, string> = {
  provider_timeout: "Provider timeout", invalid_response: "Invalid provider response",
  provider_error: "Provider error", provider_changed: "Provider changed",
  unusable_text: "No usable text", source_changed: "Source changed",
  worker_interrupted: "Worker interrupted", unknown: "Uncategorized",
};
const feedbackLabels: Record<string, string> = { open: "Open", inReview: "In Review", resolved: "Resolved" };
const reportDate = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });
const dateTime = (value: string) => reportDate.format(new Date(value)) + " UTC";

function useResource<T>(path: string) {
  const [nonce, setNonce] = useState(0);
  const [result, setResult] = useState<{ path: string; nonce: number; data?: T; error?: string }>();
  const retry = useCallback(() => setNonce((value) => value + 1), []);
  useEffect(() => {
    let active = true;
    void candidateApi<T>(path).then((data) => {
      if (active) setResult({ path, nonce, data });
    }).catch(() => {
      if (active) setResult({ path, nonce, error: "This section could not be loaded." });
    });
    return () => { active = false; };
  }, [path, nonce]);
  return { retry, ...(result?.path === path && result.nonce === nonce ? result : {}) };
}

function Resource<T>({ resource, children }: {
  resource: ReturnType<typeof useResource<T>>; children: (data: T) => ReactNode;
}) {
  if (resource.error) return <div className="grid justify-items-start gap-2">
    <p role="alert">{resource.error}</p><Button variant="secondary" onClick={resource.retry}>Retry</Button>
  </div>;
  if (resource.data === undefined) return <p role="status">Loading…</p>;
  return children(resource.data);
}

function Pages<T>({ data, setPage }: { data: Page<T>; setPage: (page: number) => void }) {
  return <div className="flex flex-wrap items-center gap-2">
    <Button variant="secondary" size="sm" disabled={data.page === 1} onClick={() => setPage(data.page - 1)}>Previous</Button>
    <span className="text-sm">Page {data.page} · {data.total} records</span>
    <Button variant="secondary" size="sm" disabled={data.page * data.pageSize >= data.total}
      onClick={() => setPage(data.page + 1)}>Next</Button>
  </div>;
}

function Metric({ name, value }: { name: string; value: string | number | null }) {
  return <div className="min-w-0 rounded-lg border border-border bg-surface p-3">
    <dt className="text-sm text-ink-muted">{name}</dt>
    <dd className="wrap-anywhere font-semibold">{value ?? "Unavailable"}</dd>
  </div>;
}

function MetricsPanel() {
  const [query, setQuery] = useState("");
  const [dates, setDates] = useState<{ from: string; to: string }>();
  const [error, setError] = useState("");
  const metrics = useResource<Metrics>(`/admin/metrics${query}`);
  const health = useResource<Health>("/admin/health");
  const configuration = useResource<Configuration>("/admin/configuration");
  function filter(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const from = String(form.get("from") ?? "");
    const to = String(form.get("to") ?? "");
    const today = new Date().toISOString().slice(0, 10);
    if (!from || !to || to < from || to > today || Date.parse(to) - Date.parse(from) >= 90 * 86_400_000) {
      setError("Choose a range of 1–90 days ending on or before today.");
      return;
    }
    setError("");
    setDates({ from, to });
    const next = `?${new URLSearchParams({ from, to, task: String(form.get("task")) })}`;
    if (query === next) metrics.retry();
    else setQuery(next);
  }
  return <section className="grid gap-4" aria-labelledby="operations-heading">
    <h2 id="operations-heading" className="text-xl font-semibold">Service and activity</h2>
    <Resource resource={health}>{(data) => <div className={box}>
      <p>API {data.api} · Database {data.database}</p>
      <p className="text-sm text-ink-muted">Checked {dateTime(data.observedAt)}</p>
      {data.worker ? <div className="mt-3">
        <p>Analysis worker {data.worker.status === "ready" ? "ready" : "needs attention"}</p>
        <p>Last heartbeat {data.worker.lastHeartbeatAt ? dateTime(data.worker.lastHeartbeatAt) : "not recorded for this release"}</p>
        <p>Queued {data.worker.queuedCount} · Oldest queued {data.worker.oldestQueuedAgeSeconds === null
          ? "none" : `${data.worker.oldestQueuedAgeSeconds} seconds`}</p>
        <p>Expired claims {data.worker.expiredClaims} · Failures in the last {data.worker.failureWindowMinutes} minutes {data.worker.recentFailures}</p>
        {data.worker.issues.includes("queue_delayed") && <p>Runnable jobs have waited longer than the configured limit.</p>}
      </div> : <p>Analysis worker status unavailable.</p>}
    </div>}</Resource>
    <form onSubmit={filter} className="flex flex-wrap items-end gap-3">
      <label className={labelStyle}>From (UTC)<Input type="date" name="from" required
        value={dates?.from ?? metrics.data?.from ?? ""} onChange={(event) => setDates({
          from: event.target.value, to: dates?.to ?? metrics.data?.to ?? "",
        })} /></label>
      <label className={labelStyle}>Through (UTC)<Input type="date" name="to" required
        value={dates?.to ?? metrics.data?.to ?? ""} onChange={(event) => setDates({
          from: dates?.from ?? metrics.data?.from ?? "", to: event.target.value,
        })} /></label>
      <label className={labelStyle}>Task<Select name="task"><option value="all">All recorded activity</option>
        {configuration.data?.prompts.map(({ task }) => <option key={task} value={task}>{task}</option>)}</Select></label>
      <Button type="submit">Apply filters</Button>
    </form>
    {error && <p role="alert" className="text-danger">{error}</p>}
    <Resource resource={metrics}>{(data) => <>
      <p className="text-sm text-ink-muted">{data.from} through {data.to} UTC. Observed {dateTime(data.asOf)}.</p>
      <dl className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        <Metric name="Analysis jobs submitted" value={data.jobs.reduce((sum, group) => sum + group._count._all, 0)} />
        <Metric name="Submitted jobs now succeeded" value={data.jobs.filter((group) => group.state === "succeeded").reduce((sum, group) => sum + group._count._all, 0)} />
        <Metric name="Submitted jobs now failed" value={data.jobs.filter((group) => group.state === "failed").reduce((sum, group) => sum + group._count._all, 0)} />
        <Metric name="Current queued / running" value={["queued", "running"].map((state) => data.currentQueue.find((group) => group.state === state)?._count._all ?? 0).join(" / ")} />
        <Metric name="Reused analysis results" value={data.jobs.filter((group) => group.reused).reduce((sum, group) => sum + group._count._all, 0)} />
        <Metric name="API responses" value={data.api?.requests ?? null} />
        <Metric name="API 4xx / 5xx responses" value={data.api ? `${data.api.clientErrors} / ${data.api.serverErrors}` : null} />
        <Metric name="API 5xx rate" value={data.api?.serverErrorRate == null ? null : `${(data.api.serverErrorRate * 100).toFixed(2)}%`} />
        <Metric name="AI provider attempts" value={data.ai.calls} />
        <Metric name={`Mean AI latency (${data.ai.measuredLatencyCalls} measured)`} value={data.ai.meanMs === null ? null : `${Math.round(data.ai.meanMs)} ms`} />
        <Metric name={`Known tokens (${data.ai.unknownUsage} attempts unknown)`} value={data.ai.knownTokens} />
        <Metric name={`Known estimated USD (${data.ai.unknownCost} attempts unknown)`} value={data.ai.knownUsd} />
        <Metric name="Unsupported entries discarded" value={data.ai.unsupported} />
        {data.activity && <><Metric name="Resumes created" value={data.activity.resumes} />
          <Metric name="Reports saved" value={data.activity.reports} />
          <Metric name="Applications tracked" value={data.activity.applications} />
          <Metric name="Accounts created" value={data.activity.signups} /></>}
      </dl>
      <p className="text-sm text-ink-muted">Queue counts are live. Other counts cover retained records in the selected dates. AI usage counts provider attempts, including retries. API 5xx rate divides server errors by completed responses and is available for all activity.</p>
      <div className={box}>
        <h3 className="font-semibold">Recent failed jobs</h3>
        {data.failures.length ? <ul className="mt-2 grid gap-2">{data.failures.map((item) =>
          <li key={item.id} className="wrap-anywhere border-t border-border pt-2">
            <strong>{failureLabels[item.category]}</strong> · {item.task} · {item.attempts} attempts
            <p className="text-sm text-ink-muted">{item.id} · {dateTime(item.finishedAt)}</p>
          </li>)}</ul> : <p>No failed jobs finished in this range.</p>}
      </div>
      <div className={box}>
        <h3 className="font-semibold">Recorded model evaluations</h3>
        {data.evaluations.length ? <ul className="mt-2 grid gap-2">{data.evaluations.map((run) => <li key={run.id} className="wrap-anywhere border-t border-border pt-2">
          <strong>{run.passed ? "Passed" : "Failed"}</strong> · {run.model} · {run.promptVersion}
          <p className="text-sm text-ink-muted">{run.successfulFixtures}/{run.totalFixtures} fixtures · {run.task} · {dateTime(run.createdAt)}</p>
        </li>)}</ul> : <p>Evaluation results are unavailable for this range.</p>}
      </div>
    </>}</Resource>
  </section>;
}

function AccountRow({ account, refresh }: { account: Account; refresh: () => void }) {
  const [pending, setPending] = useState(false);
  const action = account.suspendedAt ? "Reinstate" : "Suspend";
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const reason = new FormData(event.currentTarget).get("reason");
    setPending(true);
    try {
      await candidateApi(`/admin/accounts/${account.id}`, "PATCH", { suspended: !account.suspendedAt, reason });
      toast.success(account.suspendedAt ? "Account reinstated." : "Account suspended.");
      refresh();
    } catch (error) { toast.error((error as Error).message); }
    finally { setPending(false); }
  }
  return <li className={box}>
    <p className="wrap-anywhere font-semibold">{account.email}</p>
    <p className="text-sm text-ink-muted">{account.suspendedAt ? "Suspended" : "Active"} · {account.emailVerifiedAt ? "Verified" : "Unverified"}{account.platformAdmin ? " · Platform admin" : ""}</p>
    <p className="text-sm text-ink-muted">Signed up {dateTime(account.createdAt)}</p>
    <form className="mt-3 flex flex-wrap items-end gap-2" onSubmit={submit}>
      <label className={labelStyle}>Reason for {action.toLowerCase()}
        <Select name="reason" required defaultValue="">
          <option value="" disabled>Choose a reason</option>
          <option value="policy_violation">Policy violation</option>
          <option value="security_review">Security review</option>
          <option value="resolved_review">Resolved review</option>
          <option value="administrative_correction">Administrative correction</option>
        </Select>
      </label>
      <Button type="submit" variant={account.suspendedAt ? "secondary" : "danger"} loading={pending}>{action}</Button>
    </form>
  </li>;
}

function AccountsPanel() {
  const [page, setPage] = useState(1);
  const accounts = useResource<Page<Account>>(`/admin/accounts?page=${page}`);
  return <section className="grid gap-3" aria-labelledby="accounts-heading">
    <h2 id="accounts-heading" className="text-xl font-semibold">Account directory</h2>
    <Resource resource={accounts}>{(data) => <>
      {data.items.length ? <ul className="grid gap-2">{data.items.map((account) =>
        <AccountRow key={account.id} account={account} refresh={accounts.retry} />)}</ul> : <p>No accounts on this page.</p>}
      <Pages data={data} setPage={setPage} />
    </>}</Resource>
  </section>;
}

function FeedbackRow({ item, refresh }: { item: Feedback; refresh: () => void }) {
  const [pending, setPending] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const state = new FormData(event.currentTarget).get("state");
    setPending(true);
    try {
      await candidateApi(`/admin/feedback/${item.id}`, "PATCH", { state });
      toast.success("Feedback updated.");
      refresh();
    } catch (error) { toast.error((error as Error).message); }
    finally { setPending(false); }
  }
  return <li className={box}>
    <p className="text-sm text-ink-muted">{feedbackLabels[item.state]} · {dateTime(item.createdAt)}</p>
    <p className="wrap-anywhere whitespace-pre-wrap">{item.content}</p>
    <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2">
      <label className={labelStyle}>Feedback status<Select name="state" defaultValue={item.state}>
        {Object.entries(feedbackLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
      </Select></label>
      <Button type="submit" variant="secondary" loading={pending}>Save status</Button>
    </form>
  </li>;
}

function FeedbackPanel() {
  const [page, setPage] = useState(1);
  const [state, setState] = useState("open");
  const feedback = useResource<Page<Feedback>>(`/admin/feedback?page=${page}${state ? `&state=${state}` : ""}`);
  return <section className="grid gap-3" aria-labelledby="feedback-heading">
    <h2 id="feedback-heading" className="text-xl font-semibold">Feedback queue</h2>
    <label className={`${labelStyle} max-w-xs`}>Filter feedback<Select value={state} onChange={(event) => {
      setState(event.target.value); setPage(1);
    }}><option value="">All states</option>
      {Object.entries(feedbackLabels).map(([key, label]) => <option key={key} value={key}>{label}</option>)}
    </Select></label>
    <Resource resource={feedback}>{(data) => <>
      {data.items.length ? <ul className="grid gap-2">{data.items.map((item) =>
        <FeedbackRow key={item.id} item={item} refresh={feedback.retry} />)}</ul> : <p>No feedback in this view.</p>}
      <Pages data={data} setPage={setPage} />
    </>}</Resource>
  </section>;
}

function ConfigurationPanel() {
  const [page, setPage] = useState(1);
  const [pending, setPending] = useState(false);
  const config = useResource<Configuration>("/admin/configuration");
  const audit = useResource<Page<Audit>>(`/admin/audit?page=${page}`);
  async function toggle({ key, enabled }: Configuration["flags"][number]) {
    setPending(true);
    try {
      await candidateApi(`/admin/flags/${key}`, "PATCH", { enabled: !enabled });
      toast.success("Feature flag updated.");
      config.retry(); audit.retry(); setPage(1);
    } catch (error) { toast.error((error as Error).message); }
    finally { setPending(false); }
  }
  return <section className="grid gap-3" aria-labelledby="configuration-heading">
    <h2 id="configuration-heading" className="text-xl font-semibold">Configuration and audit</h2>
    <Resource resource={config}>{(data) => <>
      <div className={box}>
        <h3 className="font-semibold">Feature flags</h3>
        {data.flags.map((flag) => <div key={flag.key} className="mt-2 flex flex-wrap items-center gap-3">
          <div><p>Candidate feedback intake · {flag.enabled ? "Enabled" : "Paused"}</p>
            {flag.updatedAt && <p className="text-sm text-ink-muted">Changed {dateTime(flag.updatedAt)}</p>}</div>
          <Button variant="secondary" loading={pending} onClick={() => void toggle(flag)}>{flag.enabled ? "Pause feedback" : "Enable feedback"}</Button>
        </div>)}
      </div>
      <div className={box}>
        <h3 className="font-semibold">Active prompt versions</h3>
        <p className="text-sm text-ink-muted">Prompt changes are reviewed and deployed through the versioned registry.</p>
        <ul className="mt-2 grid gap-2">{data.prompts.map((prompt) => <li key={prompt.task} className="wrap-anywhere">
          <strong className="capitalize">{prompt.task}</strong> · {prompt.version} · {prompt.model ?? "Provider disabled"}
        </li>)}</ul>
      </div>
    </>}</Resource>
    <div className={box}>
      <h3 className="mb-2 font-semibold">Audit history</h3>
      <Resource resource={audit}>{(data) => <>
        {data.items.length ? <ul className="mb-3 grid gap-2">{data.items.map((item) =>
          <li key={item.id} className="wrap-anywhere border-t border-border pt-2">
            <strong>{item.action.replaceAll("_", " ")}</strong> · {item.target}
            <p className="text-sm text-ink-muted">{dateTime(item.createdAt)} · Actor {item.actorId ?? "operator CLI"}</p>
            <p className="text-sm">{Object.entries(item.detail).map(([key, value]) => `${key}: ${value}`).join(" · ")}</p>
          </li>)}</ul> : <p>No audit events on this page.</p>}
        <Pages data={data} setPage={setPage} />
      </>}</Resource>
    </div>
  </section>;
}

export function AdminWorkspace() {
  return <div className="grid gap-8">
    <MetricsPanel />
    <AccountsPanel />
    <SubscriptionDirectory />
    <FeedbackPanel />
    <ConfigurationPanel />
  </div>;
}
