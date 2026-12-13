import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";

export const metadata: Metadata = { title: "Регистрация — ZanNote" };

export default function Register() {
  return <AuthForm mode="register" />;
}
