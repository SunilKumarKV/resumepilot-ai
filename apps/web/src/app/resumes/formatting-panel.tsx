import { analyzeFormatting } from "./formatting-analysis";

export function FormattingPanel({ text }: { text: string }) {
  return <section aria-labelledby="resume-formatting-title" className="mt-5 space-y-2 rounded-xl border border-border p-4">
    <h3 id="resume-formatting-title" className="font-semibold">Formatting advisory</h3>
    <p className="text-sm text-ink-muted">
      Based on extracted text. Page geometry, fonts, table structure and intended reading order cannot be verified here.
      Flattened tables and columns can leave no text signals. These findings leave your scores unchanged.
    </p>
    <dl className="grid gap-3 text-sm sm:grid-cols-2">
      {analyzeFormatting(text).map(({ label, lines, hint }) => <div key={label} className="min-w-0 rounded-lg border border-border p-3">
        <dt className="font-semibold">{label}</dt>
        <dd className="wrap-anywhere">
          {lines.length ? `${lines.length} possible signal${lines.length === 1 ? "" : "s"} · line${lines.length === 1 ? "" : "s"} ${lines.slice(0, 6).join(", ")}${lines.length > 6 ? ", …" : ""}` : "No signal in extracted text."}
        </dd>
        <dd className="mt-1 text-ink-muted">{hint}</dd>
      </div>)}
    </dl>
  </section>;
}
