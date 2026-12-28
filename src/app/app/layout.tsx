import { AppFrame } from "@/components/app-frame";
import { requireUser } from "@/lib/auth/guards";

export default async function AdminRootLayout({ children }: { children: React.ReactNode }) {
  await requireUser("/app");
  return <AppFrame>{children}</AppFrame>;
}
