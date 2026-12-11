import { dirname } from "path";
import { fileURLToPath } from "url";
import { FlatCompat } from "@eslint/eslintrc";

const compat = new FlatCompat({ baseDirectory: dirname(fileURLToPath(import.meta.url)) });

const config = [
  { ignores: ["next-env.d.ts", ".next/**", "node_modules/**", "src/lib/api/schema.d.ts", "playwright-report/**"] },
  ...compat.extends("next/core-web-vitals", "next/typescript"),
  { rules: { complexity: ["error", 10] } },
];

export default config;
