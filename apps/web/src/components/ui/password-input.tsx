"use client";

import { useState, type ComponentProps } from "react";
import { Eye, EyeOff } from "lucide-react";
import { Button } from "./button";
import { Input } from "./input";

export function PasswordInput({ showStrength = false, ...props }: ComponentProps<typeof Input> & { showStrength?: boolean }) {
  const [visible, setVisible] = useState(false);
  const password = typeof props.value === "string" ? props.value : "";
  const variety = [/[a-z]/u, /[A-Z]/u, /[0-9]/u, /[^\p{L}\p{N}]/u].filter((pattern) => pattern.test(password)).length;
  const strength = password.length === 0 ? 0 : password.length < 12 ? 1 : password.length >= 16 || variety >= 3 ? 3 : 2;
  const labels = ["No password entered", "Short", "Fair", "Strong"];

  return <>
    <div className="relative">
      <Input {...props} type={visible ? "text" : "password"} spellCheck={false} autoCapitalize="none" className="pr-16" />
      <Button type="button" variant="ghost" size="sm" aria-label={visible ? "Hide password" : "Show password"}
        aria-controls={props.id} onClick={() => setVisible((show) => !show)}
        className="absolute inset-e-1 top-[calc(50%+0.125rem)] lg:min-h-9 -translate-y-1/2">
        {visible ? <EyeOff size={17} aria-hidden="true" /> : <Eye size={17} aria-hidden="true" />}
      </Button>
    </div>
    {showStrength && <div className="mt-2 text-sm text-ink-muted">
      <label htmlFor={`${props.id}-strength`}>Password strength</label>
      <meter id={`${props.id}-strength`} min={0} max={3} value={strength} aria-valuetext={labels[strength]} className="ml-2 w-20" />
      <span aria-hidden="true"> {labels[strength]}</span>
    </div>}
  </>;
}
