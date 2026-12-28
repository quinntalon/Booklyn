import { BottomNav } from "@/components/bottom-nav";

export default async function TabsLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  return (
    <>
      {children}
      <BottomNav slug={slug} />
    </>
  );
}
