"use server";

import { revalidatePath } from "next/cache";

/** After the admin saves texts or plans (#265): rebuild the cached public pages now, not in a minute. */
export async function refreshPublicPages(): Promise<void> {
  revalidatePath("/");
  revalidatePath("/pricing");
  revalidatePath("/library");
  revalidatePath("/library/[slug]", "page");
}
