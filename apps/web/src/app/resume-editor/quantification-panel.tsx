"use client";

import { useState } from "react";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Input } from "../../components/ui/input";
import { Select } from "../../components/ui/select";
import { metricPrompts, quantifiedBullet, type Metric } from "./quantification";

export function QuantificationPanel({ full, onInsert }: { full: boolean; onInsert: (bullet: string) => void }) {
  const [metric, setMetric] = useState<Metric>("users");
  const [action, setAction] = useState("");
  const [figure, setFigure] = useState("");
  const [notice, setNotice] = useState("");
  const bullet = quantifiedBullet(action, figure, metric);

  return <details className="space-y-2 rounded border border-border p-2">
    <summary className="cursor-pointer font-semibold">Add a measured achievement</summary>
    <p className="text-sm">Use a figure you can verify. Leave the achievement qualitative if you don’t have a measurement.</p>
    <Field label="What did you do?"><Input maxLength={265} value={action} onChange={(event) => setAction(event.target.value)} /></Field>
    <Field label="What did you measure?"><Select value={metric} onChange={(event) => setMetric(event.target.value as Metric)}>
      {Object.entries(metricPrompts).map(([value, { label }]) => <option key={value} value={value}>{label}</option>)}
    </Select></Field>
    <Field label={metricPrompts[metric].question} hint="Enter a number, using a decimal point if needed."
      error={figure && !/^\d{1,12}(?:\.\d{1,6})?$/u.test(figure.trim()) ? "Enter digits with an optional decimal point." : undefined}>
      <Input inputMode="decimal" maxLength={19} value={figure} onChange={(event) => setFigure(event.target.value)} />
    </Field>
    {bullet && <p className="wrap-anywhere"><strong>Preview:</strong> {bullet}</p>}
    {full && <p>This entry already has 12 bullets.</p>}
    <Button type="button" disabled={!bullet || full} onClick={() => {
      if (!bullet || full) return;
      onInsert(bullet);
      setAction("");
      setFigure("");
      setNotice("Achievement added to the draft.");
    }}>Insert achievement bullet</Button>
    <p aria-live="polite">{notice}</p>
  </details>;
}
