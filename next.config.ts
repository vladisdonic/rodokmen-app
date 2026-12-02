import type { NextConfig } from "next";
import { LIMITS } from "./src/lib/media-limits";

const nextConfig: NextConfig = {
  experimental: {
    serverActions: {
      // Nahrávanie po jednom súbore do 4 MB (+ réžia formulára); Vercel berie najviac 4,5 MB.
      // Video ide priamo do úložiska, cez server action nie.
      bodySizeLimit: LIMITS.actionFile + 400 * 1024,
    },
  },
};

export default nextConfig;
