"use client";

import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Button } from "../../components/ui/button";
import { Field } from "../../components/ui/field";
import { Input } from "../../components/ui/input";
import { Textarea } from "../../components/ui/textarea";
import { candidateApi } from "../../lib/candidate-api";

type Thread = { id: string; title: string; role: string; turns: number };
type Conversation = Thread & { messages: { position: number; speaker: string; content: string }[] };
type Directory = { provider: "fake" | "gemini" | "disabled"; threads: Thread[] };
const base = "/career/threads";

export function ThreadsPanel() {
  const [directory, setDirectory] = useState<Directory>();
  const [selected, setSelected] = useState<Conversation>();
  const [title, setTitle] = useState("");
  const [role, setRole] = useState("");
  const [question, setQuestion] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(action: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "The thread could not be updated.");
    } finally {
      setBusy(false);
    }
  }

  async function refresh() {
    setDirectory(await candidateApi<Directory>(base));
  }

  function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void run(async () => {
      const thread = await candidateApi<Thread>(base, "POST", { title, role });
      setSelected({ ...thread, messages: [] });
      setTitle("");
      setRole("");
      await refresh();
      toast.success("Career thread created.");
    });
  }

  function append(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!selected || !directory || directory.provider === "disabled") return;
    void run(async () => {
      setSelected(await candidateApi<Conversation>(`${base}/${selected.id}/messages`, "POST", {
        question, provider: directory.provider, turns: selected.turns, consent: true,
      }));
      setQuestion("");
    });
  }

  return <section aria-labelledby="career-threads-heading" className="mt-6 space-y-4 rounded-xl border border-border bg-surface p-4">
    <h2 id="career-threads-heading" className="text-lg font-semibold">Career conversations</h2>
    {error && <p role="alert" className="text-danger">{error}</p>}
    <div role="status" className="sr-only">{busy ? "Updating career conversations." : ""}</div>
    {!directory ? <Button variant="secondary" loading={busy} onClick={() => void run(refresh)}>Open career conversations</Button> : <>
      <form onSubmit={create} className="space-y-3">
        <Field label="Thread title"><Input required maxLength={120} value={title} onChange={(event) => setTitle(event.target.value)} /></Field>
        <Field label="Target role"><Input required maxLength={120} value={role} onChange={(event) => setRole(event.target.value)} /></Field>
        <Button type="submit" disabled={busy}>Create thread</Button>
      </form>
      {directory.threads.length ? <ul className="flex flex-wrap gap-2">
        {directory.threads.map((thread) => <li key={thread.id} className="min-w-0 max-w-full">
          <Button variant="secondary" disabled={busy} className="max-w-full whitespace-normal break-words"
            aria-pressed={selected?.id === thread.id} onClick={() => void run(async () => {
              setSelected(await candidateApi<Conversation>(`${base}/${thread.id}`));
              setQuestion("");
            })}>{thread.title}</Button>
        </li>)}
      </ul> : <p>No saved threads. Create one to save your guidance.</p>}
      {selected && <div className="space-y-3">
        <h3 className="break-words font-semibold">{selected.title}</h3>
        <Button variant="danger" disabled={busy} onClick={() => {
          if (!window.confirm("Delete this thread and its messages?")) return;
          void run(async () => {
            await candidateApi(`${base}/${selected.id}`, "DELETE");
            setSelected(undefined);
            setQuestion("");
            await refresh();
            toast.success("Career thread deleted.");
          });
        }}>Delete thread</Button>
        {selected.messages.length ? <ol aria-label="Messages" className="space-y-2">
          {selected.messages.map((message) => <li key={message.position} className="whitespace-pre-wrap break-words rounded-lg border border-border p-3">
            <strong>{message.speaker === "assistant" ? "Assistant" : "You"}</strong>{"\n"}{message.content}
          </li>)}
        </ol> : <p>Ask a question to start this conversation.</p>}
        {selected.turns >= 10 ? <p>This thread has reached its limit. Create a new thread to continue.</p>
          : directory.provider !== "disabled" ? <form onSubmit={append} className="space-y-3">
            <p className="text-sm text-ink-muted">{directory.provider === "gemini"
              ? "New replies are AI-written from your selected career context. Use them as guidance."
              : "Test mode"}</p>
            <Field label="Career question" hint={`Ask assistant sends this question and the target role “${selected.role}” to the configured provider. For follow-ups, it includes up to 160 characters from your previous question.`}>
              <Textarea required maxLength={600} value={question} onChange={(event) => setQuestion(event.target.value)} />
            </Field>
            <Button type="submit" disabled={busy}>Ask assistant</Button>
          </form> : <p>Guidance is currently unavailable. You can still read saved conversations.</p>}
      </div>}
    </>}
  </section>;
}
