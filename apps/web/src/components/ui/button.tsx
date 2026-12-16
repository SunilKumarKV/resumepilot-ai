import type { ComponentProps } from "react";
import { LoaderCircle } from "lucide-react";
import { buttonStyles, type ButtonStyleOptions } from "./styles";

export { buttonStyles } from "./styles";

type ButtonProps = ComponentProps<"button"> & ButtonStyleOptions & { loading?: boolean };

export function Button({ variant, size, className, loading, disabled, type = "button", children, ...props }: ButtonProps) {
  return <button {...props} type={type} className={buttonStyles({ variant, size, className })}
    disabled={disabled || loading} aria-busy={loading || props["aria-busy"]}>
    {loading && <LoaderCircle className="size-4 shrink-0 motion-safe:animate-spin" aria-hidden="true" />}
    {children}
  </button>;
}
