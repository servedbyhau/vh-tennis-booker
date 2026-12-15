import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vitest/config";

/**
 * `court-booker serve` listens here; the dev and preview servers forward /api to it.
 * `COURT_BOOKER_API` points them at another backend, such as one with made-up data on
 * another port, so screenshots and end-to-end tests never touch the real one.
 */
const BACKEND = process.env.COURT_BOOKER_API ?? "http://127.0.0.1:8765";
const proxy = { "/api": { target: BACKEND, ws: true } };

export default defineConfig(({ mode }) => {
  // `--mode mock` (npm run dev:mock): the made-up backend answers in the page (src/mocks),
  // so nothing is forwarded, and only then is MSW's worker served.
  const mock = mode === "mock";
  return {
    plugins: [react(), tailwindcss()],
    publicDir: mock ? "mocks-public" : false,
    server: mock ? {} : { proxy },
    preview: mock ? {} : { proxy },
    test: {
      environment: "jsdom",
      setupFiles: ["./src/test/setup.ts"],
      include: ["src/**/*.test.{ts,tsx}"],
      // Vitest blanks CSS imports, even `?raw` ones; the contrast test reads the tokens.
      css: { include: [/tokens\.css/] },
    },
  };
});
