import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { getT } from "@/lib/i18n/server";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("au.meta.register") };
}

export default function Register() {
  return <AuthForm mode="register" />;
}
