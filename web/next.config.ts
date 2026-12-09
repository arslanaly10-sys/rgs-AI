import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // photo inspector and document uploads go through server actions (demo stores files up to 2.5 MB inline)
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
};

export default nextConfig;
