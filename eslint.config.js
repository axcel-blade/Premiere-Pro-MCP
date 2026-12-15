import js from "@eslint/js";
import tseslint from "typescript-eslint";

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**", "release/**", "site/**"] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  { files: ["src/**"], rules: { "no-console": ["error", { allow: ["error"] }] } },
  {
    files: ["premiere-scripts/plugin/*.js"],
    languageOptions: { sourceType: "commonjs", globals: { document: "readonly", setTimeout: "readonly" } },
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  { files: ["**/*.mjs"], languageOptions: { globals: { console: "readonly", process: "readonly" } } },
);
