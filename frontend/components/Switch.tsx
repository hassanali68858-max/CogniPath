"use client";

import { useId } from "react";

/** An on/off toggle switch with a label. Clicking the label or the switch flips it. */
export function Switch({ checked, onChange, label, hint }: { checked: boolean; onChange: (v: boolean) => void; label: string; hint?: string }) {
  const id = useId();
  return (
    <div className="switch-row">
      <button type="button" role="switch" aria-checked={checked} aria-labelledby={id} className="switch" onClick={() => onChange(!checked)} />
      <span id={id} className="switch-label" onClick={() => onChange(!checked)}>
        {label}
        {hint && <span className="switch-hint">{hint}</span>}
      </span>
    </div>
  );
}
