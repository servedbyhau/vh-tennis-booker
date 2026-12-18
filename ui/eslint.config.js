import js from "@eslint/js";
import { defineConfig, globalIgnores } from "eslint/config";
import prettier from "eslint-config-prettier/flat";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import storybook from "eslint-plugin-storybook";
import globals from "globals";
import tseslint from "typescript-eslint";

export default defineConfig([
  // Build output, the types generated from the backend's OpenAPI schema, MSW's own worker
  // and Playwright's results.
  globalIgnores([
    "dist",
    "dist-mock",
    "storybook-static",
    "src/api/schema.d.ts",
    "mocks-public",
    "test-results",
    "playwright-report",
  ]),
  {
    files: ["**/*.{ts,tsx}"],
    extends: [
      js.configs.recommended,
      // Type-aware rules (floating promises, unsafe any) read the tsconfig projects.
      tseslint.configs.recommendedTypeChecked,
      reactHooks.configs.flat.recommended,
      reactRefresh.configs.vite,
    ],
    languageOptions: {
      globals: globals.browser,
      parserOptions: {
        projectService: true,
        tsconfigRootDir: import.meta.dirname,
      },
    },
  },
  {
    files: ["vite.config.ts", "playwright.config.ts", "e2e/**"],
    languageOptions: {
      globals: globals.node,
    },
  },
  ...storybook.configs["flat/recommended"],
  {
    // Storybook's setup is never hot-reloaded as a component.
    files: [".storybook/**"],
    rules: { "react-refresh/only-export-components": "off" },
  },
  // Last, so Prettier alone decides formatting.
  prettier,
]);
