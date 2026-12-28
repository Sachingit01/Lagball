import type { NextConfig } from "next";

const headers = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
];

export default {
  // The repository holds a second lockfile, for the desktop application.
  turbopack: { root: import.meta.dirname },
  poweredByHeader: false,
  images: { formats: ["image/avif", "image/webp"], qualities: [75, 82] },
  headers: async () => [{ source: "/:path*", headers }],
} satisfies NextConfig;
