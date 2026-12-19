"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Textarea } from "../../components/ui/textarea";
import { candidateApi } from "../../lib/candidate-api";

export function FeedbackForm() {
  const [content, setContent] = useState("");
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (content.trim().length < 5) {
      setError("Enter at least five characters.");
      return;
    }
    setPending(true);
    setError("");
    try {
      await candidateApi("/feedback", "POST", { content });
      setContent("");
      toast.success("Feedback sent.");
    } catch (error) {
      setError((error as Error).message);
    } finally { setPending(false); }
  }

  return <section className="mt-6 rounded-xl border border-border p-4" aria-labelledby="send-feedback-heading">
    <h2 id="send-feedback-heading" className="mb-2 text-lg font-semibold">Send feedback</h2>
    <form onSubmit={submit} className="grid justify-items-start gap-2">
      <label htmlFor="product-feedback" className="font-medium">What could we improve?</label>
      <p id="product-feedback-hint" className="text-sm text-ink-muted">Platform administrators can read your feedback. Leave out personal information and resume details.</p>
      <Textarea id="product-feedback" name="feedback" rows={4} required minLength={5} maxLength={2000}
        value={content} onChange={(event) => { setContent(event.target.value); setError(""); }}
        aria-invalid={Boolean(error)} aria-describedby={error ? "product-feedback-hint product-feedback-error" : "product-feedback-hint"} />
      {error && <p id="product-feedback-error" role="alert" className="text-sm text-danger">{error}</p>}
      <Button type="submit" loading={pending}>Send feedback</Button>
    </form>
  </section>;
}
