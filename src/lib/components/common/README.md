# common/

Generic, reusable building blocks, shared across the library's features:

- `JsonTree` — a collapsible, type-coloured JSON viewer.
- `InlineMarkdown` + `markdown` — render a short string's inline markdown (links, `**bold**`,
  `*italic*`, `` `code` ``) to React nodes; the parser is pure and unit-tested.
- `userParts` + `profile` — a signed-in user's avatar and ticker, and the profile/role/expiry helpers.
- `workArea` — the React context that lets a dialog portal into a view's own box.

They are **not** tied to any one NDMSPC feature (each is used by two or more), and they are **internal**:
like `components/ui/`, none is part of the package's public surface (`src/lib/index.ts`). Import one by
its own path (`../common/JsonTree`); there is no barrel here.
