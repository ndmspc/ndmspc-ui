/**
 * NDMSPC UI — `MacroView`.
 *
 * A macro as it is meant to be handed over: coloured (see `CodeBlock`), copyable, and — when the caller
 * has a name for it — downloadable. The **frame** is the caller's: the run dialog fills its pane with it,
 * a tool's dialog shows it in a modal of its own. What is shared is the code and what one does with it.
 */
import { type ReactNode, useEffect, useState } from "react";

import { cn } from "../../utils";
import { Button } from "../ui/button";
import { Switch } from "../ui/switch";
import CodeBlock from "./CodeBlock";

/** How long "Copied" reads on the button before it reads "Copy" again. */
const COPIED_NOTICE_MS = 1500;

export interface MacroViewProps {
  /** The macro itself; empty means there is none to show yet (see `note`). */
  code: string;
  /** What stands in for the code while there is none: a wait, a refusal, an older room's answer. */
  note?: string;
  /** Saves the macro; without one, the button is offered disabled (see `downloadHint`). */
  onDownload?: () => void;
  /** What the download button reads; `Download` when absent. */
  downloadLabel?: string;
  /**
   * Why it cannot be downloaded, shown as the button's hint — a room whose image predates the export, say.
   * Given, the button is offered even when there is nothing to save, so the reason can be read.
   */
  downloadHint?: string;
  /** How the code area is sized by the caller's frame (height, padding). */
  className?: string;
  /** Wrap long lines rather than scrolling sideways, for narrow frames (a dialog, a phone pane). */
  wrap?: boolean;
  /**
   * Whether the macro names a stored file by its room URL (`true`, the default) or by its plain name.
   * Only given when the room can do both — `fileUrls` in the reply — so the switch is offered where
   * it means something and nowhere else.
   */
  fileUrl?: boolean;
  /** Flips {@link fileUrl}; given, the switch is shown. */
  onFileUrlChange?: (fileUrl: boolean) => void;
  /**
   * How much of the macro to show: **simple** is what the room wrote, one line per step; **full** adds a
   * null check after every pointer a step declares, so a run that cannot get an object says so and stops
   * instead of failing inside the next call. Computed from the text (see `withGuards`), so it needs
   * nothing from the room and is always offered when {@link onViewChange} is given.
   */
  view?: "simple" | "full";
  /** Flips {@link view}; given, the switch is shown. */
  onViewChange?: (view: "simple" | "full") => void;
  /**
   * What goes at the start of the action row — the file's name, say — so the switch and the buttons read
   * as that row's **toolbar** rather than as a footer under the code. Without it they sit under the code.
   */
  toolbarLeading?: ReactNode;
}

/**
 * One two-ended setting, as a switch with a label at each end.
 *
 * A switch rather than two buttons because the two are the ends of *one* thing, and the labels say which
 * end it is on — so the state reads without having to try it. The inactive end is dimmed.
 */
function SwitchSetting({
  off,
  on,
  checked,
  onChange,
  label,
  title,
}: {
  off: string;
  on: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  title: string;
}) {
  return (
    <div className="flex shrink-0 items-center gap-1.5" title={title}>
      <span
        className={cn(
          "text-[10px] transition-colors",
          checked ? "text-muted-foreground" : "text-foreground",
        )}
      >
        {off}
      </span>
      <Switch checked={checked} onCheckedChange={onChange} aria-label={label} />
      <span
        className={cn(
          "text-[10px] transition-colors",
          checked ? "text-foreground" : "text-muted-foreground",
        )}
      >
        {on}
      </span>
    </div>
  );
}

export default function MacroView({
  code,
  note,
  onDownload,
  downloadLabel,
  downloadHint,
  className,
  wrap = false,
  fileUrl = true,
  onFileUrlChange,
  view = "simple",
  onViewChange,
  toolbarLeading,
}: MacroViewProps) {
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(false), COPIED_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  const copy = () => {
    void navigator.clipboard?.writeText(code).then(
      () => setCopied(true),
      // A link that may not use the clipboard leaves the text on screen to copy by hand.
      () => undefined,
    );
  };

  // The file a macro names: the room's own copy (read over its URL, so it works wherever the macro is
  // run), or a local one kept beside the macro.
  const fileSwitch =
    onFileUrlChange === undefined ? null : (
      <div data-tour="macro-file-url">
        <SwitchSetting
          off="Local"
          on="Server"
          checked={fileUrl}
          onChange={onFileUrlChange}
          label="Read the file from the server"
          title="Read the file from the server, or from a local copy kept beside the macro"
        />
      </div>
    );

  // How much of it to show: the room's own lines, or those plus a null check after every pointer.
  const viewSwitch =
    onViewChange === undefined ? null : (
      <div data-tour="macro-view">
        <SwitchSetting
          off="Simple"
          on="Full"
          checked={view === "full"}
          onChange={(checked) => onViewChange(checked ? "full" : "simple")}
          label="Check every pointer before using it"
          title="Show the macro as the room wrote it, or with a null check after every pointer"
        />
      </div>
    );

  const buttons = (
    <>
      <Button
        type="button"
        size="sm"
        variant="outline"
        className="h-6 shrink-0 px-2 text-[10px]"
        disabled={code === ""}
        onClick={copy}
        data-tour="macro-copy"
      >
        {copied ? "Copied" : "Copy"}
      </Button>
      {onDownload === undefined && downloadHint === undefined ? null : (
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="h-6 shrink-0 px-2 text-[10px]"
          disabled={code === "" || onDownload === undefined}
          onClick={onDownload}
          title={downloadHint}
          data-tour="macro-download"
        >
          {downloadLabel ?? "Download"}
        </Button>
      )}
    </>
  );

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col">
      {toolbarLeading === undefined ? null : (
        // A row of its own, with everything the caller wants named on the left and what one does with the
        // macro on the right: the pane's header and its controls, rather than a footer under the code.
        <div
          className="flex shrink-0 items-center gap-2 border-b border-border/40 px-2 py-1.5"
          data-tour="macro-toolbar"
        >
          {toolbarLeading}
          <div className="ml-auto flex shrink-0 items-center gap-2">
            {fileSwitch}
            {viewSwitch}
            {buttons}
          </div>
        </div>
      )}
      <div className={cn("min-h-0 min-w-0 flex-1 overflow-auto", className)}>
        {code === "" ? (
          <p className="text-[11px] text-muted-foreground">{note ?? ""}</p>
        ) : (
          <CodeBlock code={code} wrap={wrap} />
        )}
      </div>
      {toolbarLeading === undefined ? (
        <div className="flex shrink-0 flex-wrap items-center justify-end gap-2 pt-2">
          {fileSwitch === null && viewSwitch === null ? null : (
            <div className="mr-auto flex flex-wrap items-center gap-2">
              {fileSwitch}
              {viewSwitch}
            </div>
          )}
          {buttons}
        </div>
      ) : null}
    </div>
  );
}
