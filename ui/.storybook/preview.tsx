import type { Decorator, Preview } from "@storybook/react-vite";
import { type ReactNode, useEffect } from "react";
import i18n, { LANGUAGES } from "../src/i18n";
import "../src/styles/fonts.css";
import "../src/styles/tokens.css";
import "../src/styles/base.css";

/** Switch the UI to the language chosen on the toolbar, then show the story. */
function InLanguage({ language, children }: { language: string; children: ReactNode }) {
  useEffect(() => {
    void i18n.changeLanguage(language);
  }, [language]);
  return children;
}

/** Show every story in the language chosen on the toolbar, Vietnamese first as in the app. */
const withLanguage: Decorator = (Story, context) => (
  <InLanguage language={String(context.globals.language ?? "vi")}>
    <Story />
  </InLanguage>
);

const preview: Preview = {
  decorators: [withLanguage],
  globalTypes: {
    language: {
      description: "Language of the UI",
      toolbar: { icon: "globe", items: [...LANGUAGES], dynamicTitle: true },
    },
  },
  initialGlobals: { language: "vi" },
  parameters: {
    layout: "padded",
    backgrounds: {
      options: {
        ground: { name: "Ground", value: "#e7e6e1" },
        paper: { name: "Paper", value: "#f8f7f3" },
      },
    },
    // A story that breaks a WCAG rule fails, as a test would.
    a11y: { test: "error" },
    controls: { expanded: true },
  },
};

export default preview;
