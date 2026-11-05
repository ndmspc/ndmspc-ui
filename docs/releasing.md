# Releasing the page

`npm run build` produces the **library** (`dist/`), not a page. The servable page is built
separately:

```bash
npm run build:page        # → page-dist/ (index.html, assets/)
```

The build stamps its version into `VITE_APP_VERSION` (from `package.json`, or from the environment
when a release pipeline sets it). The user menu shows it (`UI v1.4.5`); a dev server shows `UI dev`.

## Published slots

On every tag, `build-page` packages `page-dist/` and uploads it to the Generic Package Registry;
`release-page` attaches it to the GitLab Release. `develop` publishes to a rolling `next` slot.

| Name          | What it serves                                  | Moved by                 |
| ------------- | ----------------------------------------------- | ------------------------ |
| `v1.4.5`      | that tag's page, never overwritten              | the tag's pipeline       |
| `v1.4-stable` | the newest `v1.4.x` page, pre-releases included | every `v1.4.*` tag       |
| `next`        | the newest `develop` build                      | every `develop` pipeline |

```
https://gitlab.com/ndmspc/ndmspc-ui/-/releases/<tag>/downloads/ndmspc-ui-page.tar.gz
https://gitlab.com/api/v4/projects/ndmspc%2Fndmspc-ui/packages/generic/ndmspc-ui-page/<tag>/ndmspc-ui-page.tar.gz
```

`ndmspc`'s CMake consumes the page from `v1.4-stable` first, then the exact tag, then `next`. The
archive extracts to a ready-to-serve web root (`index.html` + `assets/`).

## GitLab Pages

The `pages` job publishes two things under the project's Pages URL:

| Path     | Content                                                               |
| -------- | --------------------------------------------------------------------- |
| `/`      | the demo app (`npm run build:app -- --mode pages --base=$PUBLIC_URL`) |
| `/docs/` | this documentation (`zensical build`)                                 |

The docs job uses the shared `registry.gitlab.com/ndmspc/docs/ndmspc-doc` image; the demo keeps the
Node image.
