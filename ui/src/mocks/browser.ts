/** The made-up backend in the browser, for `npm run dev:mock` (main.tsx starts it). */
import { setupWorker } from "msw/browser";
import { handlers } from "./handlers";

export const worker = setupWorker(...handlers);
