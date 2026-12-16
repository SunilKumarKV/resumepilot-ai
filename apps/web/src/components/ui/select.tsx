import type { ComponentProps } from "react";
import { cn } from "../../lib/cn";
import { inputStyles } from "./styles";

export function Select({ className, ...props }: ComponentProps<"select">) {
  return <select {...props} className={cn(inputStyles, className)} />;
}
