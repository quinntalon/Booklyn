import Image from "next/image";
import { cn } from "@/lib/cn";

interface TenantMarkProps {
  name: string;
  logoUrl: string | null;
  className?: string;
  sizes?: string;
}

export function TenantMark({
  name,
  logoUrl,
  className = "size-10 rounded-[14px] text-[16px]",
  sizes = "40px",
}: TenantMarkProps) {
  const monogram = name.trim().charAt(0).toUpperCase() || "A";

  if (logoUrl) {
    return (
      <span
        className={cn(
          "relative block flex-none overflow-hidden border border-line bg-surface",
          className,
        )}
      >
        <Image src={logoUrl} alt="" fill sizes={sizes} className="object-cover" />
      </span>
    );
  }

  return (
    <span
      aria-hidden="true"
      className={cn(
        "grid flex-none place-items-center bg-active font-semibold text-active-ink",
        className,
      )}
    >
      {monogram}
    </span>
  );
}
