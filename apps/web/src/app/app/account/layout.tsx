import type { Metadata } from "next";

export const metadata: Metadata = { title: "Аккаунт — ZanNote" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
