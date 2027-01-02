import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /* config options here */
  // Docker / systemd 部署使用独立产物（.next/standalone）
  output: 'standalone',
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ['mssql', 'mysql2', 'tedious'],
};

export default nextConfig;
