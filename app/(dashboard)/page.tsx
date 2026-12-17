import { redirect } from "next/navigation";
import { Overview } from "@/components/overview";
import { sessionExpiry } from "@/lib/server/session";

export const metadata = { title: "Overview" };
export default async function OverviewPage() {
  if (!await sessionExpiry()) redirect("/login");
  return <Overview />;
}

