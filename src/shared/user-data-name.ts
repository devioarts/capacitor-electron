/** Turns the first usable candidate into a safe userData folder name. */
export function toSafeUserDataName(...candidates: Array<string | undefined>): string | null {
  for (const candidate of candidates) {
    if (!candidate || candidate === '__APP_NAME__') continue;
    const safe = candidate
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9._-]+/g, '-')
      .replace(/[-._]{2,}/g, '-')
      .replace(/^[._-]+|[._-]+$/g, '')
      .slice(0, 214);

    if (safe) return safe;
  }

  return null;
}
