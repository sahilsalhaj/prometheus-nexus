import { redirect } from "next/navigation";
import { Playground } from "@/components/playground";
import { sessionExpiry } from "@/lib/server/session";

export const metadata = { title: "Playground" };

export default async function PlaygroundPage({ searchParams }: { searchParams: Promise<{ stream?: string; example?: string }> }) {
  if (!await sessionExpiry()) redirect("/login");
  const { stream, example } = await searchParams;
  const initialStream = stream === "1" || example === "streaming";
  return <Playground key={String(initialStream)} initialStream={initialStream} />;
}

