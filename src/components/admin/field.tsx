import { cn } from "@/lib/cn";

export function Field({
  label,
  hint,
  children,
  className,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={cn("field-shell", className)}>
      <span className="field-label">{label}</span>
      {children}
      {hint ? <span className="mt-1.5 block text-[12px] leading-snug text-muted">{hint}</span> : null}
    </label>
  );
}

export function Panel({
  title,
  description,
  children,
  className,
}: {
  title?: string;
  description?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={cn("surface-card p-4", className)}>
      {title ? <h2 className="text-[15px] font-semibold tracking-[-0.02em]">{title}</h2> : null}
      {description ? (
        <p className="mt-1 text-[12.5px] leading-relaxed text-muted">{description}</p>
      ) : null}
      <div className={title || description ? "mt-3.5" : undefined}>{children}</div>
    </section>
  );
}
