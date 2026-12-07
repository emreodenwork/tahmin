import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Paylaşım görseli yazı tiplerini ve logoyu diskten okur
  outputFileTracingIncludes: {
    "/api/admin/paylas": ["./src/assets/fonts/**", "./public/logo.svg"],
  },
};

export default nextConfig;
