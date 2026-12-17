import type { NextConfig } from "next";
const config: NextConfig = {
  reactStrictMode: false,
  devIndicators: false,
  async rewrites() {
    return [{ source: "/devreview.html", destination: "/" }];
  },
};
export default config;
