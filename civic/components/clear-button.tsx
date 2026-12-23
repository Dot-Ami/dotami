"use client";

import { useState } from "react";

import { clearAll } from "@/lib/local-store";

/** Wipes the opinions, letters, notes and riding this browser kept, for anyone on a shared computer. */
export function ClearButton() {
  const [step, setStep] = useState<"idle" | "sure" | "done">("idle");
  return (
    <p>
      {step === "idle" && (
        <button type="button" className="underline" onClick={() => setStep("sure")}>
          Clear what this browser kept
        </button>
      )}
      {step === "sure" && (
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          Your riding, opinions, letters and case notes will be gone for good.
          <button
            type="button"
            className="font-semibold underline"
            onClick={() => {
              clearAll();
              setStep("done");
              window.location.reload();
            }}
          >
            Clear them
          </button>
          <button type="button" className="underline" onClick={() => setStep("idle")}>
            Keep them
          </button>
        </span>
      )}
      <span role="status">{step === "done" && "Cleared."}</span>
    </p>
  );
}
