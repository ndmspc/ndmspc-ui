/**
 * NDMSPC UI — a date and a time picked in a popover.
 *
 * A `datetime-local` box is a date and a time in one control and reads as neither, so this is the
 * shadcn-style shape instead: a button showing what is picked, and a popover holding a **calendar** for
 * the date beside a **clock** for the time. The value stays the `YYYY-MM-DDTHH:MM` string a tool reads.
 *
 * Choosing a day keeps the time, choosing a time keeps the day (today/midnight when the other half is
 * empty), and a click inside the popover does not close it, so both halves are set in one visit. The
 * arithmetic behind the grid lives in `./datetime` — this file only draws it.
 */
import { CalendarDays, X } from "lucide-react";
import { useState } from "react";

import { Input } from "../components/ui/input";
import { Popover, PopoverContent, PopoverTrigger } from "../components/ui/popover";
import { cn } from "../utils";
import {
  datePart,
  displayDateTime,
  monthCells,
  monthLabel,
  monthOf,
  nowValue,
  shiftMonth,
  timePart,
  today,
  withDate,
  withTime,
} from "./datetime";

const TRIGGER_CLASS =
  "flex h-7 w-full min-w-0 items-center gap-1 rounded-sm bg-muted/30 px-2 text-left text-[10px] text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring/50 disabled:opacity-50";
const CONTROL_CLASS =
  "h-6 w-full rounded-sm border-none bg-muted/40 px-1.5 text-[10px] text-foreground outline-none focus-visible:ring-1 focus-visible:ring-ring/50 disabled:opacity-50";
const DAY_CLASS = "h-6 w-6 rounded text-[10px] transition-colors disabled:opacity-50";
const WEEKDAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

export interface DateTimeInputProps {
  /** The whole value, `YYYY-MM-DDTHH:MM` (either half may be missing). */
  value: string;
  disabled?: boolean;
  /** Said in the accessible name, e.g. "From". */
  label: string;
  onChange: (value: string) => void;
  className?: string;
}

export default function DateTimeInput({
  value,
  disabled = false,
  label,
  onChange,
  className,
}: DateTimeInputProps) {
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(() => monthOf(value));

  const date = datePart(value);
  const shown = displayDateTime(value);
  const current = today();

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        // Opening on the month the value is in, not on whichever month was browsed last time.
        if (next) setMonth(monthOf(value));
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          aria-label={label}
          title={shown || label}
          className={cn(TRIGGER_CLASS, className)}
        >
          <CalendarDays className="h-3 w-3 shrink-0 text-muted-foreground" />
          <span className={cn("min-w-0 truncate", shown === "" && "text-muted-foreground")}>
            {shown === "" ? "pick a date and time" : shown}
          </span>
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[14.5rem] p-1.5">
        <div className="flex items-center justify-between">
          <button
            type="button"
            aria-label="Previous month"
            className="h-5 w-5 rounded text-[11px] text-muted-foreground hover:bg-muted"
            onClick={() => setMonth(shiftMonth(month, -1))}
          >
            ‹
          </button>
          <span className="text-[10px] font-medium tracking-tight">{monthLabel(month)}</span>
          <button
            type="button"
            aria-label="Next month"
            className="h-5 w-5 rounded text-[11px] text-muted-foreground hover:bg-muted"
            onClick={() => setMonth(shiftMonth(month, 1))}
          >
            ›
          </button>
        </div>
        <div className="mt-1 grid grid-cols-7 gap-0.5 text-center text-[9px] text-muted-foreground">
          {WEEKDAYS.map((weekday) => (
            <span key={weekday}>{weekday}</span>
          ))}
        </div>
        <div className="mt-0.5 grid grid-cols-7 justify-items-center gap-0.5">
          {monthCells(month).map((cell, index) => {
            if (cell === null) return <span key={`blank-${index}`} className="h-6 w-6" />;
            return (
              <button
                key={cell}
                type="button"
                aria-pressed={cell === date}
                className={cn(
                  DAY_CLASS,
                  cell === date
                    ? "bg-primary text-primary-foreground"
                    : cell === current
                      ? "border border-primary/40 text-primary hover:bg-muted"
                      : "text-foreground/90 hover:bg-muted",
                )}
                onClick={() => onChange(withDate(value, cell))}
              >
                {Number(cell.slice(8))}
              </button>
            );
          })}
        </div>
        <div className="mt-1 flex items-center gap-1 border-t border-border/40 pt-1">
          <Input
            type="time"
            value={timePart(value) || "00:00"}
            disabled={disabled}
            aria-label={`${label} time`}
            className={CONTROL_CLASS}
            onChange={(event) => onChange(withTime(value, event.target.value))}
          />
          <button
            type="button"
            className="h-6 shrink-0 rounded px-1.5 text-[9px] text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => onChange(nowValue())}
          >
            now
          </button>
          <button
            type="button"
            aria-label={`Clear ${label}`}
            className="flex h-6 w-6 shrink-0 items-center justify-center rounded text-muted-foreground hover:bg-muted hover:text-foreground"
            onClick={() => onChange("")}
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
