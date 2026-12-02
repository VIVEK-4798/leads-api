/** Normalize Canadian/North American numbers into the stored +1 E.164 form. */
export function normalizePhone(input: string): string | null {
  // Only accept the requested visual separators; this also rejects extensions and letters.
  if (!/^[+\d\s().-]+$/.test(input)) return null;

  const compact = input.replace(/[\s().-]/g, "");
  let digits: string;

  if (compact.startsWith("+")) {
    if (!compact.startsWith("+1")) return null;
    digits = compact.slice(2);
  } else if (compact.startsWith("001")) {
    digits = compact.slice(3);
  } else if (compact.length === 11 && compact.startsWith("1")) {
    digits = compact.slice(1);
  } else {
    digits = compact;
  }

  if (!/^([2-9]\d{2})[2-9]\d{6}$/.test(digits)) return null;

  return `+1${digits}`;
}
