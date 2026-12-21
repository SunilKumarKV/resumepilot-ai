"use client";

import { useState } from "react";
import { Field } from "../../components/ui/field";
import { Select } from "../../components/ui/select";
import type { Content } from "./editor";
import { ResumePreview } from "./resume-preview";

export function EditorPreview({ content }: { content: Content }) {
  const [zoom, setZoom] = useState(100);
  return <div id="editor-live-preview" tabIndex={-1} className="min-w-0 rounded-ui-panel border border-border bg-surface-muted p-3 xl:sticky xl:top-28">
    <Field label="Preview zoom">
      <Select className="max-w-32" value={zoom} onChange={(event) => setZoom(Number(event.target.value))}>
        {[75, 100, 125, 150].map((scale) => <option key={scale} value={scale}>{scale}%</option>)}
      </Select>
    </Field>
    <div role="region" aria-label="Scrollable resume preview" tabIndex={0}
      className="mt-3 max-h-[65dvh] overflow-auto rounded-ui-control focus-visible:outline-2 focus-visible:outline-focus">
      <div className="mx-auto" style={{ zoom: zoom / 100, minWidth: zoom > 100 ? "100%" : undefined }}>
        <ResumePreview content={content} />
      </div>
    </div>
  </div>;
}
