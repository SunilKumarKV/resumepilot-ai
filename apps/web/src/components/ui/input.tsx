import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import { inputStyles } from "./styles";

export function Input({ className, ...props }: ComponentProps<"input">) {
  return <input {...props} className={cn(inputStyles, className)} />;
}
