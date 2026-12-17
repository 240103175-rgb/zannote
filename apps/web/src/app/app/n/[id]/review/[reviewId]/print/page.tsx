"use client";

import { use } from "react";
import { PrintView } from "@/components/studio/PrintView";

/** /app/n/<notebook>/review/<review>/print?doc=report|draft: a page to print or save as PDF. */
export default function PrintPage({ params }: { params: Promise<{ id: string; reviewId: string }> }) {
  const { id, reviewId } = use(params);
  return <PrintView notebookId={id} reviewId={reviewId} />;
}
