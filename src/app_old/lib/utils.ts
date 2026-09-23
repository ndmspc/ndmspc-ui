/**
 * Legacy-app utilities.
 *
 * `cn` now lives in the library (`@/lib/utils`) and is re-exported here so there
 * is a single implementation; the rest is specific to `src/app_old`.
 */
export { cn } from "@/lib/utils";

export function parseWebsocketMessage(input: unknown) {
  const rawEnvelope = Array.isArray(input) ? input[0] : input;
  const rawPayload = (rawEnvelope as { data?: unknown; payload?: unknown } | null)?.data
    ?? (rawEnvelope as { data?: unknown; payload?: unknown } | null)?.payload
    ?? rawEnvelope;

  let payloadString: string;
  if (typeof rawPayload === "string") {
    payloadString = rawPayload;
  } else if (rawPayload === null || rawPayload === undefined) {
    payloadString = String(rawPayload);
  } else {
    try {
      payloadString = JSON.stringify(rawPayload);
    } catch {
      payloadString = String(rawPayload);
    }
  }

  let parsedJson: any = null;
  if (typeof payloadString === "string") {
    try {
      parsedJson = JSON.parse(payloadString);
    } catch {
      parsedJson = null;
    }
  }

  return {
    rawEnvelope,
    rawPayload,
    payloadString,
    parsedJson,
  };
}
