import { describe, expect, it } from "vitest";
import tokensCss from "./tokens.css?raw";

/** Every component and page, as text: their classes may name meanings only. */
const SOURCES = import.meta.glob<string>(["../**/*.tsx", "../**/*.ts", "!../**/*.test.*"], {
  query: "?raw",
  import: "default",
  eager: true,
});

// WCAG 2.2 AA: 4.5:1 for text (1.4.3), 3:1 for focus rings and state markers (1.4.11).
const TEXT_MINIMUM = 4.5;
const NON_TEXT_MINIMUM = 3;

const STATUSES = ["success", "warning", "danger", "info", "neutral"] as const;

/** The surfaces a status badge, stamp or alert may sit on. */
const SURFACES = ["ground", "paper"] as const;

/** Text color on background color, as token names without `--color-`. */
const TEXT_PAIRS: [string, string][] = [
  ["ink", "ground"],
  ["ink", "paper"],
  ["ink", "field"],
  ["ink", "tint"],
  ["ink", "highlight"],
  ["ink", "highlight-soft"],
  ["muted", "ground"],
  ["muted", "paper"],
  ["muted", "tint"],
  ["stamp", "ground"],
  ["stamp", "paper"],
  ["stamp-strong", "ground"],
  ["stamp-strong", "paper"],
  ["on-ink", "ink"],
  ["code", "ink"],
  // A status's words and icon on its own background and on the surfaces around it.
  ...STATUSES.flatMap((status): [string, string][] => [
    [`${status}-text`, `${status}-bg`],
    ...SURFACES.map((surface): [string, string] => [`${status}-text`, surface]),
    // An alert keeps its words ink and muted on its tint.
    ["ink", `${status}-bg`],
    ["muted", `${status}-bg`],
  ]),
  // The danger button turns red when pointed at, with paper words.
  ["on-ink", "danger-text"],
  // The main button, and a choice chosen.
  ["on-ink", "stamp"],
  ["info-text", "highlight-soft"],
];

/** Focus ring, step markers and status edges on the surfaces they sit on. */
const NON_TEXT_PAIRS: [string, string][] = [
  ["stamp", "ground"],
  ["stamp", "paper"],
  ["faint", "paper"],
  ["field-border", "field"],
  ["field-border", "paper"],
  ...STATUSES.map((status): [string, string] => [`${status}-border`, "paper"]),
];

/** Read every custom property of the tokens with its raw value. */
function readTokens(css: string): Map<string, string> {
  const tokens = new Map<string, string>();
  for (const [, name = "", value = ""] of css.matchAll(/(--[a-z0-9-]+):\s*([^;]+);/gi)) {
    tokens.set(name, value.trim());
  }
  return tokens;
}

const tokens = readTokens(tokensCss);

/** Return the tier-1 hex value a token comes to through its `var()` chain. */
function resolve(name: string, seen: string[] = []): string {
  const value = tokens.get(name);
  if (value === undefined) {
    throw new Error(`tokens.css has no ${name}`);
  }
  if (seen.includes(name)) {
    throw new Error(`tokens.css has a loop: ${[...seen, name].join(" → ")}`);
  }
  const link = /^var\((--[a-z0-9-]+)\)$/i.exec(value);
  return link?.[1] === undefined ? value : resolve(link[1], [...seen, name]);
}

/** Return the hex value of a color token, failing the test when it is missing or not a hex. */
function color(name: string): string {
  const hex = resolve(`--color-${name}`);
  if (!/^#[0-9a-f]{6}$/i.test(hex)) {
    throw new Error(`--color-${name} is ${hex}, not a #rrggbb color`);
  }
  return hex;
}

/** Return the WCAG relative luminance of a `#rrggbb` color. */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/** Return the WCAG contrast ratio of two colors, from 1 to 21. */
function contrast(first: string, second: string): number {
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return ((lighter ?? 0) + 0.05) / ((darker ?? 0) + 0.05);
}

/** Return the declarations of one tier, from its banner to the next one. */
function tier(number: 1 | 2): string {
  const parts = tokensCss.split(/\/\* -+ Tier \d: /);
  return parts[number] ?? "";
}

describe("contrast", () => {
  it("measures black on white as 21:1 and a color on itself as 1:1", () => {
    expect(contrast("#000000", "#ffffff")).toBeCloseTo(21, 5);
    expect(contrast("#2563eb", "#2563eb")).toBeCloseTo(1, 5);
  });
});

describe("design tokens", () => {
  it.each(TEXT_PAIRS)("keeps %s text readable on %s", (text, background) => {
    expect(contrast(color(text), color(background))).toBeGreaterThanOrEqual(TEXT_MINIMUM);
  });

  it.each(NON_TEXT_PAIRS)("keeps %s marks visible on %s", (mark, background) => {
    expect(contrast(color(mark), color(background))).toBeGreaterThanOrEqual(NON_TEXT_MINIMUM);
  });

  it.each(STATUSES)("gives %s a text, a background and an edge of its own", (status) => {
    const [text, background, border] = ["text", "bg", "border"].map((part) =>
      color(`${status}-${part}`),
    );
    expect(new Set([text, background, border]).size).toBe(3);
  });
});

describe("tiers", () => {
  it("keeps every hex color in the palette", () => {
    expect(tier(1)).toMatch(/#[0-9a-f]{6}/i);
    expect(tier(2)).not.toMatch(/#[0-9a-f]{3,8}\b/i);
  });

  it("sets every color of meaning from the palette", () => {
    for (const [, name = "", value = ""] of tier(2).matchAll(/(--color-[a-z-]+):\s*([^;]+);/g)) {
      if (value.startsWith("rgb(")) {
        continue; // the backdrop and the dialog's shadow are see-through ink
      }
      expect(value, name).toMatch(/^var\(--(palette|color)-[a-z0-9-]+\)$/);
    }
  });

  it("leaves the palette and raw colours out of the components' and pages' classes", () => {
    expect(Object.keys(SOURCES).length).toBeGreaterThan(50);
    for (const [file, source] of Object.entries(SOURCES)) {
      expect(source, file).not.toMatch(
        /\[#[0-9a-f]{3,8}\]|palette-|\b(?:zinc|blue|green|amber|red)-\d{2,3}\b/i,
      );
    }
  });

  it("allows seven sizes of type", () => {
    const sizes = [...tier(1).matchAll(/--size-\d+:\s*(\d+)px/g)].map(([, size]) => size);
    expect(sizes).toHaveLength(7);
    for (const [, value = ""] of tier(2).matchAll(/--text-[a-z0-9]+:\s*([^;]+);/g)) {
      expect(value).toMatch(/^var\(--size-\d+\)$/);
    }
  });
});
