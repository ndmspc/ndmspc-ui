/**
 * NDMSPC UI — the `named` renderer (registered in `./index`).
 *
 * Draws a `TNamed`: it has a name and a title but nothing jsroot can paint, so the pad shows the two
 * strings, left aligned, as `name: …` and `title: …`. When the title is itself a JSON document the
 * title is shown with the JSON tree instead of as one long line. Claimed by its **shape** rather than
 * its `kind`, because a room names every drawn object `jsroot`; see `findRenderer`.
 */
import JsonRenderer from "./JsonRenderer";
import { jsonValueOf, namedOf } from "./named";
import type { NdmspcRendererProps } from "./index";

export default function NamedRenderer({ object }: NdmspcRendererProps) {
  const named = namedOf(object.value);
  const type = named?.type ?? "TNamed";
  const name = named?.name ?? "";
  const title = named?.title ?? "";
  const titleJson = title === "" ? null : jsonValueOf(title);

  return (
    <div className="flex h-full w-full flex-col items-start gap-1 overflow-auto p-2 text-left">
      <p className="text-[10px] uppercase text-muted-foreground">{type}</p>
      <p className="text-xs break-words text-foreground">
        <span className="text-muted-foreground">name: </span>
        {name === "" ? "—" : name}
      </p>
      {titleJson !== null ? (
        <div className="flex min-h-0 w-full flex-1 flex-col gap-1">
          <p className="text-xs text-foreground">
            <span className="text-muted-foreground">title: </span>
          </p>
          <div className="min-h-0 w-full flex-1">
            <JsonRenderer object={{ ...object, value: titleJson }} />
          </div>
        </div>
      ) : (
        <p className="text-xs break-words text-foreground">
          <span className="text-muted-foreground">title: </span>
          {title === "" ? "—" : title}
        </p>
      )}
    </div>
  );
}
