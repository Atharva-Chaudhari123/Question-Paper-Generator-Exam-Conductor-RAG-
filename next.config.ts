import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  serverExternalPackages: ["pdfkit", "mammoth", "unpdf", "exceljs"],
  outputFileTracingIncludes: {
    "/api/papers/[id]/export": ["./node_modules/pdfkit/js/data/**"],
    "/api/exams/[id]/results/export": ["./node_modules/pdfkit/js/data/**"],
    "/api/exams/[id]/submissions/[attemptId]/report": [
      "./node_modules/pdfkit/js/data/**",
    ],
  },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
