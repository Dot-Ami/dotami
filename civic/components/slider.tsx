"use client";

import { useRef } from "react";

export function Slider({ label, value, onChange, ...range }: { label: string; min: number; max: number; step: number; value: number; onChange: (value: number) => void }) {
  const before = useRef(value);
  return (
    <label>
      {label}
      <input
        type="range"
        {...range}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        // A finger that lands here to scroll the page moves the slider first. The browser then cancels the
        // touch but keeps the new value, which would slide a block off the face it covers. So it goes back.
        onPointerDown={() => (before.current = value)}
        onPointerCancel={() => onChange(before.current)}
        className="mt-1 block w-full"
      />
    </label>
  );
}
