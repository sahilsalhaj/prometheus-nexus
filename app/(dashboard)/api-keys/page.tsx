import { redirect } from "next/navigation";
import { Keys } from "@/components/keys";
import { sessionExpiry } from "@/lib/server/session";

export const metadata = { title: "API Keys" };
export default async function KeysPage() {
  if (!await sessionExpiry()) redirect("/login");
  return <Keys />;
}

