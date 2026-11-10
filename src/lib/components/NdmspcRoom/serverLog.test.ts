import { describe, expect, it } from "vitest";

import {
  NDMSPC_SEVERITY_FILTERS,
  NDMSPC_SEVERITIES,
  passesSeverity,
  serverLogLine,
  severityClass,
} from "./serverLog";

describe("a line of the room's server log", () => {
  it("is split into the timestamp, the level and the message, so the level can be shown in colour", () => {
    expect(serverLogLine("[2026-11-10 11:07:57.281] [INFO] No allowed-user list is set")).toEqual({
      at: "[2026-11-10 11:07:57.281]",
      level: "INFO",
      message: "No allowed-user list is set",
      severity: "info",
    });
    expect(
      serverLogLine("[2026-11-10 11:07:57.281] [ERROR] NGnTree::Open: Cannot open file 'x'"),
    ).toMatchObject({ level: "ERROR", severity: "error" });
  });

  it("knows the finer grades the logger writes", () => {
    // `INFO2`, `DEBUG4`, … are the same severity, one step louder; the tag keeps its digits.
    expect(serverLogLine("[t] [WARN3] something")).toMatchObject({
      level: "WARN3",
      severity: "warn",
    });
    expect(serverLogLine("[t] [DEBUG4] x")).toMatchObject({ level: "DEBUG4", severity: "debug" });
    expect(serverLogLine("[t] [FATAL] x")).toMatchObject({ level: "FATAL", severity: "fatal" });
  });

  it("keeps a message that carries brackets or is empty intact", () => {
    expect(serverLogLine("[t] [INFO] loaded [a] and [b]").message).toBe("loaded [a] and [b]");
    expect(serverLogLine("[t] [INFO] ").message).toBe("");
    expect(serverLogLine("[t] [INFO]").message).toBe("");
  });

  it("returns a line that is not the logger's shape whole, with no level to colour", () => {
    const plain = "corrupted double-linked list";
    expect(serverLogLine(plain)).toEqual({ at: "", level: "", message: plain, severity: "" });
    // A level word it does not write is left as text, not guessed at.
    expect(serverLogLine("[t] [NOTICE] hi")).toMatchObject({ level: "NOTICE", severity: "" });
  });

  it("leaves the ordinary voice uncoloured and dims the most verbose grade", () => {
    // INFO is what most of the log is: it reads in the same colour as any other text.
    expect(severityClass("info")).toBe("text-foreground");
    // TRACE is the most verbose, so it is the quietest rather than a hue of its own.
    expect(severityClass("trace")).toContain("muted-foreground");
    // DEBUG is violet and WARN amber: a hue each, so neither has to be read to be told apart.
    expect(severityClass("debug")).toContain("violet");
    expect(severityClass("warn")).toContain("amber");
  });

  it("gives each severity its own colour, loud for trouble", () => {
    const classes = (["trace", "debug", "info", "warn", "error", "fatal"] as const).map(
      severityClass,
    );
    expect(new Set(classes).size).toBe(classes.length);
    expect(severityClass("error")).toContain("destructive");
    // FATAL is the same red, but stands out inside a run of errors.
    expect(severityClass("fatal")).toContain("destructive");
    expect(severityClass("fatal")).toContain("bold");
  });
});

describe("filtering the log by severity", () => {
  it("keeps a grade and everything louder, as the logger ranks them", () => {
    // "WARN and above" is what a reader means: warn, error, fatal - not the chatter below it.
    expect(NDMSPC_SEVERITIES.filter((s) => passesSeverity(s, "warn"))).toEqual([
      "warn",
      "error",
      "fatal",
    ]);
    expect(NDMSPC_SEVERITIES.filter((s) => passesSeverity(s, "info"))).toEqual([
      "info",
      "warn",
      "error",
      "fatal",
    ]);
    expect(NDMSPC_SEVERITIES.filter((s) => passesSeverity(s, "fatal"))).toEqual(["fatal"]);
  });

  it("keeps every line when the filter is All, including one with no severity", () => {
    for (const severity of [...NDMSPC_SEVERITIES, ""] as const) {
      expect(passesSeverity(severity, "all")).toBe(true);
    }
  });

  it("drops a line it cannot rank once a filter is set", () => {
    // Something else wrote it (a crash line): it cannot be judged, so no filter keeps it.
    expect(passesSeverity("", "trace")).toBe(false);
    expect(passesSeverity("", "error")).toBe(false);
  });

  it("offers All first, then each grade, reading as the grade itself", () => {
    // The control is labelled "Min severity", so an entry does not have to repeat "and above".
    expect(NDMSPC_SEVERITY_FILTERS[0]).toEqual({ value: "all", label: "All" });
    expect(NDMSPC_SEVERITY_FILTERS.map((choice) => choice.value)).toEqual([
      "all",
      ...NDMSPC_SEVERITIES,
    ]);
    expect(NDMSPC_SEVERITY_FILTERS.map((choice) => choice.label)).toEqual([
      "All",
      "TRACE",
      "DEBUG",
      "INFO",
      "WARN",
      "ERROR",
      "FATAL",
    ]);
  });
});
