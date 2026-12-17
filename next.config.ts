import type { NextConfig } from "next";

// Extra hostnames allowed to open the dev server (for example a phone on the
// same Wi-Fi). Set DEV_ORIGINS in .env.local, comma-separated, hostnames only
// (no http:// and no port), e.g. DEV_ORIGINS=192.168.1.239,192.168.1.73.
// Kept out of this file because a laptop's LAN address changes from network
// to network. Used by `npm run dev` only; production builds ignore it.
const devOrigins = (process.env.DEV_ORIGINS ?? "")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const nextConfig: NextConfig = {
  allowedDevOrigins: devOrigins,
};

export default nextConfig;
