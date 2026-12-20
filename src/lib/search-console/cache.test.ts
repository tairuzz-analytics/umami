import { describe, expect, test } from 'vitest';
import { TtlCache } from './cache';

describe('TtlCache', () => {
  test('returns a value until it expires', () => {
    let now = 0;
    const cache = new TtlCache<string>(1000, 10, () => now);

    cache.set('a', 'one');
    now = 999;
    expect(cache.get('a')).toBe('one');

    now = 1000;
    expect(cache.get('a')).toBeUndefined();
    expect(cache.size).toBe(0);
  });

  test('drops the oldest write when full', () => {
    const cache = new TtlCache<number>(1000, 2);

    cache.set('a', 1);
    cache.set('b', 2);
    cache.set('a', 3);
    cache.set('c', 4);

    expect(cache.get('b')).toBeUndefined();
    expect(cache.get('a')).toBe(3);
    expect(cache.get('c')).toBe(4);
    expect(cache.size).toBe(2);
  });
});
