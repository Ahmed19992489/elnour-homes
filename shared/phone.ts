/**
 * Egyptian mobile phone numbers.
 *
 * The old checkout regex `^(01|\+?20|20)?1[0125][0-9]{8}$` rejected every
 * normal local number (010/011/012/015): after the optional "01" prefix it
 * still required a leading "1", so "01012345678" never matched. This helper
 * accepts all the forms customers actually type and normalizes them to the
 * 11-digit local form (01XXXXXXXXX) before the number is saved to an order.
 *
 * Accepted inputs (all normalized to 01XXXXXXXXX):
 *  - 01012345678, 01112345678, 01212345678, 01512345678 (local, 11 digits)
 *  - +201012345678, 201012345678 (international, with or without "+")
 *  - 1012345678 (10 digits, no leading zero)
 *
 * Returns the normalized 11-digit number, or null when the input is not a
 * valid Egyptian mobile number.
 */
export function normalizeEgyptianPhone(value: string): string | null {
  const cleaned = (value || "").trim().replace(/[\s\-()]/g, "");
  if (!cleaned) return null;

  let digits = cleaned.startsWith("+") ? cleaned.slice(1) : cleaned;
  if (!/^\d+$/.test(digits)) return null;

  // International form: strip the "20" country code.
  if (digits.startsWith("20")) {
    digits = digits.slice(2);
  }
  // 10-digit national form without the leading zero: 1XXXXXXXXX -> 01XXXXXXXXX.
  if (digits.length === 10 && digits.startsWith("1")) {
    digits = "0" + digits;
  }
  // 11-digit local form: 01 + 0/1/2/5 + 8 digits.
  if (/^01[0125][0-9]{8}$/.test(digits)) return digits;
  return null;
}

export function isValidEgyptianPhone(value: string): boolean {
  return normalizeEgyptianPhone(value) !== null;
}
