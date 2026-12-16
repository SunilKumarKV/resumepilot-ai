import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import { inputStyles } from "./styles";

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea {...props} className={cn(inputStyles, "resize-y", className)} />;
}
