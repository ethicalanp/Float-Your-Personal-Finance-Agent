import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  output: "standalone",
  reactStrictMode: true,
  poweredByHeader: false,
  turbopack: {
    root: path.resolve(__dirname, "../.."),
  },
  async redirects() {
    return [
      {
        source: "/settings",
        destination: "/profile/settings",
        permanent: true,
      },
      {
        source: "/assistant",
        destination: "/chat",
        permanent: true,
      },
      {
        source: "/recurring",
        destination: "/plan/recurring",
        permanent: true,
      },
    ];
  },
};

export default nextConfig;
