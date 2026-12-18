import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Keep pages you've just seen (and the preloaded bottom tabs) for 30 seconds,
    // so switching tabs is instant. Every form/action revalidates, so your own
    // bets and changes still show straight away.
    staleTimes: { dynamic: 30, static: 30 },
  },
};

export default nextConfig;
