import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Để Node nạp đúng thứ tự các module undici của Blob khi chạy next start.
  serverExternalPackages: ["@vercel/blob"],
};

export default nextConfig;
