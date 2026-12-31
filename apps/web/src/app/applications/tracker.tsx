"use client";

import { AdzunaAttribution, ListingCheck, type ListingFreshness } from "../placement/live-job-source";
import { Badge } from "../../components/ui/badge";

import { transitionList } from "../../lib/workspace-transition";

import { expireSession } from "../../lib/session-feedback";

import Link from "next/link";
import { useEffect, useOptimistic, useRef, useState, useSyncExternalStore, useTransition, type ReactNode } from "react";
import { DndContext, DragOverlay, KeyboardSensor, PointerSensor, rectIntersection, useDraggable, useDroppable, useSensor, useSensors, type Announcements, type KeyboardCoordinateGetter } from "@dnd-kit/core";
import { GripVertical } from "lucide-react";
import { rememberResume } from "../../lib/resume-card-state";
import { toast } from "sonner";
import { isMobileWorkspace, MobileFilters, useSwipeAction, useTouchActivation } from "../../components/ui/mobile-controls";
import { CountUp } from "../../components/ui/count-up";
import { EmptyState } from "../../components/ui/empty-state";
import { inputClass, linkClass, readError } from "../../components/form-feedback";
import type { ResumeOption } from "../compare/comparison-form";

import { ApplicationDetailsDrawer, ApplicationFollowUp, outcomes, type ApplicationDetails, type ApplicationDetailsPatch } from "./application-details";

const stages = { to_apply: "To Apply", applied: "Applied", interview: "Interview", closed: "Closed" } as const;
type Stage = keyof typeof stages;
type Application = ApplicationDetails & {
  id: string; jobTitle: string; company: string | null; sample: boolean; stage: Stage; campusName: string | null; externalSource: string | null;
  liveListing: { availability: "open" | "closed"; freshness?: ListingFreshness; lastCheckedAt?: string | null; closingDate: string | null; applicationUrl: string | null; sourceUrl?: string | null } | null;
  resumeSelected: boolean; resume: ResumeOption | null;
};
const date = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeStyle: "short", timeZone: "UTC" });

const stageEntries = Object.entries(stages) as [Stage, string][];
const subscribeToHydration = () => () => {};

const announcements: Announcements = {
  onDragStart: ({ active }) => `Picked up ${active.data.current?.title}. Use Left or Right to choose a stage.`,
  onDragOver: ({ over }) => over ? `Over ${stages[over.id as Stage]}.` : "Outside the board.",
  onDragEnd: ({ over }) => over ? `Dropped in ${stages[over.id as Stage]}.` : "No stage selected.",
  onDragCancel: () => "Move canceled.",
};

function StageColumn({ stage, eligible, children }: { stage: Stage; eligible: boolean; children: ReactNode }) {
  const { setNodeRef, isOver } = useDroppable({ id: stage });
  return <section ref={setNodeRef} aria-label={stages[stage]} data-drop-target={eligible && isOver ? "active" : undefined}
    className={`min-w-0 rounded-xl border p-3 ${eligible && isOver ? "border-focus bg-tint ring-2 ring-focus" : eligible ? "border-dashed border-field-border bg-surface-muted" : "border-border bg-surface-muted"}`}>
    {eligible && isOver && <p className="mb-2 text-sm font-semibold text-link">Drop here</p>}
    {children}
  </section>;
}

function ApplicationCard({ id, title, stage, busy, onActions, children }: {
  id: string; title: string; stage: Stage; busy: boolean; onActions: () => void; children: ReactNode;
}) {
  const { setNodeRef, setActivatorNodeRef, attributes, listeners, isDragging } = useDraggable({
    id, disabled: busy, data: { stage, title },
  });
  const swipe = useSwipeAction(onActions);
  const hydrated = useSyncExternalStore(subscribeToHydration, () => true, () => false);
  return <li {...swipe} ref={setNodeRef} data-list-card="" data-card-dragging={isDragging || undefined} id={`application-${id}`}
    className={`relative min-w-0 scroll-mt-4 rounded-xl max-md:touch-pan-y border border-border-strong bg-surface p-3 target:border-link ${isDragging ? "opacity-60" : ""}`}>
    <div className="flex items-start justify-between gap-2">
      <h2 className="min-w-0 wrap-anywhere text-base font-semibold">{title}</h2>
      {hydrated ? <button type="button" ref={setActivatorNodeRef} {...attributes} {...listeners} disabled={busy}
        aria-label={`Move ${title}`} className="hidden shrink-0 touch-none cursor-grab rounded p-1 text-ink-muted xl:inline-flex">
        <GripVertical aria-hidden="true" className="size-4" />
      </button> : <span aria-hidden="true" className="hidden size-6 shrink-0 xl:block" />}
    </div>
    {children}
  </li>;
}

