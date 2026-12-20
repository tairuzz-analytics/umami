/**
 * Folds a city name to the key used in the coordinates file: accents removed, lower case,
 * punctuation and runs of spaces collapsed to one space, and the word "saint" written "st".
 * "Stoke-on-Trent" and "stoke on trent" give the same key, as do "São Paulo" and "Sao Paulo",
 * and "Saint Albans", "St Albans" and "St. Albans".
 */
export function normalizeCityName(name: string): string {
  return name
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .split(' ')
    .map(word => (word === 'saint' ? 'st' : word))
    .join(' ');
}
