import path from 'node:path';
import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  // The development-only badge sits over the first tab along the bottom of a phone and
  // swallows taps on it. Build errors still show in the terminal and the error overlay.
  devIndicators: false,
  poweredByHeader: false,
  reactStrictMode: true,
  // The repository root holds other folders; keep Next scoped to this app.
  turbopack: { root: path.resolve(__dirname) },
  // Node libraries; keep them out of the bundle.
  serverExternalPackages: ['pg', '@react-pdf/renderer'],
  // The development server prints every address it serves. Google's answer carries a code in
  // the address, so that one line is left out. What people type into an action is left out too.
  logging: { incomingRequests: { ignore: [/^\/api\/gmail\/callback/] }, serverFunctions: false },
};

export default nextConfig;
