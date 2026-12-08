// US phone numbers only. Accepts "(620) 555-0123", "620-555-0123", "+1 620 555 0123".
export function toE164US(input: string): string | null {
  const digits = input.replace(/\D/g, "");
  const ten = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (!/^[2-9]\d{9}$/.test(ten)) return null;
  return `+1${ten}`;
}

export function formatUS(e164: string): string {
  const d = e164.replace(/^\+1/, "");
  return `(${d.slice(0, 3)}) ${d.slice(3, 6)}-${d.slice(6)}`;
}
