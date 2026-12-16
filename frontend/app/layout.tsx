import { GeistSans } from "geist/font/sans";
import { SessionProvider } from "next-auth/react";
import type { Metadata } from "next";

import { auth } from "@/auth";
import { AppShell } from "@/components/AppShell";
import { StatusProvider } from "@/components/StatusProvider";
import { ToastProvider } from "@/components/Toast";
import { UserProvider } from "@/components/UserProvider";
import { Bricolage_Grotesque, Figtree } from "next/font/google";

import "./globals.css";
import "./cognipath/dashboard.css"; // after globals.css so Tailwind layers keep their order
import "./theme.css"; // dark theme, last so it wins

const figtree = Figtree({
  subsets: ["latin"],
  variable: "--font-figtree",
});

const bricolage = Bricolage_Grotesque({
  subsets: ["latin"],
  variable: "--font-bricolage",
});
export const metadata: Metadata = {
  title: "CogniPath Planner",
  description: "Your study, career and social week, balanced by the CogniPath Planner Agent",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const session = await auth();
  return (
    <html
  lang="en"
  suppressHydrationWarning
  className={`${GeistSans.variable} ${figtree.variable} ${bricolage.variable}`}
>
      <head>
        {/* Sets the saved theme before the first paint, so the page never flashes light. */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{var t=localStorage.getItem('cognipath-theme');if(t==='dark'||t==='light')document.documentElement.dataset.theme=t}catch(e){}",
          }}
        />
      </head>
      <body suppressHydrationWarning>
        <SessionProvider session={session}>
          <UserProvider userId={session?.user?.id ?? ""}>
            <StatusProvider>
              <ToastProvider>
                <AppShell>{children}</AppShell>
              </ToastProvider>
            </StatusProvider>
          </UserProvider>
        </SessionProvider>
      </body>
    </html>
  );
}
