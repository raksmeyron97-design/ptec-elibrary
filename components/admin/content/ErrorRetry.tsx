"use client";

import { useRouter } from "next/navigation";
import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/admin/kit";

/** The list could not be read. Everything around it still works. */
export function ErrorRetry({ title, action }: { title: string; action: string }) {
  const router = useRouter();
  return (
    <EmptyState
      icon={<TriangleAlert />}
      title={title}
      action={
        <button type="button" className="adm-btn" onClick={() => router.refresh()}>
          {action}
        </button>
      }
    />
  );
}
