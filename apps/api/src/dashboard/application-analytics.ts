type ApplicationHistory = {
  createdAt: Date; stage: string; outcome: string | null;
  events: { kind: string; details: unknown }[];
};

const minimum = 5;

export function analyticsWindow(now: Date) {
  const date = (offset: number) => new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() + offset, 1));
  return {
    start: date(-5),
    months: Array.from({ length: 6 }, (_, index) => date(index - 5).toISOString().slice(0, 7)),
  };
}

function observedStates(values: Set<unknown>, details: unknown) {
  if (!details || typeof details !== "object") return;
  if ("from" in details) values.add(details.from);
  if ("to" in details) values.add(details.to);
}

export function summarizeApplications(history: ApplicationHistory[], months: string[]) {
  const trend = new Map(months.map((month) => [month, { month, tracked: 0, applied: 0, interviewed: 0, offers: 0 }]));
  const totals = { tracked: 0, applied: 0, interviewed: 0, offers: 0 };
  let appliedAndInterviewed = 0;
  let interviewedAndOffered = 0;
  for (const application of history) {
    const cohort = trend.get(application.createdAt.toISOString().slice(0, 7));
    if (!cohort) continue;
    const stages = new Set<unknown>([application.stage]);
    const outcomes = new Set<unknown>([application.outcome]);
    for (const event of application.events) {
      if (event.kind === "stage") observedStates(stages, event.details);
      if (event.kind === "outcome") observedStates(outcomes, event.details);
    }
    const applied = stages.has("applied");
    const interviewed = stages.has("interview");
    const offer = outcomes.has("offer_received");
    for (const counts of [totals, cohort]) {
      counts.tracked++;
      counts.applied += Number(applied);
      counts.interviewed += Number(interviewed);
      counts.offers += Number(offer);
    }
    appliedAndInterviewed += Number(applied && interviewed);
    interviewedAndOffered += Number(interviewed && offer);
  }

  const conversion = (count: number, denominator: number) => ({
    count, denominator, percent: denominator >= minimum ? Math.round(count * 100 / denominator) : null,
  });
  return {
    minimum,
    totals,
    conversions: {
      trackedToApplied: conversion(totals.applied, totals.tracked),
      appliedToInterview: conversion(appliedAndInterviewed, totals.applied),
      interviewToOffer: conversion(interviewedAndOffered, totals.interviewed),
    },
    trend: [...trend.values()],
  };
}
