export function PageSectionTabs({ label, items }: { label: string; items: { id: string; label: string }[] }) {
  return <nav aria-label={label} className="mb-4 flex flex-wrap gap-2 rounded-ui-control border border-border bg-surface-muted p-2">
    {items.map((item) => <a key={item.id} href={`#${item.id}`}
      className="inline-flex min-h-10 items-center rounded-ui-control border border-field-border bg-surface px-3 text-sm font-semibold text-link hover:bg-surface-hover">
      {item.label}
    </a>)}
  </nav>;
}
