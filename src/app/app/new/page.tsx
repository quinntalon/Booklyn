import type { Metadata } from "next";
import { requireUser } from "@/lib/auth/guards";
import { OnboardingWizard } from "@/components/admin/onboarding-wizard";

export const metadata: Metadata = {
  title: "New business",
};

export default async function NewBusinessPage() {
  await requireUser("/app/new");
  return <OnboardingWizard />;
}
