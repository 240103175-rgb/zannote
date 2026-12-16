import type { Metadata } from "next";
import { getT } from "@/lib/i18n/server";

// invite tokens are private: the page gets its own tab title and stays out of search
export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("meta.join"), robots: { index: false, follow: false } };
}

export default function JoinLayout({ children }: { children: React.ReactNode }) {
  return children;
}
