import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  // The custom server (server/index.ts) owns the HTTP listener, the REST API
  // and the Socket.IO endpoint. Next.js only renders the React application.
  typescript: { ignoreBuildErrors: false },
};

export default nextConfig;
