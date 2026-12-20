// Lint: correctness only (hooks, Next.js, TypeScript); formatting is Prettier's
import tseslint from "typescript-eslint";
import reactHooks from "eslint-plugin-react-hooks";
import nextPlugin from "@next/eslint-plugin-next";

export default tseslint.config(
  { ignores: [".next/", ".next-e2e/", "coverage/", "node_modules/", "playwright-report/", "test-results/", "public/", "next-env.d.ts"] },
  ...tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { "react-hooks": reactHooks, "@next/next": nextPlugin },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
      ...nextPlugin.configs.recommended.rules,
      ...nextPlugin.configs["core-web-vitals"].rules,
      "@typescript-eslint/no-unused-vars": ["error", { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true }],
    },
  },
  // Scripts and tests run in Node and may use require
  { files: ["**/*.{cjs,mjs,js}"], rules: { "@typescript-eslint/no-require-imports": "off" } },
  // Tests read untyped JSON answers
  { files: ["tests/**", "e2e/**"], rules: { "@typescript-eslint/no-explicit-any": "off" } },
  // Images come from external hosts (TCGdex, the scraper's storage) allowed by the CSP: no next/image optimisation on purpose
  { rules: { "@next/next/no-img-element": "off" } }
);
