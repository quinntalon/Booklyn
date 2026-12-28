import { Scissors, Sparkles, Stethoscope } from "lucide-react";

interface BusinessPlaceholderIconProps {
  businessType: string;
  className?: string;
  strokeWidth?: number;
}

export function BusinessPlaceholderIcon({
  businessType,
  className,
  strokeWidth = 1.6,
}: BusinessPlaceholderIconProps) {
  switch (businessType) {
    case "dental":
    case "clinic":
      return <Stethoscope className={className} strokeWidth={strokeWidth} />;
    case "spa":
    case "massage":
      return <Sparkles className={className} strokeWidth={strokeWidth} />;
    default:
      return <Scissors className={className} strokeWidth={strokeWidth} />;
  }
}
