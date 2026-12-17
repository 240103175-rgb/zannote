import type { Metadata } from "next";
import { AdminLoginForm } from "@/components/admin/AdminLoginForm";

export const metadata: Metadata = { title: "Вход администратора — ZanNote", robots: { index: false, follow: false } };

export default function AdminLogin() {
  return <AdminLoginForm />;
}
