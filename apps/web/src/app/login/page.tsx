import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";

export const metadata: Metadata = { title: "Вход — ZanNote" };

export default function Login() {
  return <AuthForm mode="login" />;
}
