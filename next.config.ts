import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  output: "standalone",
  typescript: {
    // Type errors don't block the production build — caught in CI separately
    ignoreBuildErrors: true,
  },
  eslint: {
    ignoreDuringBuilds: true,
  },
  async redirects() {
    return [
      { source: "/fichas", destination: "/students", permanent: false },
      { source: "/fichas/:id", destination: "/students", permanent: false },
    ];
  },
};

export default nextConfig;
