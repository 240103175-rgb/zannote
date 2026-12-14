import type { Metadata } from "next";

// invite tokens are private: the page gets its own tab title and stays out of search
export const metadata: Metadata = { title: "Приглашение в блокнот — ZanNote", robots: { index: false, follow: false } };

export default function JoinLayout({ children }: { children: React.ReactNode }) {
  return children;
}
