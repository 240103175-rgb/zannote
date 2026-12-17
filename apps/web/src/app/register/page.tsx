import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { getT } from "@/lib/i18n/server";
import { canonical } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("au.meta.register"), alternates: canonical("/register") };
}

export default function Register() {
  return <AuthForm mode="register" />;
}
