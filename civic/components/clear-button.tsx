"use client";

import { useEffect, useRef, useState } from "react";

import { clearEverything } from "@/lib/evidence/store";
import { clearAll } from "@/lib/local-store";

/** Wipes the opinions, letters, notes, cases, photos, videos and riding this browser kept, for anyone on a shared computer. */
export function ClearButton() {
  const [step, setStep] = useState<"idle" | "sure" | "done" | "failed">("idle");
  // Another tab still holds what it read before, and would write it back at the next keystroke. So every tab starts afresh.
  const tabs = useRef<BroadcastChannel | null>(null);
  useEffect(() => {
    const channel = new BroadcastChannel("civic-trace:cleared");
    channel.onmessage = () => window.location.reload();
    tabs.current = channel;
    return () => channel.close();
  }, []);
  return (
    <p>
      {step === "idle" && (
        <button type="button" className="underline" onClick={() => setStep("sure")}>
          Clear what this browser kept
        </button>
      )}
      {step === "sure" && (
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          Your riding, opinions, letters, cases, notes, photos and videos will be gone from this browser for good.
          <button
            type="button"
            className="font-semibold underline"
            onClick={async () => {
              clearAll();
              try {
                await clearEverything();
              } catch {
                return setStep("failed");
              } finally {
                tabs.current?.postMessage("cleared");
              }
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
      <span role="status">{step === "done" && "Cleared."}
        {step === "failed" && "The cases, photos and videos couldn't be cleared. Clear this site's data in your browser's own settings."}</span>
    </p>
  );
}
