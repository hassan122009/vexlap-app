import type { NextConfig } from "next";

// A static export is only needed for the GitHub Pages build; the normal app
// stays a regular Next.js build so it can be deployed anywhere.
const isStaticExport = process.env.STATIC_EXPORT === "1";
// GitHub project pages live under /<repo>, so that build sets a base path.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  ...(isStaticExport
    ? { output: "export" as const, trailingSlash: true, images: { unoptimized: true } }
    : {}),
  ...(basePath ? { basePath, assetPrefix: basePath } : {}),
};

export default nextConfig;
