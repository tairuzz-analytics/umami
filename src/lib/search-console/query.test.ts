import { describe, expect, test } from 'vitest';
import { getPropertyCandidates, normalizeDomain } from './query';

describe('normalizeDomain', () => {
  test.each([
    ['example.com', 'example.com'],
    ['Example.COM', 'example.com'],
    ['  example.com  ', 'example.com'],
    ['https://example.com/', 'example.com'],
    ['http://www.example.com/path?x=1#y', 'www.example.com'],
    ['analytics.example.co.uk.', 'analytics.example.co.uk'],
  ])('%j -> %j', (input, expected) => {
    expect(normalizeDomain(input)).toBe(expected);
  });

  test.each([
    null,
    undefined,
    '',
    'localhost',
    'example',
    'exa mple.com',
    'example.com:3000',
    '-example.com',
    'example..com',
    'user@example.com',
    'sc-domain:example.com',
  ])('rejects %j', input => {
    expect(normalizeDomain(input)).toBeNull();
  });
});

describe('getPropertyCandidates', () => {
  test('tries the URL-prefix property, then the domain property', () => {
    expect(getPropertyCandidates('https://Example.com/blog')).toEqual([
      'https://example.com/',
      'sc-domain:example.com',
    ]);
  });

  test('has none for a website without a usable domain', () => {
    expect(getPropertyCandidates('')).toEqual([]);
  });
});
