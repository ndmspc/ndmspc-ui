/**
 * NDMSPC UI — a room's server log line, split so its severity can be coloured.
 *
 * The server writes `<timestamp> [LEVEL] message` (see `NLogger`), where the level is one of TRACE,
 * DEBUG, INFO, WARN, ERROR, FATAL — with a digit suffix for the finer grades (`INFO2`, `ERROR4`). The
 * Logs dialog colours the **whole line** by that severity, so a block of output reads as one thing and
 * the trouble stands out from the chatter.
 */

/** The severity a line was written at, or "" when it carries none (a line from something else). */
export type NdmspcServerLogLevel = "trace" | "debug" | "info" | "warn" | "error" | "fatal" | "";

/**
 * The grades a reader can filter by, quietest first — the order the logger itself ranks them in, so
 * "and above" is a plain comparison.
 */
export const NDMSPC_SEVERITIES = ["trace", "debug", "info", "warn", "error", "fatal"] as const;

/** One of those grades (i.e. not the "" a line may carry). */
export type NdmspcSeverity = (typeof NDMSPC_SEVERITIES)[number];

/** How a grade is written in the log and read in a menu. */
export const NDMSPC_SEVERITY_LABEL: Record<NdmspcSeverity, string> = {
  trace: "TRACE",
  debug: "DEBUG",
  info: "INFO",
  warn: "WARN",
  error: "ERROR",
  fatal: "FATAL",
};

/**
 * What a reader can filter the log by: every grade, plus `all` for "no filter".
 *
 * A *minimum* rather than a set of ticks: what one wants from a log is "warnings and worse", and one
 * choice says that where several ticks would have to be kept in step.
 */
export type NdmspcSeverityFilter = "all" | NdmspcSeverity;

/**
 * The filter's choices, quietest first. Each reads as the grade itself — the control is labelled
 * "Min severity", so repeating "and above" on every entry would only lengthen the menu.
 */
export const NDMSPC_SEVERITY_FILTERS: { value: NdmspcSeverityFilter; label: string }[] = [
  { value: "all", label: "All" },
  ...NDMSPC_SEVERITIES.map((value) => ({ value, label: NDMSPC_SEVERITY_LABEL[value] })),
];

/**
 * Whether a line of a given severity is kept by a filter.
 *
 * Compared by rank, so "WARN and above" keeps warn, error and fatal — what a reader means by a severity
 * filter. `all` keeps everything, including a line with no severity (something else wrote it, and the
 * unfiltered view is where such output belongs). Under a real filter an unranked line is dropped: it
 * cannot be judged, and a filter that quietly kept some of what it cannot judge would be worse.
 */
export function passesSeverity(
  severity: NdmspcServerLogLevel,
  filter: NdmspcSeverityFilter,
): boolean {
  if (filter === "all") return true;
  if (severity === "") return false;
  return NDMSPC_SEVERITIES.indexOf(severity) >= NDMSPC_SEVERITIES.indexOf(filter);
}

/** One server log line, split into the parts a view draws separately. */
export interface NdmspcServerLogLine {
  /** The `[timestamp]` it was written with, brackets included; "" when it has none. */
  at: string;
  /** The level as written (`INFO`, `ERROR3`, …); "" when the line carries none. */
  level: string;
  /** What the line says, with the prefix removed. */
  message: string;
  /** The severity, for colouring. */
  severity: NdmspcServerLogLevel;
}

/** `<timestamp> [LEVEL] message` — the shape `NLogger` writes. */
const SERVER_LINE = /^\[([^\]]*)\]\s+\[([A-Z]+)(\d*)\]\s?([\s\S]*)$/;

/**
 * Split one line of the room's server log.
 *
 * A line that does not match (something else wrote it, or the prefix was cut) is returned whole as the
 * message with no level: the dialog then shows it in the ordinary reading colour rather than guessing.
 *
 * @param line One line, as `ndmspc/logs` answered it.
 * @returns Its timestamp, level, message and severity.
 */
export function serverLogLine(line: string): NdmspcServerLogLine {
  const match = SERVER_LINE.exec(line);
  if (match === null) {
    return { at: "", level: "", message: line, severity: "" };
  }
  const [, at, word, , message] = match;
  return { at: `[${at}]`, level: `${word}${match[3]}`, message, severity: severityOf(word) };
}

/** The severity of a level word, in lower case; "" for a word the logger does not write. */
function severityOf(word: string): NdmspcServerLogLevel {
  switch (word) {
    case "TRACE":
      return "trace";
    case "DEBUG":
      return "debug";
    case "INFO":
      return "info";
    case "WARN":
      return "warn";
    case "ERROR":
      return "error";
    case "FATAL":
      return "fatal";
    default:
      return "";
  }
}

/**
 * How a line reads, by severity.
 *
 * INFO is the room's ordinary voice, so it keeps the reading colour (no hue at all); TRACE is the most
 * verbose grade and is dimmed instead; DEBUG is violet; WARN amber; ERROR the destructive red, and
 * FATAL the same in bold. Every grade has a hue of its own, so a glance separates them.
 */
export function severityClass(severity: NdmspcServerLogLevel): string {
  switch (severity) {
    case "trace":
      return "text-muted-foreground";
    case "debug":
      return "text-violet-600 dark:text-violet-400";
    case "info":
      return "text-foreground";
    case "warn":
      return "text-amber-600 dark:text-amber-400";
    case "error":
      return "text-destructive";
    case "fatal":
      return "text-destructive font-bold";
    default:
      return "text-foreground";
  }
}
