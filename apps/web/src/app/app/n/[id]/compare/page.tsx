"use client";

import { use } from "react";
import { Compare } from "@/components/studio/Compare";

/** /app/n/<notebook>/compare?left=…&right=…: contract comparison workspace (#354). */
export default function ComparePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  return <Compare notebookId={id} />;
}
