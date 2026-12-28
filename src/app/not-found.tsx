import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { LogoMark } from "@/components/logo-mark";
import { AppFrame } from "@/components/app-frame";

export default function NotFound() {
  return (
    <AppFrame>
      <main className="flex min-h-dvh flex-col items-center justify-center px-8 py-16 text-center">
        <LogoMark className="size-12 rounded-[16px]" />
        <p className="eyebrow mt-6">404</p>
        <h1 className="mt-2 text-[30px] font-semibold leading-[1.05] tracking-[-0.04em]">
          That page isn&apos;t here.
        </h1>
        <p className="mt-3 max-w-[280px] text-[14px] leading-relaxed text-muted">
          The link may be wrong or the page has moved. Head back home to find
          the studio.
        </p>
        <Link href="/" className="btn btn-primary mt-6">
          Back to home
          <ArrowRight className="size-[18px]" />
        </Link>
      </main>
    </AppFrame>
  );
}
