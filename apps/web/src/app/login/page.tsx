import type { Metadata } from "next";
import { AuthForm } from "@/components/AuthForm";
import { getT } from "@/lib/i18n/server";
import { canonical } from "@/lib/seo";

export async function generateMetadata(): Promise<Metadata> {
  const { t } = await getT();
  return { title: t("au.meta.login"), alternates: canonical("/login") };
}

export default function Login() {
  return <AuthForm mode="login" />;
}
