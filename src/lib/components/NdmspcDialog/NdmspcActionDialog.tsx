/**
 * NDMSPC UI — `NdmspcActionDialog`.
 *
 * A modal form a tool asked for through the `payload.dialog` envelope. It renders the envelope's
 * `schema` with the same field renderer the Explorer uses for a tool's input and, on submit, dispatches
 * its `action` (a click-style request) with the form's values merged in — so a tool opens a
 * purpose-built form (a THnSparse's axis picker, say) while the UI stays ignorant of what it is for.
 */
import { Loader2 } from "lucide-react";
import { useState } from "react";

import type { NdmspcDialog } from "../../dialog/types";
import { failureOf, toolNameOf } from "../../explorer/actions";
import SchemaFields from "../../explorer/schemaFields";
import { useWorkArea } from "../common/workArea";
import type { NdmspcRoomSession } from "../../room/NdmspcRoomSession";
import { defaultArguments, messageOf } from "../../tools/schema";
import { Button } from "../ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "../ui/dialog";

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
  const [values, setValues] = useState<Record<string, unknown>>(() =>
    defaultArguments(dialog.schema),
  );
  const workArea = useWorkArea();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const submit = async () => {
    setBusy(true);
    setError("");
    const action = dialog.action;
    const args: Record<string, unknown> = {
      method: action.method ?? "POST",
      ...(action.payload ?? {}),
      ...values,
    };
    if (path.length > 0) args["path"] = path;
    try {
      const reply = await session.invoke(toolNameOf(action.path), args);
      const failure = failureOf(reply);
      if (failure !== "") {
        // A refusal keeps the form up with its reason, so the choice can be corrected and re-run.
        setError(failure);
        setBusy(false);
        return;
      }
      onClose();
    } catch (reason) {
      setError(messageOf(reason));
      setBusy(false);
    }
  };

  const submitLabel =
    typeof dialog.options?.["submit"] === "string" ? (dialog.options["submit"] as string) : "Run";

  return (
    <Dialog
      open
      onOpenChange={(next) => {
        if (!next && !busy) onClose();
      }}
    >
      <DialogContent
        className="sm:max-w-3xl"
        // A tour can point at the dialog as a whole (a step's `show: "dialog"`); the field anchors inside
        // it (`field:<name>`) let a step point at one argument instead.
        data-tour="action-dialog"
        // Inside a work area the dialog belongs over the panes it is about, not over the window: it is
        // portalled into that box and covers only it (see workArea.ts).
        {...(workArea === null ? {} : { container: workArea, scoped: true })}
      >
        <DialogHeader>
          <DialogTitle className="text-sm font-bold uppercase">
            {dialog.title ?? "Action"}
          </DialogTitle>
        </DialogHeader>

        <div className="max-h-[60vh] overflow-auto py-1">
          <SchemaFields
            schema={dialog.schema}
            values={values}
            onChange={setValues}
            disabled={busy}
          />
        </div>

        {error === "" ? null : <p className="text-[11px] text-destructive">{error}</p>}

        <DialogFooter>
          <Button type="button" size="sm" disabled={busy} onClick={() => void submit()}>
            {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : null}
            {submitLabel}
          </Button>
          <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={onClose}>
            Cancel
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
