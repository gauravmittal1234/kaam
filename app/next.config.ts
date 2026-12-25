import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  // The repository root holds other folders; keep Next scoped to this app.
  turbopack: { root: path.resolve(__dirname) },
  // pg is a Node library; keep it out of the bundle.
  serverExternalPackages: ['pg'],
};

export default nextConfig;