export function ApplicationTracker({ initial, resumes, reviewed, initialSource, showPractice = true }: { initial: Application[]; resumes: ResumeOption[]; reviewed: { id: string }[]; initialSource: "all" | "practice"; showPractice?: boolean }) {
  const [applications, setApplications] = useState(initial);
  const [visibleApplications, previewStage] = useOptimistic(applications, (items, update: { id: string; stage: Stage }) =>
    items.map((item) => item.id === update.id ? { ...item, stage: update.stage } : item));
  const [changing, startChange] = useTransition();
  const [source, setSource] = useState<"all" | "live" | "practice">(initialSource);
  const [filter, setFilter] = useState<Stage | "all">("all");
  const [pending, setPending] = useState("");
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [dragId, setDragId] = useState("");
  const [detailsId, setDetailsId] = useState("");
  const touchActivation = useTouchActivation();
  const [detailsOnMobile, setDetailsOnMobile] = useState(false);
  function openDetails(id: string) {
    setDetailsOnMobile(isMobileWorkspace());
    setDetailsId(id);
  }

  const keyboardStage = useRef<Stage>(undefined);
  const activeDrag = useRef("");
  const moveByStage: KeyboardCoordinateGetter = (event, { context, currentCoordinates }) => {
    const step = event.code === "ArrowRight" ? 1 : event.code === "ArrowLeft" ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const { active, collisionRect, droppableRects } = context;
    const from = stageEntries.findIndex(([stage]) => stage === (keyboardStage.current ?? active?.data.current?.stage));
    const target = stageEntries[from + step];
    const rect = target && droppableRects.get(target[0]);
    if (from < 0 || !target) return;
    keyboardStage.current = target[0];
    if (!rect || !collisionRect) return { x: currentCoordinates.x + step, y: currentCoordinates.y };
    return {
      x: currentCoordinates.x + rect.left + (rect.width - collisionRect.width) / 2 - collisionRect.left,
      y: currentCoordinates.y + rect.top + (rect.height - collisionRect.height) / 2 - collisionRect.top,
    };
  };

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(KeyboardSensor, { coordinateGetter: moveByStage, scrollBehavior: "auto" }),
  );
  const focusMove = useRef("");

  useEffect(() => {
    if (changing || !focusMove.current) return;
    const target = document.getElementById(`stage-${focusMove.current}`) ?? document.getElementById("application-filter");
    target?.focus();
    focusMove.current = "";
  }, [changing, visibleApplications]);

  function change(id: string, patch?: ApplicationDetailsPatch & { stage?: Stage; resumeId?: string | null }) {
    if (pending || changing) return;
    if (!patch && !window.confirm("Delete this application from your tracker?")) return;
    if (patch?.stage) focusMove.current = id;
    setPending(id);
    setError("");
    setNotice("");
    startChange(async () => {
      if (patch?.stage) previewStage({ id, stage: patch.stage });
      try {
        const response = await fetch(`/api/applications/${id}`, patch ? {
          method: "PATCH", keepalive: true, headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch),
        } : { method: "DELETE" });
        if (response.status === 401) expireSession();
        else if (!response.ok) {
          const { message } = await readError(response);
          setError(message);
          toast.error(message);
        } else if (patch) {
          const updated: Application = await response.json();
          if (patch.resumeId) rememberResume(patch.resumeId);
          setApplications((current) => current.map((item) => item.id === id ? updated : item));
          setNotice("Application updated.");
          const message = patch.stage ? "Application stage saved."
            : patch.resumeId !== undefined ? "Resume selection saved."
              : patch.interview !== undefined ? (patch.interview ? "Interview saved." : "Interview canceled.")
                : "Outcome saved.";
          toast.success(message);
        } else {
          setApplications((current) => current.filter((item) => item.id !== id));
          toast.success("Application deleted.");
        }
      } catch {
        toast.error("The application could not be changed. Try again.");
      } finally {
        setPending("");
      }
    });
  }

  const shown = visibleApplications.filter(({ stage, sample }) => (filter === "all" || stage === filter) &&
    (source === "all" || (source === "practice" ? sample : !sample)));
  const dragged = shown.find(({ id }) => id === dragId);
  const details = visibleApplications.find(({ id }) => id === detailsId);

  function filters(prefix: string) {
    return <>
        <div>
          <label className="block font-medium" htmlFor={`${prefix}-filter`}>Filter by stage</label>
          <select className={inputClass} id={`${prefix}-filter`} value={filter} onChange={(event) => { const value = event.target.value as typeof filter; transitionList(() => setFilter(value)); }}>
            <option value="all">All stages</option>
            {Object.entries(stages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </div>
        <div>
          <label className="block font-medium" htmlFor={`${prefix}-source`}>Filter by source</label>
          <select id={`${prefix}-source`} className={inputClass} value={source}
            onChange={(event) => { const value = event.target.value as typeof source; transitionList(() => setSource(value)); }}>
            <option value="all">All sources</option>
            <option value="live">Live applications</option>
            {showPractice && <option value="practice">Practice applications</option>}
          </select>
        </div>
    </>;
  }

  return (
    <>
      <section aria-label="Confirmed outcomes" className="mb-4 flex flex-wrap gap-x-4 gap-y-2 rounded-xl border border-border bg-surface p-3 text-sm">
        <strong>Confirmed outcomes</strong>
        {Object.entries(outcomes).map(([outcome, label]) => (
          <span key={outcome}>{label} {applications.filter((item) => !item.sample && item.outcome === outcome).length}</span>
        ))}
      </section>
      <div className="flex flex-wrap items-end justify-between gap-4">
        {filters("application")}
        <MobileFilters title="Application filters">{filters("sheet-application")}</MobileFilters>
        <Link className={linkClass} href="/jobs">Browse Jobs</Link>
      </div>
      {notice && <p role="status" className="mt-3 text-link">{notice}</p>}
      {error && <p role="alert" className="mt-3 text-danger">{error}</p>}
      {shown.length === 0 && <EmptyState
        message={applications.length === 0 ? "Track a job to see it here." : source === "all" ? "No applications at this stage." : "No applications match these filters."}
        action={applications.length === 0 ? { label: "Browse jobs", href: "/jobs" } : {
          label: "Clear filters", onClick: () => transitionList(() => { setFilter("all"); setSource("all"); }),
        }} />}
      {shown.length > 0 && <p id="move-application-help" className="mt-3 text-sm text-ink-muted">Move a job with its Stage menu.<span className="hidden xl:inline"> On the full board, press Space on the move button, use Left or Right, then press Space to drop or Escape to cancel.</span></p>}
      {shown.length > 0 && <div className="application-board"><DndContext sensors={sensors} collisionDetection={(event) =>
        !event.pointerCoordinates && keyboardStage.current ? [{ id: keyboardStage.current }] : rectIntersection(event)
      } accessibility={{
        announcements,
        screenReaderInstructions: { draggable: "Press Space to pick up, Left or Right to choose a stage, Space to drop, or Escape to cancel." },
      }} onDragStart={({ active, activatorEvent }) => {
        const id = String(active.id);
        activeDrag.current = id;
        if (!(activatorEvent instanceof KeyboardEvent)) {
          setDragId(id);
          return;
        }
        // The keyboard sensor attaches its movement listener on the next task.
        queueMicrotask(() => window.setTimeout(() => {
          if (activeDrag.current === id) setDragId(id);
        }));
      }}
      onDragCancel={() => { keyboardStage.current = undefined; activeDrag.current = ""; setDragId(""); }} onDragEnd={({ active, over }) => {
        activeDrag.current = "";
        setDragId("");
        const targetStage = keyboardStage.current ?? over?.id;
        keyboardStage.current = undefined;
        const item = shown.find(({ id }) => id === active.id);
        if (item && stageEntries.some(([stage]) => stage === targetStage) && targetStage !== item.stage) {
          change(item.id, { stage: targetStage as Stage });
        }
      }}>
        <div className="mt-5 grid items-start gap-3 xl:grid-cols-4">
          {stageEntries.filter(([stage]) => filter === "all" || filter === stage).map(([stage, label]) => {
            const items = shown.filter((item) => item.stage === stage);
            return <StageColumn key={stage} stage={stage} eligible={Boolean(dragged && dragged.stage !== stage)}>
              <h2 className="mb-2 flex justify-between gap-2 font-semibold">{label} <span className="tabular-nums text-ink-muted"><CountUp value={items.length} /></span></h2>
              {items.length === 0 ? <p className="py-4 text-sm text-ink-muted">No applications in this stage.</p> :
                <ul className="space-y-3">
                  {items.map((item) => <ApplicationCard key={item.id} id={item.id} title={item.jobTitle} stage={item.stage} onActions={() => openDetails(item.id)} busy={Boolean(pending) || changing || filter !== "all"}>
                    <p className="text-sm text-ink-muted">
                      {[item.company, item.sample ? "Practice job" : item.campusName ? `Campus · ${item.campusName}` : item.externalSource ?? "Private job description"].filter(Boolean).join(" · ")}
                    </p>
                    <AdzunaAttribution provider={item.externalSource} />
                    {(item.campusName || item.externalSource) && <p className="mt-2 text-sm">
                      {item.liveListing?.availability === "closed" ? <Badge>No longer listed</Badge> :
                        item.liveListing ? "Listing open" : "Current listing unavailable"}
                      {item.liveListing?.closingDate && ` · Closes ${item.liveListing.closingDate.slice(0, 10)} UTC`}
                    </p>}
                    {item.liveListing && <ListingCheck {...item.liveListing} />}
                    {item.liveListing?.availability === "open" && !item.liveListing.applicationUrl && <p className="text-sm text-ink-muted">
                      {item.liveListing.freshness === "delayed" || item.liveListing.freshness === "unverified"
                        ? "Application link paused until the listing is checked."
                        : item.campusName ? "No application link from your placement coordinator." : "No application link from the source."}
                    </p>}
                    {item.liveListing?.applicationUrl && <a className={linkClass} href={item.liveListing.applicationUrl}
                      target="_blank" rel="noopener noreferrer">Apply on source</a>}
                    <fieldset disabled={Boolean(pending) || changing} aria-busy={pending === item.id} className="mt-3 grid gap-3 sm:grid-cols-2 xl:grid-cols-1">
                      <div>
                        <label className="block font-medium" htmlFor={`stage-${item.id}`}>Stage</label>
                        <select className={inputClass} id={`stage-${item.id}`} aria-describedby="move-application-help" value={item.stage}
                          onChange={(event) => void change(item.id, { stage: event.target.value as Stage })}>
                          {Object.entries(stages).map(([value, label]) => <option key={value} value={value}>{label}</option>)}
                        </select>
                      </div>
                      <div>
                        <label className="block font-medium" htmlFor={`resume-${item.id}`}>Resume version</label>
                        <select className={inputClass} id={`resume-${item.id}`} value={item.resume?.id ?? (item.resumeSelected ? "unavailable" : "")}
                          onChange={(event) => void change(item.id, { resumeId: event.target.value || null })}>
                          {item.resumeSelected && !item.resume && <option value="unavailable" disabled>Resume unavailable</option>}
                          <option value="">No resume selected</option>
                          {resumes.filter(({ id }) => !(item.campusName || item.externalSource) || id === item.resume?.id || reviewed.some((resume) => resume.id === id))
                            .map(({ id, fileName, createdAt, sourceResumeId }) => <option key={id} value={id}>
                            {fileName}{sourceResumeId ? " · Draft profile revision" : ""} · {date.format(new Date(createdAt))} UTC
                          </option>)}
                        </select>
                      </div>
                    </fieldset>
                    {item.liveListing?.sourceUrl && <a className={`${linkClass} mr-3`} href={item.liveListing.sourceUrl}
                      target="_blank" rel="noopener noreferrer nofollow">Open original posting</a>}
                    {(item.campusName || item.externalSource) && item.stage === "to_apply" && <button type="button" className={`${linkClass} mr-4`}
                      disabled={Boolean(pending) || changing} onClick={() => void change(item.id, { stage: "applied" })}>Mark as Applied</button>}
                    <button type="button" {...touchActivation(() => openDetails(item.id))} className={`${linkClass} mt-2`}
                      aria-label={`View details for ${item.jobTitle}`}>View details</button>
                    <ApplicationFollowUp item={item} busy={Boolean(pending) || changing}
                      onUpdate={(patch) => change(item.id, patch)} />
                    <button type="button" disabled={Boolean(pending) || changing} className="mt-4 font-semibold text-danger hover:underline"
                      onClick={() => void change(item.id)}>Delete application</button>
                  </ApplicationCard>)}
                </ul>}
            </StageColumn>;
          })}
        </div>
        <DragOverlay dropAnimation={null} style={{ pointerEvents: "none" }}>
          {dragged && <div aria-hidden="true" data-application-overlay
            className="wrap-anywhere rounded-ui-panel border-2 border-link bg-surface p-3 text-ink shadow-ui-overlay">
            <p className="font-semibold">{dragged.jobTitle}</p>
            {dragged.company && <p className="text-sm text-ink-muted">{dragged.company}</p>}
          </div>}
        </DragOverlay>
      </DndContext></div>}
      {details && <ApplicationDetailsDrawer item={details} title={details.jobTitle} company={details.company}
        stage={stages[details.stage]} resume={details.resume?.fileName ?? (details.resumeSelected ? "Resume unavailable" : "No resume selected")}
        mobile={detailsOnMobile} close={() => setDetailsId("")}>
        {detailsOnMobile && <label className="mt-4 block font-semibold">Move application to stage
          <select className={inputClass} value={details.stage} disabled={Boolean(pending) || changing}
            onChange={(event) => change(details.id, { stage: event.target.value as Stage })}>
            {stageEntries.map(([value, label]) => <option key={value} value={value}>{label}</option>)}
          </select>
        </label>}
      </ApplicationDetailsDrawer>}
    </>
  );
}
