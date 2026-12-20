import Link from "next/link";
import { Illustration } from "../illustrations/illustration";
import { Button } from "./button";
import { buttonStyles } from "./styles";

type Action = { label: string } & ({ href: string } | { onClick: () => void });

export function EmptyState({ message, action }: { message: string; action: Action }) {
  return <div className="my-4 flex flex-col items-center gap-3 rounded-xl border border-dashed border-border-strong bg-surface-muted px-4 py-6 text-center">
    <Illustration kind="empty" className="h-12 w-16" />
    <p className="text-sm text-ink">{message}</p>
    {"href" in action
      ? <Link className={buttonStyles({ size: "sm" })} href={action.href}>{action.label}</Link>
      : <Button size="sm" onClick={action.onClick}>{action.label}</Button>}
  </div>;
}
