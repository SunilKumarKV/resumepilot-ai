const labels = {
  required: "Required skills",
  experience: "Experience",
  preferred: "Preferred skills",
};

export type GapGroup = {
  category: keyof typeof labels;
  items: Array<{ requirement: string; reason: string; nextStep: string }>;
};

export function GapList({ groups }: { groups: GapGroup[] }) {
  if (!groups.length) return <p className="text-sm text-ink-muted">The reviewed resume covers every scored requirement.</p>;

  return (
    <div className="space-y-3">
      {groups.map(({ category, items }) => (
        <section key={category} aria-label={labels[category]}>
          <h4 className="text-sm font-semibold text-ink-strong">{labels[category]}</h4>
          <ul className="mt-1 space-y-2">
            {items.map(({ requirement, reason, nextStep }) => (
              <li className="border-l-2 border-border-strong pl-3 text-sm wrap-anywhere" key={requirement}>
                <p className="font-medium">{requirement}</p>
                <p className="text-ink-muted">{reason}</p>
                <p className="mt-1">{nextStep}</p>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  );
}
