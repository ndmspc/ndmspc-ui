/**
 * NDMSPC UI — `NdmspcActionDialog`.
 *
 * A modal form a tool asked for through the `payload.dialog` envelope. It renders the envelope's
 * `schema` with the same field renderer the Explorer uses for a tool's input and, on submit, dispatches
 * its `action` (a click-style request) with the form's values merged in — so a tool opens a
 * purpose-built form (a THnSparse's axis picker, say) while the UI stays ignorant of what it is for.
 */
import { Loader2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import type { NdmspcDialog } from "../../dialog/types";
import { failureOf, toolNameOf } from "../../explorer/actions";
import { macroOf } from "../../room/reply";
import { setTourFormValues } from "../../tour/form";
import MacroView from "../common/MacroView";
import SchemaFields from "../../explorer/schemaFields";
import { openToolStep, openRequestOf } from "../../explorer/openToolStep";
import { importBinsOf, MAX_IMPORT_BINS } from "../../common/limits";
import { useWorkArea } from "../common/workArea";
import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import { defaultArguments, messageOf } from "../../tools/schema";
import { cn } from "../../utils";
import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";

/** How long the form settles before its macro is asked for again: a keystroke's worth, not a request each. */
const MACRO_DEBOUNCE_MS = 300;

export interface NdmspcActionDialogProps {
  /** The dialog the room asked for. */
  dialog: NdmspcDialog;
  /** The room session; the submit goes over its one websocket. */
  session: NdmspcRoomSession;
  /**
   * The combination the form belongs to (the parent a step action would attach to), as a form's tree
   * actions carry it. An action outside a combination ignores it.
   */
  path?: string[];
  /** Called to close the dialog: on submit, on cancel, and on Escape. */
  onClose: () => void;
}

export default function NdmspcActionDialog({
  dialog,
  session,
  path = [],
  onClose,
}: NdmspcActionDialogProps) {
  // A dialog may offer several things to do, one per **tab** (the browser's THnSparse picker: project it,
  // or import it to an NGnTree). Each tab carries its own fields and its own submit; a dialog with no tabs
  // is one form, exactly as before. Values are kept per tab, so switching back and forth does not mix them.
  const tabs = dialog.tabs ?? [];
  // A rebuilt dialog says which tab it is for: a refresh leaves the user where they were working.
  const [active, setActive] = useState(() => {
    const index =
      dialog.active === undefined ? -1 : tabs.findIndex((one) => one.label === dialog.active);
    return index > 0 ? index : 0;
  });
  const tab = tabs[active];
  const schema = tab?.schema ?? dialog.schema;
  const action = tab?.action ?? dialog.action;
  // Every tab starts on its own schema's defaults, so switching back and forth keeps what was typed where
  // it was — and so a tab's values are the same object from one render to the next (the macro preview
  // below is asked for when they change, not on every render).
  const [valuesByTab, setValuesByTab] = useState<Record<number, Record<string, unknown>>>(() => {
    const initial: Record<number, Record<string, unknown>> = {};
    for (const [index, one] of tabs.entries()) {
      initial[index] = defaultArguments(one.schema ?? dialog.schema);
    }
    if (tabs.length === 0) initial[0] = defaultArguments(dialog.schema);
    return initial;
  });
  const values = valuesByTab[active] ?? defaultArguments(schema);
  const setValues = (next: Record<string, unknown>) =>
    setValuesByTab((current) => ({ ...current, [active]: next }));

  /**
   * Re-asks the tool for this form when a field marked `refresh` changes — the browser's `#` path order,
   * whose answer is what the folder and its objects are. The values as they will be go with it, so the
   * rebuilt form carries them, and its `revision` makes the client remount on the derived fields. The
   * tab's label names the tab to come back on.
   */
  const refreshAction = dialog.refresh;
  const refresh = (next: Record<string, unknown>) => {
    if (refreshAction === undefined) return;
    void session
      .invoke(toolNameOf(refreshAction.path), {
        ...(refreshAction.payload ?? {}),
        ...next,
        ...(path.length > 0 && refreshAction.root !== true ? { path } : {}),
        ...(tab?.label === undefined ? {} : { tab: tab.label }),
      })
      .catch(() => undefined); // a refresh that fails changes nothing; the form is still usable
  };

  // The form is published for a tour card that waits on it ("pick these four axes, then Next"): the card
  // reads it against what the step requires, and un-greys its button the moment the form is what it asked
  // for. Withdrawn when the dialog closes, so a card never reads a form that is no longer on screen.
  useEffect(() => {
    setTourFormValues(values);
    return () => setTourFormValues(null);
  }, [values]);

  /**
   * The arguments any of this dialog's calls makes: what the action carries, the form's values, and the
   * combination the form belongs to. The **preview** sends the same ones — with `for` naming the form — so
   * it runs against the same session as the run would: a file is open in a session, and a call that does
   * not name it finds no file at all. Held for as long as the form and its place are unchanged, so the
   * preview is asked for when something changes rather than on every render.
   */
  const argsOf = useMemo(
    () =>
      (extra: Record<string, unknown> = {}): Record<string, unknown> => ({
        ...extra,
        ...(action.payload ?? {}),
        ...values,
        // A `root` action starts a combination of its own, so the one this dialog was opened in is left off
        // it (the same rule `dispatchFieldAction` follows).
        ...(path.length > 0 && action.root !== true ? { path } : {}),
      }),
    [action, values, path],
  );
  const workArea = useWorkArea();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // What the form would make, against the most an import may: a form over it is not run, and says so while
  // the user can still change it — rebin an axis, or pick fewer of them. Shown either way, so the limit is
  // read where it applies rather than discovered by being refused. The limit itself is the dialog's own:
  // it starts at the default and the user may raise it here, since they are the one who knows how big an
  // import is being asked for. Nothing is kept — the next dialog starts at the default again.
  const [maxBinsText, setMaxBinsText] = useState(String(MAX_IMPORT_BINS));
  // An emptied or half-typed box is not a limit: the default holds until it is one (see `importBinsOf`).
  const bins = importBinsOf(values, Number.parseInt(maxBinsText, 10));
  const overLimit = bins !== null && bins.over;

  // What the form would run, when the tab names an action that says so: the call the room would make with
  // the values as they stand, asked for after the typing settles and shown before the run. It is a small,
  // hidden action — no node, no session, answered in the time one keystroke takes, so the blocking overlay
  // (which waits 300 ms) never appears. A preview that fails shows nothing: nothing is being run yet.
  const macroAction = tab?.macro ?? dialog.macro;
  // What the macro is about, for the file it saves as: the object's own name — the tab's payload carries it
  // — with anything a file name cannot hold folded to `_`, and what the tab does (`project`, `import`)
  // naming what it is.
  const macroSubject = String((action.payload ?? {})["key"] ?? "import").replace(/[^\w.-]+/g, "_");
  const macroName = `${macroSubject}_${action.path.split("/").pop() ?? "macro"}.C`;
  const [macro, setMacro] = useState("");
  const [macroNote, setMacroNote] = useState("");
  // Whether the macro names its file by the room's URL (default) or by the plain name: remote reads the
  // room's storage wherever it is run, local reads a copy kept beside it. `fileUrls` in the reply says
  // whether the room can do both, so the switch is offered only where it means something.
  const [fileUrl, setFileUrl] = useState(true);
  const [fileUrls, setFileUrls] = useState(false);
  const [previewOpen, setPreviewOpen] = useState(false);
  useEffect(() => {
    // Nothing is asked for while the preview is closed: the button opens the dialog, and the call goes out
    // then — with the form as it stands at that moment, which is the point of previewing it.
    if (!previewOpen) return;
    // Asked for once the form settles, and cleared the same way when the tab being shown has no preview:
    // the macro of the tab beside it would be a lie. Both are the timer's business, never the effect's own,
    // so nothing is set while React is still working out what changed.
    const timer = window.setTimeout(() => {
      if (macroAction === undefined || macroAction === "") {
        setMacro("");
        setMacroNote("");
        return;
      }
      // `for` names the form being previewed — the tab's own action — because what makes a macro is the
      // tab's, not the preview's: the action derives the same values the run would. Everything else is what
      // the run would send, combination path included, so the preview sees the same session and file.
      void session
        .invoke(toolNameOf(macroAction), argsOf({ for: action.path, fileUrl }))
        .then((reply) => {
          const text = macroOf(reply);
          setMacro(text);
          // A preview that came back empty says **why**, rather than leaving the block looking stuck: a
          // refusal is a reason this form cannot be previewed yet, not a dialog with nothing to say.
          setMacroNote(text === "" ? failureOf(reply) : "");
          setFileUrls(
            reply !== null &&
              typeof reply === "object" &&
              (reply as Record<string, unknown>)["fileUrls"] === true,
          );
        })
        .catch((reason) => {
          setMacro("");
          setMacroNote(messageOf(reason));
          setFileUrls(false);
        });
    }, MACRO_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
  }, [macroAction, argsOf, action.path, session, previewOpen, fileUrl]);

  /**
   * The macro saved as a file: what is shown is what is written, named after the object it is about, so it
   * can be run as it stands (`root -l -b -q hsparse_import.C`) rather than retyped.
   */
  const downloadMacro = () => {
    const url = URL.createObjectURL(new Blob([macro], { type: "text/x-c++src" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = macroName;
    link.click();
    URL.revokeObjectURL(url);
  };

  const submit = async () => {
    setBusy(true);
    setError("");
    const args: Record<string, unknown> = { method: action.method ?? "POST", ...argsOf() };
    // An action of unknown length says so, and the wait for it is what must give way. Read here rather than
    // at the call: the React compiler cannot take a conditional inside a `try` (a "value block").
    const wait = action.timeoutMs === undefined ? {} : { timeoutMs: action.timeoutMs };

    // Only the wait is inside the `try`: the compiler cannot take a conditional, a logical or an optional
    // chain within one, and everything the reply is read with is made of those. What the run did is read
    // after it, where a refusal and a step to open are ordinary values.
    let reply: unknown;
    try {
      reply = await session.invoke(toolNameOf(action.path), args, wait);
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
      return;
    }

    const failure = failureOf(reply);
    if (failure !== "") {
      // A refusal keeps the form up with its reason, so the choice can be corrected and re-run.
      setError(failure);
      setBusy(false);
      return;
    }
    // A run may hand the user somewhere else — an import that writes a file to open in another tool: the
    // reply names the step (`payload.open`) and the pane opens it (`openToolStep`), which is server work the
    // client is the only one able to follow up. A step the reply **labels** is not taken here at all: the
    // session raises it as a notice the user can act on, with the file the run wrote (see `runOfferOf`), so
    // the dialog is done either way.
    const open = openRequestOf(reply);
    if (open !== null && open.label === undefined) {
      void openToolStep(session, {
        type: "http",
        method: "POST",
        path: open.action,
        ...(open.params === undefined ? {} : { payload: open.params }),
      });
    }
    onClose();
  };

  const submitLabel =
    tab?.submit ??
    (typeof dialog.options?.["submit"] === "string" ? (dialog.options["submit"] as string) : "Run");

  return (
    <>
      <Dialog
        open
        onOpenChange={(next) => {
          if (!next && !busy) onClose();
        }}
      >
        <DialogContent
          className="sm:max-w-[min(48rem,calc(100%-2rem))]"
          // A tour can point at the dialog as a whole (a step's `show: "dialog"`); the field anchors inside
          // it (`field:<name>`) let a step point at one argument instead.
          data-tour="action-dialog"
          // Inside a work area the dialog belongs over the panes it is about, not over the window: it is
          // portalled into that box and covers only it (see workArea.ts).
          {...(workArea === null ? {} : { container: workArea, scoped: true })}
        >
          <DialogHeader className="shrink-0">
            <DialogTitle className="text-sm font-bold uppercase">
              {dialog.title ?? "Action"}
            </DialogTitle>
          </DialogHeader>

          <div className="min-h-0 flex-1 overflow-auto py-1">
            {/* The tabs, when the dialog offers more than one thing to do: a strip of the same small,
              muted controls the fields wear, with the active one picked out. One tab needs none. */}
            {tabs.length < 2 ? null : (
              <div className="mb-2 flex items-center gap-1" data-tour="dialog-tabs">
                {tabs.map((one, index) => (
                  <button
                    key={one.label}
                    type="button"
                    disabled={busy}
                    onClick={() => setActive(index)}
                    data-tour={`dialog-tab:${index}`}
                    className={cn(
                      "rounded-sm px-2 py-0.5 text-[10px] font-medium tracking-wide uppercase transition-colors disabled:opacity-50",
                      index === active
                        ? "bg-primary/15 text-primary"
                        : "text-muted-foreground hover:bg-muted/50",
                    )}
                  >
                    {one.label}
                  </button>
                ))}
              </div>
            )}
            <SchemaFields
              schema={schema}
              values={values}
              onChange={setValues}
              onRefresh={refresh}
              disabled={busy}
              onBadge={(badge) => void openToolStep(session, badge.action)}
            />
          </div>

          {bins === null ? null : (
            <div
              className={cn(
                "flex items-center gap-2 text-[11px]",
                bins.over
                  ? "rounded-sm border border-destructive/40 bg-destructive/5 px-2 py-1.5 text-destructive"
                  : "text-muted-foreground",
              )}
              data-tour="dialog-bins"
            >
              <span className="min-w-0 flex-1">{bins.message}</span>
              {/* The limit is the dialog's own and the user may raise it here: whether an import that size is
                wanted is theirs to decide, and the box is the whole of the record. */}
              <label className="flex shrink-0 items-center gap-1">
                <span className="tracking-wide uppercase">Limit</span>
                <Input
                  type="number"
                  min={1}
                  step={1000}
                  disabled={busy}
                  value={maxBinsText}
                  onChange={(event) => setMaxBinsText(event.target.value)}
                  className="h-6 w-20 px-1 py-0 text-right text-[11px]"
                  data-tour="dialog-bins-limit"
                />
              </label>
            </div>
          )}

          {macroAction === undefined ? null : (
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-6 self-start px-1.5 text-[11px]"
              onClick={() => setPreviewOpen(true)}
              data-tour="dialog-preview"
            >
              Preview the macro
            </Button>
          )}

          {error === "" ? null : <p className="text-[11px] text-destructive">{error}</p>}

          <DialogFooter className="shrink-0">
            <Button
              type="button"
              size="sm"
              disabled={busy || overLimit}
              onClick={() => void submit()}
              data-tour="dialog-submit"
            >
              {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
              {submitLabel}
            </Button>
            <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onClose}>
              Cancel
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* The macro, in a dialog of its own: read it whole, copy it, and keep it out of the way of the form
          it describes. It is coloured like any other code the app shows (see `CodeBlock`), and it is asked
          for while this is open — the form may have moved on since the last look. */}
      {previewOpen ? (
        <Dialog open onOpenChange={(next) => setPreviewOpen(next)}>
          <DialogContent
            className="sm:max-w-3xl"
            data-tour="dialog-macro"
            {...(workArea === null ? {} : { container: workArea, scoped: true })}
          >
            <DialogHeader>
              <DialogTitle className="text-sm font-bold uppercase">Macro</DialogTitle>
            </DialogHeader>
            <MacroView
              code={macro}
              note={macroNote === "" ? "(waiting for the room…)" : `(no preview: ${macroNote})`}
              onDownload={macro === "" ? undefined : downloadMacro}
              downloadLabel={`Download ${macroName}`}
              className="max-h-[60vh] rounded-sm border border-border bg-muted/30 p-2"
              wrap
              fileUrl={fileUrl}
              onFileUrlChange={fileUrls ? setFileUrl : undefined}
            />
          </DialogContent>
        </Dialog>
      ) : null}
    </>
  );
}
