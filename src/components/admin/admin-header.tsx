import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/cn";

export function AdminHeader({
  title,
  eyebrow,
  backHref,
  backLabel = "Back",
  actions,
}: {
  title: string;
  eyebrow?: string;
  backHref?: string;
  backLabel?: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex items-start gap-3 px-5 pb-2 pt-[calc(18px+env(safe-area-inset-top))]">
      {backHref ? (
        <Link
          href={backHref}
          aria-label={backLabel}
          className="icon-btn mt-0.5 size-10 flex-none"
        >
          <ArrowLeft className="size-[18px]" strokeWidth={1.9} />
        </Link>
      ) : null}
      <div className="min-w-0 flex-1">
        {eyebrow ? <p className="eyebrow">{eyebrow}</p> : null}
        <h1
          className={cn(
            "truncate text-[26px] font-semibold leading-[1.08] tracking-[-0.04em]",
            eyebrow ? "mt-1" : "mt-1.5",
          )}
        >
          {title}
        </h1>
      </div>
      {actions ? <div className="flex flex-none items-center gap-2">{actions}</div> : null}
    </header>
  );
}
