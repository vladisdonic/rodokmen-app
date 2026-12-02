"use client";

import { useState, useTransition } from "react";
import { Undo2 } from "lucide-react";
import { revertChange } from "@/app/actions/edits";

export function RevertButton({ changeId }: { changeId: number }) {
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <span className="flex items-center gap-2">
      {error && (
        <span role="alert" className="text-[13px] text-[#f3c2c9]">
          {error}
        </span>
      )}
      <button
        type="button"
        disabled={pending}
        onClick={() =>
          startTransition(async () => {
            const result = await revertChange(changeId);
            setError(result.ok ? null : result.error);
          })
        }
        className="flex min-h-9 items-center gap-1.5 rounded-control border border-edge-2 px-3 text-[13px] hover:border-edge-3 disabled:opacity-60"
      >
        <Undo2 size={14} strokeWidth={1.8} aria-hidden="true" />
        {pending ? "Vraciam…" : "Vrátiť"}
      </button>
    </span>
  );
}
