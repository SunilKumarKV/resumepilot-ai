import { ArrowUpRight } from "lucide-react";
import Link from "next/link";

export function Brand() {
  return (
    <Link href="/" className="inline-flex shrink-0 items-center gap-2.5 text-[1.0625rem] font-bold tracking-tight">
      <span aria-hidden="true" className="grid size-8 place-items-center rounded-[9px] bg-brand text-on-brand"><ArrowUpRight className="size-5" /></span>
      ResumePilot AI
    </Link>
  );
}
