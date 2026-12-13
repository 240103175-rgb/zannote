import type { Metadata } from "next";

export const metadata: Metadata = { title: "Блокнот — ZanNote" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
