import { useState } from "react";

import type { HistogramExportOptions, HistogramExportResult } from "@ndmspc/ndmvr";
import { exportHistogramStl } from "@ndmspc/ndmvr";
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

export interface StlExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The pads that hold a histogram — what the picker offers. */
  pads: { id: string; label: string }[];
  /** The pad the dialog starts on (the 3D scene's own). */
  padId: string;
}

const CONTENT_OPTIONS = [
  { key: "title", label: "Title" },
  { key: "name", label: "Name" },
  { key: "type", label: "Type" },
  { key: "axes", label: "Axes" },
  { key: "stats", label: "Entries" },
] as const;

type ContentKey = (typeof CONTENT_OPTIONS)[number]["key"];

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function sizeText(result: { sizeMm: { x: number; y: number; z: number } }): string {
  return `${result.sizeMm.x.toFixed(1)} × ${result.sizeMm.y.toFixed(1)} × ${result.sizeMm.z.toFixed(1)} mm`;
}

export default function StlExportDialog({
  open,
  onOpenChange,
  pads,
  padId: initialPadId,
}: StlExportDialogProps) {
  // Kept in state so the choice survives while the dialog stays mounted, like the other options. A pad
  // that goes away (cleared while the dialog was open) falls back to the first one offered: a select
  // pointing at a value that is not among its items would render blank.
  const [selected, setSelected] = useState(initialPadId);
  const padId = pads.some((pad) => pad.id === selected) ? selected : (pads[0]?.id ?? initialPadId);
  const [sizeMm, setSizeMm] = useState(100);
  const [plate, setPlate] = useState(false);
  const [fused, setFused] = useState(false);
  const [content, setContent] = useState<Record<ContentKey, boolean>>({
    title: true,
    name: true,
    type: true,
    axes: true,
    stats: true,
  });
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  const download = async () => {
    setBusy(true);
    setNote("Preparing…");
    // Let the button paint before the (synchronous, seconds-long) export blocks the thread.
    await new Promise((resolve) => setTimeout(resolve, 0));

    const options: HistogramExportOptions = { maxSizeMm: sizeMm };
    if (plate) {
      options.label = content;
      options.labelFused = fused;
    }

    let result: HistogramExportResult | null = null;
    let failure: string | null = null;
    try {
      result = exportHistogramStl(padId, options);
    } catch (error) {
      failure = errorText(error);
    }

    setBusy(false);
    if (failure !== null) {
      setNote(failure);
      return;
    }
    if (result === null || !result.ok) {
      setNote(result === null ? `Pad "${padId}" was not exported` : result.reason);
      return;
    }

    downloadBinary(result.fileName, result.bytes, "model/stl");
    setNote(`${result.triangleCount} triangles · ${sizeText(result)}`);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        if (!busy) onOpenChange(next);
      }}
    >
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Export STL</DialogTitle>
          <DialogDescription>
            Writes pad "{padId}" as a binary STL for 3D printing.
          </DialogDescription>
        </DialogHeader>

        <div className="flex flex-col gap-3">
          {pads.length > 1 && (
            <label className="flex items-center gap-2 text-xs">
              <span className="w-24 text-muted-foreground uppercase">Pad</span>
              <Select
                value={padId}
                onValueChange={(next) => {
                  if (next === null) return;
                  setSelected(next);
                  // The note describes the previous pad's file; it does not apply to this one.
                  setNote(null);
                }}
              >
                <SelectTrigger aria-label="Pad" className="h-8 w-44">
                  <SelectValue>
                    {(current) => pads.find((pad) => pad.id === current)?.label ?? String(current)}
                  </SelectValue>
                </SelectTrigger>
                <SelectContent>
                  {pads.map((pad) => (
                    <SelectItem key={pad.id} value={pad.id} label={pad.label}>
                      {pad.label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </label>
          )}

          <label className="flex items-center gap-2 text-xs">
            <span className="w-24 text-muted-foreground uppercase">Size (mm)</span>
            <input
              type="number"
              min={10}
              max={300}
              value={sizeMm}
              onChange={(event) => setSizeMm(Number(event.target.value) || 100)}
              className="h-8 w-24 rounded-lg border border-input bg-transparent px-2.5 text-sm outline-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50"
            />
          </label>

          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="accent-primary"
              checked={plate}
              onChange={(event) => setPlate(event.target.checked)}
            />
            Include label plate
          </label>

          {plate && (
            <div className="ml-6 flex flex-col gap-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  className="accent-primary"
                  checked={fused}
                  onChange={(event) => setFused(event.target.checked)}
                />
                Fuse plate with the model
              </label>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                {CONTENT_OPTIONS.map((option) => (
                  <label key={option.key} className="flex items-center gap-2 text-xs">
                    <input
                      type="checkbox"
                      className="accent-primary"
                      checked={content[option.key]}
                      onChange={(event) =>
                        setContent((current) => ({
                          ...current,
                          [option.key]: event.target.checked,
                        }))
                      }
                    />
                    {option.label}
                  </label>
                ))}
              </div>
            </div>
          )}

          {note !== null && <p className="text-xs text-muted-foreground">{note}</p>}
        </div>

        <DialogFooter>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onOpenChange(false)}
          >
            Close
          </Button>
          <Button type="button" disabled={busy} onClick={() => void download()}>
            <Download />
            {busy ? "Preparing…" : "Download STL"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
