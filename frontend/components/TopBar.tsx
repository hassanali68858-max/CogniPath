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
      <div className="mx-auto flex max-w-375 flex-wrap items-center justify-between gap-x-6 gap-y-2 px-3 py-3 sm:px-6 sm:py-4">
        <Link href="/cognipath" style={{ color: "var(--ink)" }} className="flex items-center gap-2.5 no-underline">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-slate-900 text-white">
            <Route className="h-5 w-5" />
          </span>
          <span className="font-display text-xl font-semibold tracking-tight sm:text-2xl">CogniPath</span>
        </Link>
        <nav aria-label="Main" className="order-3 flex w-full items-center justify-between gap-1 sm:order-none sm:w-auto sm:justify-start sm:gap-2">
          {LINKS.map((l) => {
            const active = path === l.href || (l.href !== "/cognipath" && path.startsWith(l.href + "/"));
            const Icon = l.icon;
            return (
              <Link
                key={l.href}
                href={l.href}
                aria-current={active ? "page" : undefined}
                style={{ color: active ? "#ffffff" : "var(--ink-2)" }}
                className={`inline-flex flex-1 items-center justify-center gap-1.5 whitespace-nowrap rounded-full px-2 py-2 text-sm font-medium no-underline sm:flex-none sm:px-5 sm:py-2.5 sm:text-base ${
                  active ? "bg-slate-900" : "hover:bg-slate-100"
                }`}
              >
                <Icon className="hidden h-5 w-5 sm:block" />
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
