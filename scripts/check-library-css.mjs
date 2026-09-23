#!/usr/bin/env node
/**
 * Post-build guard for the published library stylesheet.
 *
 * `npm run build` emits the library's Tailwind CSS to `dist/ndmspc-ui.css` and
 * `package.json` exposes it as `@ndmspc/ndmspc-ui/styles.css`. Nothing else in
 * this repo renders that file — the demo app has its own Tailwind root — so a
 * broken stylesheet (an `@source` typo, a missing theme token, a Tailwind
 * upgrade that changes the shape of the output) would only surface once a
 * consuming app installed the package.
 *
 * This walks the emitted CSS for the pieces a consumer cannot do without and
 * exits non-zero if any are missing. It is wired as `postbuild` so it runs on
 * every `npm run build`.
 */
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const cssPath = resolve(root, "dist/ndmspc-ui.css");

// Keep in sync with `src/lib/index.css`. Each check is a substring (or RegExp)
// that must match the minified stylesheet. Regexes are used where Tailwind may
// group several selectors into one rule (e.g. `.bg-primary,.bg-primary\/10{…}`).
const checks = [
  ["Tailwind output", "tailwindcss v"],
  ["preflight", "box-sizing:border-box"],
  ["light theme tokens", ":root{--radius:"],
  ["dark theme tokens", ".dark{--background:"],
  ["primary token", "--primary:"],
  ["background token", "--background:"],
  ["popover token", "--popover:"],
  ["accent token", "--accent:"],
  ["utility wired to theme", /\.bg-primary(?:,[^{}]*)?\{background-color:var\(--primary\)\}/],
  ["popover utility wired to theme", /\.bg-popover\{background-color:var\(--popover\)\}/],
  ["opacity-modifier utility", ".bg-muted\\/20{"],
  // The shadcn (Base UI) primitives animate through the `data-open`/`data-closed`
  // variants, which come from `shadcn/tailwind.css`, and the animation utilities
  // themselves from `tw-animate-css`. Missing either makes the dialogs and the
  // tooltip appear instantly with no transition — no error, just no motion.
  ["dialog animation utility", ".data-open\\:animate-in"],
];

let css;
try {
  css = readFileSync(cssPath, "utf-8");
} catch {
  console.error(`[check-css] ${cssPath} is missing — run "npm run build" first.`);
  process.exit(1);
}

const missing = checks.filter(([, matcher]) =>
  matcher instanceof RegExp ? !matcher.test(css) : !css.includes(matcher),
);

if (missing.length > 0) {
  console.error(`[check-css] dist/ndmspc-ui.css is missing ${missing.length} expected piece(s):`);
  for (const [label, matcher] of missing) {
    const expected = matcher instanceof RegExp ? matcher.source : JSON.stringify(matcher);
    console.error(`  - ${label}: looked for ${expected}`);
  }
  console.error("[check-css] the published stylesheet would render incorrectly in consuming apps.");
  process.exit(1);
}

const kb = (Buffer.byteLength(css) / 1024).toFixed(1);
console.log(`[check-css] dist/ndmspc-ui.css ok (${kb} kB, ${checks.length} checks).`);
