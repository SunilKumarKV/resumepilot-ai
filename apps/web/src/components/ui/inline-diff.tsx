export function InlineDiff({ original, suggested }: { original: string; suggested: string }) {
  const before = original.split(/(\s+)/u);
  const after = suggested.split(/(\s+)/u);
  let start = 0;
  while (start < Math.min(before.length, after.length) && before[start] === after[start]) start++;
  let tail = 0;
  while (tail < Math.min(before.length, after.length) - start && before.at(-1 - tail) === after.at(-1 - tail)) tail++;

  function split(words: string[]) {
    return [words.slice(0, start).join(""), words.slice(start, words.length - tail).join(""), words.slice(words.length - tail).join("")];
  }
  const [oldStart, removed, oldEnd] = split(before);
  const [newStart, added, newEnd] = split(after);
  return <div className="mt-2 grid gap-2 text-sm md:grid-cols-2">
    <div className="min-w-0 rounded-lg border border-border bg-surface-muted p-3">
      <p className="font-semibold">Original and supporting fact</p>
      <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{oldStart}{removed && <del className="rounded bg-danger-surface text-danger">{removed}</del>}{oldEnd}</p>
    </div>
    <div className="min-w-0 rounded-lg border border-border bg-surface-muted p-3">
      <p className="font-semibold">Suggested wording</p>
      <p className="mt-1 whitespace-pre-wrap wrap-anywhere">{newStart}{added && <ins className="rounded bg-tint text-ink-strong">{added}</ins>}{newEnd}</p>
    </div>
  </div>;
}
