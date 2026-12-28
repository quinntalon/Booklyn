import Image from "next/image";
import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import type { Storefront } from "@/lib/storefront-types";

export function DetailsScreen({ storefront }: { storefront: Storefront }) {
  const { tenant, gallery } = storefront;

  return (
    <main className="animate-screen pb-4">
      <header className="flex items-start justify-between gap-4 px-5 pt-[calc(20px+env(safe-area-inset-top))]">
        <div className="min-w-0">
          <p className="eyebrow">Inside {tenant.name}</p>
          <h1 className="mt-2 text-[36px] font-semibold leading-[1] tracking-[-0.045em]">
            The details
          </h1>
        </div>
        <Link
          href={`/${tenant.slug}`}
          aria-label={`Back to ${tenant.name}`}
          className="icon-btn size-11 flex-none"
        >
          <ArrowLeft className="size-[18px]" strokeWidth={1.9} />
        </Link>
      </header>

      <p className="mt-3 px-5 text-[14px] leading-relaxed text-muted">
        A closer look inside {tenant.name}
      </p>

      <section className="mt-6 grid grid-cols-2 gap-3 px-5">
        {gallery.map((item) => (
          <figure key={item.id}>
            <div className="relative aspect-[3/4] overflow-hidden rounded-[20px] bg-panel">
              <Image
                src={item.url}
                alt={item.caption || tenant.name}
                fill
                sizes="(max-width: 430px) 45vw, 190px"
                className="object-cover"
                style={{ objectPosition: "center" }}
              />
            </div>
            {item.caption ? (
              <figcaption className="mt-2 px-0.5 text-[12.5px] leading-snug text-muted">
                {item.caption}
              </figcaption>
            ) : null}
          </figure>
        ))}
      </section>

      <div className="h-24" aria-hidden="true" />
    </main>
  );
}
