"use client";

import { Briefcase, CalendarCheck, Ticket, CircleCheckBig, CircleDashed, Compass, Inbox, SlidersHorizontal, Sparkles } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { signOut, useSession } from "next-auth/react";

import { NextStep } from "./NextStep";
import { useStatus } from "./StatusProvider";
import { useUser } from "./UserProvider";

// pages that bring their own layout (no sidebar)
const NO_SHELL = ["/cognipath", "/tutor", "/login", "/signup", "/onboarding", "/settings"];

export function AppShell({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const { status } = useStatus();
  const { userId } = useUser();
  const { data: session } = useSession();

  if (NO_SHELL.some((p) => path === p)) {
    return <>{children}</>;
  }
  const pending = status.plan?.items.filter((i) => i.decision === "pending").length ?? 0;
  const steps = [
    { href: "/start", label: "Start", icon: Compass, done: !!status.profile || status.proposals.length > 0, hint: "Overview" },
    {
      href: "/profile",
      label: "About you",
      icon: SlidersHorizontal,
      done: !!status.profile,
      hint: status.profile ? `${status.profile.busy_blocks.length} commitments` : "Not set up",
    },
    {
      href: "/suggestions",
      label: "Suggestions",
      icon: Inbox,
      done: status.proposals.length > 0,
      hint: `${status.proposals.length} from agents`,
    },
    {
      href: "/plan",
      label: "Your plan",
      icon: CalendarCheck,
      done: !!status.plan && pending === 0,
      hint: status.plan ? (pending ? `${pending} to review` : "All decided") : "Not made yet",
    },
  ];

  return (
    <div className="shell">
      <aside className="sidebar">
        <Link href="/cognipath" className="brand">
          <span className="brand-mark">
            <Sparkles size={16} />
          </span>
          <span>
            CogniPath
            <small>Planner</small>
          </span>
        </Link>

        <nav className="steps-nav">
          <Link href="/cognipath" className="step-link">
            <span className="step-icon">
              <Compass size={17} />
            </span>
            <span className="step-text">
              <span>My dashboard</span>
              <small>Plan, Tutor, Career, Events</small>
            </span>
          </Link>
          {steps.map((s, i) => {
            const Icon = s.icon;
            return (
              <Link key={s.href} href={s.href} className={`step-link${path === s.href ? " active" : ""}`}>
                <span className="step-icon">
                  <Icon size={17} />
                </span>
                <span className="step-text">
                  <span>
                    {i > 0 && <span className="step-num">{i}</span>}
                    {s.label}
                  </span>
                  <small>{status.loading ? "…" : s.hint}</small>
                </span>
                {i > 0 &&
                  (s.done ? (
                    <CircleCheckBig size={16} className="step-done" />
                  ) : (
                    <CircleDashed size={16} className="step-todo" />
                  ))}
              </Link>
            );
          })}
        </nav>

        {/* Agent pages (not numbered steps) */}
        <nav className="steps-nav">
          <Link href="/events" className={`step-link${path === "/events" ? " active" : ""}`}>
            <span className="step-icon">
              <Ticket size={17} />
            </span>
            <span className="step-text">
              <span>Event Agent</span>
              <small>Events, posters</small>
            </span>
          </Link>
          <Link href="/career" className={`step-link${path === "/career" ? " active" : ""}`}>
            <span className="step-icon">
              <Briefcase size={17} />
            </span>
            <span className="step-text">
              <span>Career Agent</span>
              <small>Jobs, CV, applications</small>
            </span>
          </Link>
        </nav>

        <div className="sidebar-foot">
          <span className="field-label">Signed in</span>
          <div className="small" style={{ marginBottom: 8 }}>
            <b>{session?.user?.name || session?.user?.email || userId}</b>
          </div>
          <div className="row" style={{ marginBottom: 10 }}>
            <Link href="/settings" className="btn small">
              Settings
            </Link>
            <button className="btn small" type="button" onClick={() => signOut({ callbackUrl: "/login" })}>
              Sign out
            </button>
          </div>
          <span className={`backend-dot ${status.backend ? "up" : "down"}`}>
            {status.backend ? "Backend connected" : "Backend offline"}
          </span>
        </div>
      </aside>

      <div className="content">
        <NextStep />
        <main>{children}</main>
      </div>
    </div>
  );
}
