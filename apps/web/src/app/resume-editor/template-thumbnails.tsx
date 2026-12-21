export function TemplateThumbnails<T extends "classic" | "modern">({ templates, selected, onSelect }: {
  templates: Record<T, string>; selected: T; onSelect: (template: T) => void;
}) {
  return <div role="group" aria-label="Choose a resume design" className="grid grid-cols-2 gap-2">
    {(Object.keys(templates) as T[]).map((template) => <button key={template} type="button" aria-pressed={template === selected}
      onClick={() => onSelect(template)}
      className={`min-w-0 rounded-ui-control border p-2 text-left text-xs font-semibold ${template === selected ? "border-link bg-tint" : "border-field-border bg-surface"}`}>
      <svg viewBox="0 0 72 84" aria-hidden="true" className="mx-auto mb-2 h-20 w-full max-w-20">
        <rect x="8" y="3" width="56" height="78" rx="3" className="fill-surface stroke-border-strong" />
        <path d={template === "modern" ? "M23 17h26m-32 8h38" : "M17 17h27m-27 8h15"} className="stroke-link" strokeWidth="3" />
        <path d="M17 35h38m-38 8h32m-32 8h38m-38 10h23m-23 8h35" className="stroke-border-strong" strokeWidth="2" />
      </svg>
      {templates[template]}{template === selected && <span className="block text-link">Selected</span>}
    </button>)}
  </div>;
}
