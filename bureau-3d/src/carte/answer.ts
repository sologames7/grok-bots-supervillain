/** Lowercase, strip accents, trim, and collapse spaces. */
export function normalizeAnswer(value: string): string {
  return value
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .trim()
    .replace(/\s+/g, ' ');
}

export async function hashAnswer(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(normalizeAnswer(value));
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function answerMatches(value: string, expectedHash: string): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/.test(expectedHash)) return false;
  const actual = await hashAnswer(value);
  return actual === expectedHash;
}
