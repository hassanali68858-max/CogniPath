"use client";

import { createContext, useContext } from "react";

export const DEFAULT_USER = "student001"; // the demo student

type Ctx = { userId: string };
const UserContext = createContext<Ctx>({ userId: "" });

/**
 * Which student is logged in. The id comes from the login session (Auth.js), read on the server in
 * app/layout.tsx, so it is correct on the very first render. It is "" on the login pages.
 */
export function UserProvider({ userId, children }: { userId: string; children: React.ReactNode }) {
  return <UserContext.Provider value={{ userId }}>{children}</UserContext.Provider>;
}

export const useUser = () => useContext(UserContext);
