/**
 * Folds a city name to the key used in the coordinates file: accents removed, lower case,
 * punctuation and runs of spaces collapsed to one space. "Stoke-on-Trent" and
 * "stoke on trent" give the same key, as do "São Paulo" and "Sao Paulo".
 */
export function normalizeCityName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();
}
