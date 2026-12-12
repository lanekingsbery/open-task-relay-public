import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Vinext otherwise leaves streamed canonicals in a hidden body div, even after hydration.
  // Resolve metadata in the document head for browsers and crawlers alike.
  htmlLimitedBots: /.*/,
};

export default nextConfig;
