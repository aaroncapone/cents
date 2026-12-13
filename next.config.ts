import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Plaid and Anthropic SDKs run only on the server.
  serverExternalPackages: ["plaid"],
};

export default nextConfig;
