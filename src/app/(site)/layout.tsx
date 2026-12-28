import { AppFrame } from "@/components/app-frame";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return <AppFrame>{children}</AppFrame>;
}
