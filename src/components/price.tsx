import { formatMoneyParts } from "@/lib/format";

export function Price({
  cents,
  currency = "GHS",
  className,
}: {
  cents: number;
  currency?: string;
  className?: string;
}) {
  const { symbol, amount } = formatMoneyParts(cents, currency);
  const cedisIndex = symbol.indexOf("₵");
  return (
    <span className={className}>
      {cedisIndex > 0 ? (
        <>
          {symbol.slice(0, cedisIndex)}
          <span className="text-[0.85em]">{symbol.slice(cedisIndex)}</span>
        </>
      ) : symbol ? (
        symbol
      ) : null}
      {amount}
    </span>
  );
}
