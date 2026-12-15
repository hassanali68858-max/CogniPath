"use client";

import { usePathname } from "next/navigation";

import { NextStep } from "./NextStep";
import { TopBar } from "./TopBar";

// pages without the top bar (account flow)
const NO_SHELL = ["/login", "/signup", "/onboarding", "/settings"];
// pages that carry their own width and spacing
const OWN_LAYOUT = ["/cognipath", "/tutor"];
// pages of the older planning flow, where the "Next step" hint helps
const SHOW_NEXT_STEP = ["/start", "/profile", "/suggestions", "/plan"];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  if (NO_SHELL.some((p) => path === p)) return <>{children}</>;

  const own = OWN_LAYOUT.includes(path);
  return (
    <div className="cognipath-dashboard min-h-screen bg-[var(--bg)] text-slate-900">
      <TopBar />
      {own ? (
        children
      ) : (
        <div className="content" style={{ marginLeft: "auto", marginRight: "auto" }}>
          {SHOW_NEXT_STEP.includes(path) && <NextStep />}
          <main>{children}</main>
        </div>
      )}
    </div>
  );
}
