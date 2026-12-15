import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserRouter } from "react-router";
import { RouterProvider } from "react-router/dom";
import { LiveProvider } from "./api/LiveProvider";
import { createQueryClient } from "./api/queryClient";
import "./i18n";
import { routes } from "./routes";
import "./styles/fonts.css";
import "./styles/tokens.css";
import "./styles/base.css";

const root = document.getElementById("root");
if (!root) {
  throw new Error("index.html has no #root element");
}

const router = createBrowserRouter(routes);
const queryClient = createQueryClient();

/** Render the app; `npm run dev:mock` first starts the made-up backend in the page. */
async function start(element: HTMLElement): Promise<void> {
  // Vite replaces MODE when it builds, so the release leaves the made-up backend out.
  if (import.meta.env.MODE === "mock") {
    const { worker } = await import("./mocks/browser");
    await worker.start({ onUnhandledFrame: "bypass", quiet: true });
  }
  createRoot(element).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <LiveProvider>
          <RouterProvider router={router} />
        </LiveProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

void start(root);
