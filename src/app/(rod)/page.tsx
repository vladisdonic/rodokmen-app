import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { Constellation } from "@/components/constellation/constellation";
import { INTRO_COOKIE } from "@/lib/cookies";
import { getFamilyGraph } from "@/lib/data";
import { getViewerId } from "@/lib/viewer";

export const metadata: Metadata = { title: "Súhvezdie" };

export default async function ConstellationPage() {
  const [graph, viewerId, cookieStore] = await Promise.all([getFamilyGraph(), getViewerId(), cookies()]);
  // Stránka sa renderuje súbežne s layoutom, preto sa na jeho presmerovanie nespolieha.
  if (viewerId === null) redirect("/kto-ste");

  return <Constellation graph={graph} viewerId={viewerId} intro={!cookieStore.has(INTRO_COOKIE)} />;
}
