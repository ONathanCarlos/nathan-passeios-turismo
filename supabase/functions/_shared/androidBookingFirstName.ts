const FIRST_NAME = /^\p{L}[\p{L}\p{M}]*(?:['’-]\p{L}[\p{L}\p{M}]*)*$/u;

export function safeFirstName(value: unknown) {
  if (typeof value !== "string") return undefined;
  const first = value.trim().normalize("NFC").split(/\s+/u, 1)[0];
  return first && [...first].length <= 28 && FIRST_NAME.test(first) ? first : undefined;
}

/** Never load names for devices that did not explicitly opt in. */
export async function findNoticeFirstName(allowed: boolean, read?: () => Promise<unknown>) {
  if (!allowed || !read) return undefined;
  try { return safeFirstName(await read()); }
  catch { return undefined; }
}
