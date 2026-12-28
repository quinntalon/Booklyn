"use client";

import { useState, useSyncExternalStore } from "react";
import { Check, Copy, Download, ExternalLink, Share2 } from "lucide-react";

export function ShareCard({
  url,
  slug,
  qrSvg,
  qrPng,
  published,
}: {
  url: string;
  slug: string;
  qrSvg: string;
  qrPng: string;
  published: boolean;
}) {
  const [copied, setCopied] = useState(false);
  const canShare = useSyncExternalStore(
    () => () => {},
    () => typeof navigator !== "undefined" && typeof navigator.share === "function",
    () => false,
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard blocked — the URL stays visible for manual copy.
    }
  }

  async function share() {
    if (!canShare) return;
    try {
      await navigator.share({ title: "Book an appointment", url });
    } catch {
      // User dismissed the share sheet.
    }
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col items-center gap-3 rounded-[20px] bg-panel px-4 py-5">
        <div
          className="size-[188px] overflow-hidden rounded-[18px] bg-white p-2.5 shadow-[var(--shadow-chip)] [&_svg]:size-full"
          aria-label="QR code for your booking page"
          dangerouslySetInnerHTML={{ __html: qrSvg }}
        />
        <p className="max-w-full break-all text-center font-mono text-[12px] text-muted">{url}</p>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={copy} className="btn btn-secondary h-11 min-h-0 text-[13px]">
          {copied ? (
            <Check className="size-4 text-success" strokeWidth={2.4} />
          ) : (
            <Copy className="size-4" strokeWidth={1.9} />
          )}
          {copied ? "Copied" : "Copy link"}
        </button>
        {canShare ? (
          <button type="button" onClick={share} className="btn btn-secondary h-11 min-h-0 text-[13px]">
            <Share2 className="size-4" strokeWidth={1.9} />
            Share
          </button>
        ) : (
          <a
            href={qrPng}
            download={`${slug}-qr.png`}
            className="btn btn-secondary h-11 min-h-0 text-[13px]"
          >
            <Download className="size-4" strokeWidth={1.9} />
            Save QR
          </a>
        )}
      </div>

      <div className="flex gap-2">
        {canShare ? (
          <a
            href={qrPng}
            download={`${slug}-qr.png`}
            className="btn btn-quiet h-10 min-h-0 flex-1 text-[12.5px] text-muted"
          >
            <Download className="size-4" strokeWidth={1.9} />
            Download QR PNG
          </a>
        ) : null}
        {published ? (
          <a
            href={`/${slug}`}
            target="_blank"
            className="btn btn-quiet h-10 min-h-0 flex-1 text-[12.5px] text-muted"
          >
            <ExternalLink className="size-4" strokeWidth={1.9} />
            Open page
          </a>
        ) : null}
      </div>

      {!published ? (
        <p className="px-1 text-[12px] leading-relaxed text-muted">
          This page is a draft — the link and QR return 404 until you publish it from the overview.
        </p>
      ) : null}
    </div>
  );
}
