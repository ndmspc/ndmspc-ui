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
import { Input } from "../ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "../ui/select";

export interface StlExportDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** The pads that hold a histogram — what the picker offers, with the histogram class each holds. */
  pads: { id: string; label: string; type: string }[];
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

/** Resolution presets: the voxel edge the export fuses the solid on. */
const RESOLUTIONS = [
  { key: "draft", label: "Draft", voxelMm: 1 },
  { key: "normal", label: "Normal", voxelMm: undefined },
  { key: "fine", label: "Fine", voxelMm: 0.25 },
] as const;

type ResolutionKey = (typeof RESOLUTIONS)[number]["key"];

function errorText(error: unknown): string {
  if (error instanceof Error) return error.message;
  return String(error);
}

function sizeText(size: { x: number; y: number; z: number }): string {
  return `${size.x.toFixed(1)} × ${size.y.toFixed(1)} × ${size.z.toFixed(1)} mm`;
}

/** A labelled number field; empty or unparsable input falls back to the current value. */
function NumberField({
  label,
  hint,
  value,
  min,
  max,
  step,
  onChange,
}: {
  label: string;
  hint?: string;
  value: number;
  min: number;
  max: number;
  step: number;
  onChange: (value: number) => void;
}) {
  return (
    <label className="flex items-start gap-2 text-xs">
      <span className="w-32 shrink-0 pt-1.5 text-muted-foreground uppercase">{label}</span>
      <span className="flex min-w-0 flex-col gap-0.5">
        <Input
          type="number"
          min={min}
          max={max}
          step={step}
          // Rounded for display only: a value that went through a float32 (the scene's own storage)
          // would otherwise read back as 0.6000000238418579.
          value={Number(value.toFixed(4))}
          onChange={(event) => {
            const next = Number(event.target.value);
            if (Number.isFinite(next)) onChange(Math.min(Math.max(next, min), max));
          }}
          className="h-8 w-24"
        />
        {hint !== undefined && <span className="text-[10px] text-muted-foreground">{hint}</span>}
      </span>
    </label>
  );
}

