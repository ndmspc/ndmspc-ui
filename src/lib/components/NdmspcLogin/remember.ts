/**
 * NDMSPC UI — the sign-in choice to repeat, and whether to repeat it.
 *
 * Two keys in `localStorage`, so both span reloads and new tabs: the option id the user last signed in
 * with, and whether they want it repeated. With both, the sign-in card signs in on its own rather than
 * asking for the same click again — which is what every reload costs when a session does not survive
 * one (a direct-OIDC provider, say, whose SSO cookie lives at the provider).
 *
 * Kept apart from the auth library's own storage so "forget" is one key, and signing out can clear the
 * choice without turning the preference off.
 */
const CHOICE_KEY = "ndmspc:login-choice";
const ENABLED_KEY = "ndmspc:login-remember";

/** Read a stored value, or null when it is not there (or storage is unavailable). */
function read(key: string): string | null {
  try {
    return window.localStorage.getItem(key);
  } catch {
    // Storage unavailable (private mode): nothing is remembered.
    return null;
  }
}

/** Write a value, or remove it when null. */
function write(key: string, value: string | null): void {
  try {
    if (value === null) window.localStorage.removeItem(key);
    else window.localStorage.setItem(key, value);
  } catch {
    // Storage unavailable: the choice lasts this session only.
  }
}

/** Whether the user asked their sign-in to be repeated. Absent (never chosen) counts as yes. */
export function rememberEnabled(): boolean {
  return read(ENABLED_KEY) !== "0";
}

/** Remember that choice, or forget it — forgetting also drops the remembered option. */
export function setRememberEnabled(enabled: boolean): void {
  write(ENABLED_KEY, enabled ? "1" : "0");
  if (!enabled) write(CHOICE_KEY, null);
}

/** The option id to sign in with on the next visit, or "" when there is none. */
export function rememberedSignIn(): string {
  return read(CHOICE_KEY) ?? "";
}

/** Remember the option id, or forget it when `id` is "". */
export function rememberSignIn(id: string): void {
  write(CHOICE_KEY, id === "" ? null : id);
}
