import type { Metadata } from "next";
import { connection } from "next/server";
import { getReminderChannelByToken } from "@/lib/reminder-settings";
import { ConfirmationScreen } from "@/components/customer/confirmation-screen";

export const metadata: Metadata = {
  title: "Booking confirmed",
};

export default async function ConfirmationPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  await connection();
  const { token } = await params;
  const channel = await getReminderChannelByToken(token);
  return <ConfirmationScreen token={token} channel={channel} />;
}
