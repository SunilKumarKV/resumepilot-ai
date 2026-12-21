"use client";

import { PageSectionTabs } from "../../components/page-section-tabs";
import { useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { candidateApi } from "../../lib/candidate-api";
import { linkClass } from "../../components/form-feedback";
import { Button } from "../../components/ui/button";
import { EmptyState } from "../../components/ui/empty-state";

export type InboxData = {
  unread: number;
  emailEnabled: boolean;
  verified: boolean;
  items: { id: string; readAt: string | null; createdAt: string; title: string; detail: string; href: string }[];
};

export function Inbox({ initial }: { initial: InboxData }) {
  const [data, setData] = useState(initial);
  const [recentlyRead, setRecentlyRead] = useState<ReadonlySet<string>>(() => new Set());
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function mark(path: string) {
    setPending(true);
    setError("");
    try {
      await candidateApi(`/notifications/${path}`, "POST");
      const updated = await candidateApi<InboxData>("/notifications");
      const unread = new Set(data.items.filter(({ readAt }) => !readAt).map(({ id }) => id));
      setRecentlyRead(new Set(updated.items.filter(({ id, readAt }) => readAt && unread.has(id)).map(({ id }) => id)));
      setData(updated);
      window.dispatchEvent(new Event("notifications-updated"));
      toast.success(path === "read-all" ? "Notifications marked as read." : "Notification marked as read.");
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Notifications could not be updated.");
    } finally {
      setPending(false);
    }
  }

  return <div aria-busy={pending}>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p aria-live="polite">{data.unread} unread</p>
      <Button variant="secondary" disabled={pending || !data.unread} onClick={() => void mark("read-all")}>Mark all read</Button>
    </div>
    {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
    {!data.items.length ? <EmptyState message="There are no notifications yet." action={{ href: "/placement#saved-search-title", label: "Manage job alerts" }} /> :
      <div className="mt-4 space-y-4">
        <PageSectionTabs label="Notification groups" items={[
          { id: "unread-notifications", label: "Unread notifications" }, { id: "read-notifications", label: "Read notifications" },
        ]} />
        {(["unread", "read"] as const).map((group) => {
          const items = data.items.filter(({ readAt }) => Boolean(readAt) === (group === "read"));
          return <section key={group} id={`${group}-notifications`} tabIndex={-1} className="space-y-2">
            <h2 className="text-lg font-semibold">{group === "unread" ? "Unread notifications" : "Read notifications"}</h2>
            {!items.length ? <p className="text-sm text-ink-muted">No {group} notifications.</p> : <ul className="space-y-3">
              {items.map((item) => <li key={item.id} data-recently-read={recentlyRead.has(item.id) || undefined}
                className={`rounded-ui-panel border p-4 ${item.readAt ? "border-border bg-surface" : "border-link bg-surface-muted"}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="font-semibold"><Link href={item.href} className={linkClass}>{item.title}</Link></h2>
                  {!item.readAt && <span className="text-sm font-semibold">Unread</span>}
                </div>
                {item.detail && <p className="wrap-anywhere">{item.detail}</p>}
                <time dateTime={item.createdAt} className="block text-sm text-ink-muted">{item.createdAt.slice(0, 10)} UTC</time>
                {!item.readAt && <Button variant="ghost" size="sm" disabled={pending} onClick={() => void mark(`${item.id}/read`)}>Mark read</Button>}
              </li>)}
            </ul>}
          </section>;
        })}
      </div>}
  </div>;
}
