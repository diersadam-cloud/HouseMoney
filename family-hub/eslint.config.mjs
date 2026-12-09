import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const config = [
  ...nextVitals,
  ...nextTs,
  {
    ignores: [".next/**", "node_modules/**", "src/lib/supabase/database.types.ts", "playwright-report/**", "test-results/**", "next-env.d.ts", "android/**"],
  },
];
export default config;
