import { describe, expect, test } from 'vitest';
import { addCalendarMonths, parseCalendarDate, searchConsoleQuerySchema } from './schema';

const valid = {
  websiteId: '11111111-1111-4111-8111-111111111111',
  startDate: '2026-11-01',
  endDate: '2026-11-30',
  dimension: 'query',
  limit: '10',
};

function issuesFor(input: Record<string, unknown>) {
  const result = searchConsoleQuerySchema.safeParse(input);

  return result.success ? [] : result.error.issues.map(issue => issue.path.join('.'));
}

describe('parseCalendarDate', () => {
  test('accepts real dates', () => {
    expect(parseCalendarDate('2024-02-29')?.toISOString()).toBe('2024-02-29T00:00:00.000Z');
  });

  test.each([
    '2026-02-29',
    '2026-02-30',
    '2026-13-01',
    '2026-00-10',
    '2026-1-01',
    '20261101',
    '2026-11-01T00:00:00Z',
    ' 2026-11-01',
    '',
  ])('rejects %j', value => {
    expect(parseCalendarDate(value)).toBeNull();
  });
});

describe('addCalendarMonths', () => {
  test('holds the day at the end of a shorter month', () => {
    expect(addCalendarMonths(new Date(Date.UTC(2025, 9, 31)), 4).toISOString()).toBe(
      '2026-02-28T00:00:00.000Z',
    );
  });

  test('crosses years', () => {
    expect(addCalendarMonths(new Date(Date.UTC(2025, 0, 15)), 16).toISOString()).toBe(
      '2026-05-15T00:00:00.000Z',
    );
  });
});

describe('searchConsoleQuerySchema', () => {
  test('accepts a valid request and coerces the limit', () => {
    const result = searchConsoleQuerySchema.parse(valid);

    expect(result).toEqual({ ...valid, limit: 10 });
  });

  test('defaults the limit to 10', () => {
    const { limit: _limit, ...rest } = valid;

    expect(searchConsoleQuerySchema.parse(rest).limit).toBe(10);
  });

  test.each(['query', 'page', 'country', 'device', 'date'])('accepts dimension %s', dimension => {
    expect(issuesFor({ ...valid, dimension })).toEqual([]);
  });

  test.each(['', 'Query', 'searchAppearance', 'hour', 'query,page'])(
    'rejects dimension %j',
    dimension => {
      expect(issuesFor({ ...valid, dimension })).toEqual(['dimension']);
    },
  );

  test.each(['0', '-1', '1001', '1.5', 'abc', ''])('rejects limit %j', limit => {
    expect(issuesFor({ ...valid, limit })).toEqual(['limit']);
  });

  test.each(['1', '1000'])('accepts limit %s', limit => {
    expect(issuesFor({ ...valid, limit })).toEqual([]);
  });

  test('rejects a website id that is not a uuid', () => {
    expect(issuesFor({ ...valid, websiteId: '../other' })).toEqual(['websiteId']);
  });

  test('rejects dates that do not exist', () => {
    expect(issuesFor({ ...valid, startDate: '2026-02-30' })).toEqual(['startDate']);
    expect(issuesFor({ ...valid, endDate: '2026-11-31' })).toEqual(['endDate']);
  });

  test('accepts a single day', () => {
    expect(issuesFor({ ...valid, startDate: '2026-11-05', endDate: '2026-11-05' })).toEqual([]);
  });

  test('rejects a start after the end', () => {
    expect(issuesFor({ ...valid, startDate: '2026-11-06', endDate: '2026-11-05' })).toEqual([
      'endDate',
    ]);
  });

  test('accepts exactly 16 months and rejects a day more', () => {
    expect(issuesFor({ ...valid, startDate: '2025-07-20', endDate: '2026-11-20' })).toEqual([]);
    expect(issuesFor({ ...valid, startDate: '2025-07-20', endDate: '2026-11-21' })).toEqual([
      'endDate',
    ]);
  });

  test('requires every field but the limit', () => {
    expect(issuesFor({}).sort()).toEqual(['dimension', 'endDate', 'startDate', 'websiteId']);
  });
});
