import { BrandMark } from "./brand-mark";
import Link from "next/link";

export function Brand() {
  return (
    <Link href="/" className="inline-flex shrink-0 items-center gap-2.5 text-[1.0625rem] font-bold tracking-tight">
      <span aria-hidden="true" className="grid size-8 place-items-center rounded-[9px] bg-brand text-on-brand"><BrandMark /></span>
      ResumePilot AI
    </Link>
  );
}
