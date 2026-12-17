import { redirect } from "next/navigation";
import { sessionExpiry } from "@/lib/server/session";
import { Shell } from "@/components/shell";

export default async function DashboardLayout({ children }: { children: React.ReactNode }) {
  const expiry = await sessionExpiry();
  if (!expiry) redirect("/login");
  return <Shell expiry={expiry}>{children}</Shell>;
}