/** A checkbox with its label on one line. */
function CheckField({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex items-center gap-2 text-sm">
      <input
        type="checkbox"
        className="accent-primary"
        checked={checked}
        onChange={(event) => onChange(event.target.checked)}
      />
      {label}
    </label>
  );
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
  const pad = pads.find((one) => one.id === selected) ?? pads[0];
  const padId = pad?.id ?? initialPadId;
  const type = pad?.type ?? "";
  const is3d = /^TH3/.test(type);
  const is2d = /^TH2/.test(type);
  const is1d = !is3d && !is2d;

  // The footprint of the print. Two numbers, not one: a histogram that is long and thin (142 bins on
  // one axis, 10 on the other) fitted by its longest side comes out as a sliver, which is why the width
  // and the depth are asked for separately and stretched to fill.
  const [sizeXmm, setSizeXmm] = useState(100);
  const [sizeYmm, setSizeYmm] = useState(100);
  const [resolution, setResolution] = useState<ResolutionKey>("normal");
  const [barFraction, setBarFraction] = useState(0.6);
  const [depthFraction, setDepthFraction] = useState(0.4);
  const [connectorWidthMm, setConnectorWidthMm] = useState(0.8);
  const [edgeWidthMm, setEdgeWidthMm] = useState(0.8);
  const [cage, setCage] = useState(true);
  const [showShape, setShowShape] = useState(false);

  const [plate, setPlate] = useState(false);
  const [fused, setFused] = useState(false);
  const [plateWidthMm, setPlateWidthMm] = useState(100);
  /**
   * Whether the plate's width was chosen here.
   *
   * Off by default, and that is what makes the two model-size fields mean the whole print: the plate
   * follows the model's width unless somebody asks for another, so a 60 mm model does not come out
   * 100 mm wide because of a number nobody typed.
   */
  const [plateWidthOwn, setPlateWidthOwn] = useState(false);
  const [plateThicknessMm, setPlateThicknessMm] = useState(1.5);
  const [mirror, setMirror] = useState(false);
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

    // The footprint drives the model; `maxSizeMm` still caps the height, which follows the bars.
    const options: HistogramExportOptions = {
      maxSizeMm: Math.max(sizeXmm, sizeYmm),
      sizeMm: { x: sizeXmm, y: sizeYmm },
    };
    const voxelMm = RESOLUTIONS.find((one) => one.key === resolution)?.voxelMm;
    if (voxelMm !== undefined) options.voxelMm = voxelMm;
    if (is3d) {
      options.connectorWidthMm = connectorWidthMm;
      options.edgeWidthMm = edgeWidthMm;
      options.cage = cage;
    } else {
      options.barFraction = barFraction;
      if (is1d) options.depthFraction = depthFraction;
    }
    if (plate) {
      options.label = {
        ...content,
        // Only when the user set a width of its own. Left out, the plate takes the model's width, so the
        // printed footprint is the one the two size fields describe.
        ...(plateWidthOwn ? { maxWidthMm: plateWidthMm } : {}),
        plateThicknessMm,
        mirror,
      };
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
    setNote(`${result.triangleCount} triangles · ${sizeText(result.sizeMm)} in total`);
  };

  /** Another pad's model may be a different shape, and the note described the previous file. */
  const choosePad = (next: string) => {
    setSelected(next);
    setNote(null);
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
            {type === "" ? (
              <>Write pad "{padId}" as a binary STL for 3D printing.</>
            ) : (
              <>
                Write pad "{padId}" ({type}) as a binary STL for 3D printing.
              </>
            )}
          </DialogDescription>
        </DialogHeader>

        <div className="flex max-h-[65vh] flex-col gap-3 overflow-y-auto pr-1">
          {pads.length > 0 ? (
            <label className="flex items-center gap-2 text-xs">
              <span className="w-32 shrink-0 text-muted-foreground uppercase">Pad</span>
              <Select
                value={padId}
                onValueChange={(next) => {
                  if (next !== null) choosePad(next);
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
              No pad holds a histogram yet — draw one, then export it here.
            </p>
          )}

          <NumberField
            label="Model width"
            hint="How wide the histogram is printed, in mm (its X axis). The model is stretched to fill it."
            value={sizeXmm}
            min={10}
            max={300}
            step={5}
            onChange={setSizeXmm}
          />

          <NumberField
            label="Model depth"
            hint="How deep, in mm (its Y axis). Height follows the bars, and a label plate is added below the model."
            value={sizeYmm}
            min={10}
            max={300}
            step={5}
            onChange={setSizeYmm}
          />

          <label className="flex items-center gap-2 text-xs">
            <span className="w-32 shrink-0 text-muted-foreground uppercase">Resolution</span>
            <Select
              value={resolution}
              onValueChange={(next) => {
                if (next === "draft" || next === "normal" || next === "fine") setResolution(next);
              }}
            >
              <SelectTrigger aria-label="Resolution" className="h-8 w-52">
                <SelectValue>
                  {(current) =>
                    RESOLUTIONS.find((one) => one.key === current)?.label ?? String(current)
                  }
                </SelectValue>
              </SelectTrigger>
              <SelectContent>
                {RESOLUTIONS.map((one) => (
                  <SelectItem key={one.key} value={one.key} label={one.label}>
                    {one.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </label>

          {type !== "" && (
            <div className="flex flex-col gap-2">
              <button
                type="button"
                className="self-start text-xs text-muted-foreground underline underline-offset-2"
                onClick={() => setShowShape((shown) => !shown)}
              >
                {showShape ? "Hide shape options" : "Shape options"}
              </button>
              {showShape && (
                <div className="flex flex-col gap-2 border-l border-border pl-3">
                  {is3d ? (
                    <>
                      <NumberField
                        label="Connector"
                        hint="Width of the rods between neighbouring bins, in mm."
                        value={connectorWidthMm}
                        min={0.2}
                        max={3}
                        step={0.1}
                        onChange={setConnectorWidthMm}
                      />
                      <CheckField label="Cage around the cube" checked={cage} onChange={setCage} />
                      {cage && (
                        <NumberField
                          label="Cage edge"
                          hint="Width of the open wireframe edges, in mm."
                          value={edgeWidthMm}
                          min={0.2}
                          max={3}
                          step={0.1}
                          onChange={setEdgeWidthMm}
                        />
                      )}
                    </>
                  ) : (
                    <>
                      <NumberField
                        label="Bar height"
                        hint="Tallest bar as a fraction of the footprint."
                        value={barFraction}
                        min={0.05}
                        max={2}
                        step={0.05}
                        onChange={setBarFraction}
                      />
                      {is1d && (
                        <NumberField
                          label="Bar depth"
                          hint="Depth of the bars as a fraction of the width."
                          value={depthFraction}
                          min={0.1}
                          max={1}
                          step={0.05}
                          onChange={setDepthFraction}
                        />
                      )}
                    </>
                  )}
                </div>
              )}
            </div>
          )}

          <CheckField label="Include label plate" checked={plate} onChange={setPlate} />

          {plate && (
            <div className="ml-6 flex flex-col gap-2">
              <CheckField label="Fuse plate with the model" checked={fused} onChange={setFused} />
              <NumberField
                label="Plate width"
                hint={
                  plateWidthOwn
                    ? "Width of the text plate in mm."
                    : "Follows the model's width. Type a number to give it its own."
                }
                value={plateWidthOwn ? plateWidthMm : sizeXmm}
                min={10}
                max={300}
                step={5}
                onChange={(next) => {
                  setPlateWidthOwn(true);
                  setPlateWidthMm(next);
                }}
              />
              <NumberField
                label="Plate thickness"
                hint="Thickness of the plate and the height of the raised text."
                value={plateThicknessMm}
                min={0.6}
                max={6}
                step={0.1}
                onChange={setPlateThicknessMm}
              />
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
              <CheckField label="Mirror text" checked={mirror} onChange={setMirror} />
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
