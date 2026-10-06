/**
 * NDMSPC UI — a number input's stepper increment.
 *
 * A browser number input steps by one unless told otherwise, which is useless for a value that is not a
 * whole number (`0.97`, `-0.85` would jump a whole unit) and coarse for a large one. `stepForValue`
 * derives the increment from the value itself — the place of its last significant digit — so the
 * steppers move the digits the value actually has:
 *
 *   0.97 → 0.01    1.1 → 0.1    0.5 → 0.1    -0.85 → 0.01
 *   20 → 10        130 → 10     100 → 100    1000 → 1000
 */
export function stepForValue(value: unknown): number {
  const number = typeof value === "number" ? value : Number(value);
  if (!Number.isFinite(number) || number === 0) return 1;

  const text = Math.abs(number).toString();
  // Exponential notation (a very large or very small value): leave the browser's own step.
  if (text.includes("e")) return 1;

  const dot = text.indexOf(".");
  if (dot !== -1) {
    const fraction = text.slice(dot + 1).replace(/0+$/, "");
    return fraction.length === 0 ? 1 : 10 ** -fraction.length;
  }
  // A whole number steps by the place of its last significant digit: 20 (tens) → 10, 130 → 10, 5 → 1.
  const significant = text.replace(/0+$/, "");
  return 10 ** (text.length - significant.length);
}
