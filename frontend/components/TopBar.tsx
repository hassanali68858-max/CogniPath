"use client";

import { Briefcase, GraduationCap, LayoutDashboard, CalendarCheck, Route, Ticket } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";

import AccountMenu from "@/components/cognipath/AccountMenu";

const LINKS = [
  { href: "/cognipath", label: "Dashboard", icon: LayoutDashboard },
  { href: "/tutor", label: "Tutor", icon: GraduationCap },
  { href: "/career", label: "Career", icon: Briefcase },
  { href: "/events", label: "Events", icon: Ticket },
  { href: "/plan", label: "Plan", icon: CalendarCheck },
];

/** The one header of the whole app: brand, the four main places, account. */
export function TopBar() {
  const path = usePathname();
  return (
    <header className="sticky top-0 z-40 bg-white/90 ring-1 ring-slate-900/5 backdrop-blur">
      <div className="mx-auto flex max-w-375 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-4 sm:px-6">
        <Link href="/cognipath" style={{ color: "#0f172a" }} className="flex items-center gap-2.5 no-underline">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Route className="h-5 w-5" />
          </span>
          <span className="font-display text-2xl font-semibold tracking-tight">CogniPath</span>
        </Link>
        <nav aria-label="Main" className="order-3 flex w-full items-center gap-2 overflow-x-auto sm:order-none sm:w-auto">
          {LINKS.map((l) => {
            const active = path === l.href || (l.href !== "/cognipath" && path.startsWith(l.href + "/"));
            const Icon = l.icon;
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                style={{ color: active ? "#ffffff" : "#334155" }}
                className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-5 py-2.5 text-base font-medium no-underline ${
                  active ? "bg-slate-900" : "hover:bg-slate-100"
                }`}
              >
                <Icon className="h-5 w-5" />
                {l.label}
              </Link>
            );
          })}
        </nav>
        <AccountMenu />
      </div>
    </header>
  );
}
