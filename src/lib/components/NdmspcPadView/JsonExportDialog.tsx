import { useState } from "react";

import { Download } from "lucide-react";

import { downloadBinary } from "../NdmspcRooms/format";
import { Button } from "../ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";

export interface JsonExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The pads that hold an object — what the picker offers, each with the object the scene was given. */
  pads: { id: string; label: string; json?: string; jsonName?: string }[];
  /** The pad the dialog starts on (the 3D scene's own). */
  padId: string;
}

/**
 * Writes the object a pad's 3D scene holds as JSON — the **nested** payload when the server sent one,
 * else the ROOT object. There is nothing to configure: the pad is the whole form.
 */
export default function JsonExportDialog({
  open,
  onOpenChange,
  pads,
  padId: initialPadId,
}: JsonExportDialogProps) {
  // Kept in state so the choice survives while the dialog stays mounted. A pad that goes away falls back
  // to the first one offered: a select pointing at a value not among its items would render blank.
  const [selected, setSelected] = useState(initialPadId);
  const pad = pads.find((one) => one.id === selected) ?? pads[0];
  const padId = pad?.id ?? initialPadId;
  const [note, setNote] = useState<string | null>(null);

  const download = () => {
    if (pad?.json === undefined) {
      setNote("This pad has nothing to write as JSON.");
      return;
    }
    const name = pad.jsonName ?? `${padId}.json`;
    downloadBinary(name, new TextEncoder().encode(pad.json), "application/json");
    setNote(`${name} · ${Math.max(1, Math.round(pad.json.length / 1024))} kB of JSON`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Export JSON</DialogTitle>
          <DialogDescription>
            The object the 3D scene holds for the pad — its nested payload when the server sent one.
          </DialogDescription>
        </DialogHeader>

        {pads.length > 0 ? (
          <label className="flex items-center gap-2 text-xs">
            <span className="w-32 shrink-0 text-muted-foreground uppercase">Pad</span>
            <Select
              value={padId}
              onValueChange={(next) => {
                if (next === null) return;
                setSelected(next);
                setNote(null);
              }}
            >
              <SelectTrigger aria-label="Pad" className="h-8 w-52">
                <SelectValue>
                  {(current) => pads.find((one) => one.id === current)?.label ?? String(current)}
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {pads.map((one) => (
                  <SelectItem key={one.id} value={one.id} label={one.label}>
                    {one.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>
        ) : (
          <p className="text-xs text-muted-foreground">
            No pad holds an object yet — draw one, then export it here.
          </p>
        )}

        {note !== null && <p className="text-xs text-muted-foreground">{note}</p>}

        <DialogFooter>
          <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
            Close
          </Button>
          <Button type="button" disabled={pad?.json === undefined} onClick={download}>
            <Download />
            Download JSON
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
