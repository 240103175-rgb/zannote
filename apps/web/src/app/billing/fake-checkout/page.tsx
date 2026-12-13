import { redirect } from "next/navigation";

/** Old fake-door URL: kept so links from earlier emails still land on checkout. */
export default async function FakeCheckout({ searchParams }: { searchParams: Promise<{ plan?: string }> }) {
  const { plan } = await searchParams;
  redirect(`/billing/checkout?plan=${plan === "team" ? "team" : "pro"}`);
}
