"use client";

import { EvidenceChip } from "../../components/ui/evidence-chip";
import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Tabs } from "../../components/ui/tabs";
import { WritingQualityPanel } from "./writing-quality/panel";
import { candidateApi } from "../../lib/candidate-api";

export type Quality = {
  version: string; coverage: number; points: number; score: number | null;
  checks: { id: string; label: string; weight: number; points: number; assessable: boolean; passed: number; total: number; strength: string; improvement: string }[];
};

export type EditorialSuggestion = {
  id: string; kind: string; original: string; suggestion: string; reason: string;
  target?: { section: "projects" | "internships" | "workExperience"; id: string; bulletIndex?: number };
};
type EditorialReview = { suggestions: EditorialSuggestion[]; editVersion: number };

export function ResumeQualityPanel({ quality, resumeId, provider, editVersion, editing, readOnly, onReview, extractedText }: {
  quality: Quality; resumeId: string; provider: "fake" | "gemini" | "disabled"; editVersion: number; editing: boolean; readOnly?: boolean;
  extractedText: string;
  onReview: (suggestion: EditorialSuggestion) => void;
}) {
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [review, setReview] = useState<EditorialReview>();
  const current = review?.editVersion === editVersion ? review : undefined;
  const checks = [...quality.checks].sort((a, b) => (b.weight - b.points) - (a.weight - a.points));
  const strengths = checks.filter(({ assessable, points, weight }) => assessable && points === weight);
  const improvements = checks.filter(({ assessable, points, weight }) => !assessable || points < weight);

  async function request() {
    setPending(true);
    setError("");
    try {
      setReview(await candidateApi<EditorialReview>(`/resumes/${resumeId}/analysis/editorial`, "POST", { provider, consent: true }));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Editorial feedback could not be loaded.");
    } finally {
      setPending(false);
    }
  }

  const scored = <div className="space-y-4">
    <div>
      <p className="text-sm text-ink-muted">Content rubric {quality.version} · Separate from ATS Readiness and Job Match</p>
      <p className="mt-2 text-lg font-semibold">{quality.score === null ? "Insufficient data" : `${quality.score}/100`}</p>
      <p className="text-sm">Assessment coverage {quality.coverage}/100 · {quality.points.toFixed(1)} points earned</p>
      {quality.score === null && <p className="text-sm">At least 60 assessable points are needed. Review the profile and add project, internship or work evidence to assess more checks.</p>}
    </div>
    <dl className="grid gap-2 sm:grid-cols-3">
      {quality.checks.map((check) => <div key={check.id} className="rounded-lg border border-border p-2">
        <dt className="font-medium">{check.label}</dt>
        <dd className="text-sm">{check.assessable ? `${check.points.toFixed(1)}/${check.weight} points · ${check.passed} of ${check.total} detected` : `Unable to assess · ${check.weight} points excluded`}</dd>
      </div>)}
    </dl>
    <div className="grid gap-4 sm:grid-cols-2">
      <div><h4 className="font-semibold">Strengths</h4>
        {strengths.length ? <ul className="list-disc pl-5 text-sm">{strengths.map(({ id, strength }) => <li key={id}>{strength}</li>)}</ul> :
          <p className="text-sm text-ink-muted">No complete signals yet.</p>}
      </div>
      <div><h4 className="font-semibold">Prioritized improvements</h4>
        {improvements.length ? <ol className="list-decimal pl-5 text-sm">{improvements.map(({ id, improvement }) => <li key={id}>{improvement}</li>)}</ol> :
          <p className="text-sm text-ink-muted">All assessed content signals are present.</p>}
      </div>
    </div>
    <div className="space-y-2">
      <h4 className="font-semibold">Optional editorial feedback</h4>
      {provider === "disabled" ? <p className="text-sm text-ink-muted">AI feedback is disabled. The content rubric is still available.</p> :
        <>
          <p className="text-sm text-ink-muted" id="editorial-disclosure">{provider === "gemini"
            ? "Requesting feedback sends only selected excerpts to Google Gemini after filtering common contact details."
            : "The local demo provider ranks supplied suggestions without an external request."}</p>
          <Button variant="secondary" aria-describedby="editorial-disclosure" loading={pending} disabled={editing} onClick={() => void request()}>
            Get editorial feedback
          </Button>
        </>}
      {error && <p role="alert" className="text-sm text-danger">{error}</p>}
      {current && !current.suggestions.length && <p role="status" className="text-sm">No supported suggestions found. Add or review your profile details first.</p>}
      {review && !current && <p role="status" className="text-sm">The profile changed. Request new feedback to review current wording.</p>}
      {!!current?.suggestions.length && <ul className="space-y-3">
        {current.suggestions.map((suggestion) => <li key={suggestion.id} className="space-y-1 rounded-lg border border-border p-3 text-sm wrap-anywhere">
          <p className="font-semibold">{suggestion.kind}</p>
          <p>Original excerpt · <q>{suggestion.original}</q></p>
          <EvidenceChip subject={suggestion.kind} excerpts={[{ source: "Resume profile · Editorial feedback", excerpt: suggestion.original }]} />
          <p>Suggestion · {suggestion.suggestion}</p>
          <p className="text-ink-muted">{suggestion.reason}</p>
          {suggestion.target && !readOnly && <Button size="sm" variant="ghost" disabled={editing} onClick={() => onReview(suggestion)}>Review in profile editor</Button>}
        </li>)}
      </ul>}
    </div>
  </div>;
  return <section aria-labelledby="resume-quality-title" className="mt-6 space-y-4 rounded-xl border border-border p-4">
    <h3 id="resume-quality-title" className="text-xl font-semibold">Resume Quality</h3>
    <Tabs label="Resume quality views" items={[
      { value: "rubric", label: "Content score", content: scored },
      { value: "writing", label: "Writing advisory", content: <WritingQualityPanel text={extractedText} /> },
    ]} />
  </section>;
}
