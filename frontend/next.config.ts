import type { NextConfig } from "next";

// /api/... is handled by app/api/[...path]/route.ts (the gateway), which adds the login check and
// service token before calling the backend. A plain rewrite here would bypass the login.
const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
