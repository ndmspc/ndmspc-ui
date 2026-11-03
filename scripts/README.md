# Scripts

## check-library-css.mjs

Post-build guard for the published library stylesheet. `npm run build` emits the
library's Tailwind CSS to `dist/ndmspc-ui.css` (exposed as
`@ndmspc/ndmspc-ui/styles.css`); this walks the emitted file for the pieces a
consumer cannot do without and exits non-zero if any are missing.

It is wired as the `postbuild` script, so it runs on every `npm run build`. Run it
on its own with:

```bash
npm run check:css
```
