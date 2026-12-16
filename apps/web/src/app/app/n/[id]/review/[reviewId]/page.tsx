"use client";

import { use } from "react";
import { Studio } from "@/components/studio/Studio";

/** /app/n/<notebook>/review/<review>: the Contract Intelligence Studio (#348). */
export default function StudioPage({ params }: { params: Promise<{ id: string; reviewId: string }> }) {
  const { id, reviewId } = use(params);
  return <Studio notebookId={id} reviewId={reviewId} />;
}
