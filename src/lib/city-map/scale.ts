export const MIN_DOT_RADIUS = 3;
export const MAX_DOT_RADIUS = 18;
/** Country dots stand for places we could not pin down, so they are drawn smaller. */
export const COUNTRY_DOT_FACTOR = 0.7;

/** Dot radius by visitors, scaled by area so twice the visitors looks twice as big. */
export function getDotRadius(visitors: number, maxVisitors: number, type: 'city' | 'country') {
  const share = maxVisitors > 0 ? Math.sqrt(Math.max(visitors, 0) / maxVisitors) : 0;
  const radius = MIN_DOT_RADIUS + (MAX_DOT_RADIUS - MIN_DOT_RADIUS) * share;

  return type === 'country' ? Math.max(radius * COUNTRY_DOT_FACTOR, 2) : radius;
}
