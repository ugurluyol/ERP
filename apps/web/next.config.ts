import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  reactStrictMode: true,
  output: "standalone",
  async rewrites() {
    const adminUrl = process.env.NEXT_PUBLIC_ADMIN_API_URL || "http://127.0.0.1:8000";
    const logisticsUrl = process.env.NEXT_PUBLIC_LOGISTICS_API_URL || "http://127.0.0.1:8001";
    const tasksUrl = process.env.NEXT_PUBLIC_TASKS_API_URL || "http://127.0.0.1:8002";
    return [
      { source: "/api/v1/admin/:path*", destination: `${adminUrl}/api/v1/admin/:path*` },
      { source: "/api/v1/tasks/:path*", destination: `${tasksUrl}/api/v1/tasks/:path*` },
      { source: "/api/v1/:path*", destination: `${logisticsUrl}/api/v1/:path*` },
    ];
  },
};

export default nextConfig;
