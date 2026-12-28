import { cn } from "@/lib/cn";

export function LogoMark({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid size-10 flex-none place-items-center rounded-[14px] bg-active text-active-ink",
        className,
      )}
    >
      <svg viewBox="0 0 24 24" fill="none" className="size-[18px]">
        <path
          d="M12 2.5v19M3.9 7.2l16.2 9.6M20.1 7.2 3.9 16.8"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
      </svg>
    </span>
  );
}
