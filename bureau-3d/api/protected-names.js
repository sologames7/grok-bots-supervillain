/** Central list of labels that never expose a status or a verb. */
export const PROTECTED_NAMES = ['TDAH diag', 'Aizawa · Prof'];

export function normalizeLabel(value) {
  return String(value || '')
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

const PROTECTED = new Set(PROTECTED_NAMES.map((name) => normalizeLabel(name)));

export function isProtectedName(value) {
  return PROTECTED.has(normalizeLabel(value));
}
