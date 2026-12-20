import { z } from 'zod';

// Kept free of environment and network imports: the OpenAPI contract imports it at build time.

export const SEARCH_CONSOLE_DIMENSIONS = ['query', 'page', 'country', 'device', 'date'] as const;

export type SearchConsoleDimension = (typeof SEARCH_CONSOLE_DIMENSIONS)[number];

/** Google keeps 16 months of Search Console data. */
export const MAX_RANGE_MONTHS = 16;
export const MAX_LIMIT = 1000;

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Parses a yyyy-MM-dd calendar date as UTC, or null when it is not a real date (2026-02-30). */
export function parseCalendarDate(value: string): Date | null {
  const match = DATE_PATTERN.exec(value);

  if (!match) {
    return null;
  }

  const [, year, month, day] = match.map(Number);
  const date = new Date(Date.UTC(year, month - 1, day));

  if (
    date.getUTCFullYear() !== year ||
    date.getUTCMonth() !== month - 1 ||
    date.getUTCDate() !== day
  ) {
    return null;
  }

  return date;
}

/** Adds calendar months in UTC, holding the day at the target month's last day (Oct 31 + 4 = Feb 28). */
export function addCalendarMonths(date: Date, months: number) {
  const year = date.getUTCFullYear();
  const month = date.getUTCMonth() + months;
  const lastDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();

  return new Date(Date.UTC(year, month, Math.min(date.getUTCDate(), lastDay)));
}

const calendarDate = z
  .string()
  .refine(value => parseCalendarDate(value) !== null, { message: 'Expected a yyyy-MM-dd date.' });

export const searchConsoleQuerySchema = z
  .object({
    websiteId: z.uuid(),
    startDate: calendarDate.meta({ description: 'First day of the range (yyyy-MM-dd).' }),
    endDate: calendarDate.meta({
      description: `Last day of the range (yyyy-MM-dd), at most ${MAX_RANGE_MONTHS} months after startDate.`,
    }),
    dimension: z.enum(SEARCH_CONSOLE_DIMENSIONS).meta({ description: 'How rows are grouped.' }),
    limit: z.coerce
      .number()
      .int()
      .min(1)
      .max(MAX_LIMIT)
      .default(10)
      .meta({ description: `Maximum number of rows, 1 to ${MAX_LIMIT}.` }),
  })
  .superRefine(({ startDate, endDate }, ctx) => {
    const start = parseCalendarDate(startDate);
    const end = parseCalendarDate(endDate);

    if (!start || !end) {
      return;
    }

    if (start > end) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: 'endDate must be on or after startDate.',
      });
    } else if (end > addCalendarMonths(start, MAX_RANGE_MONTHS)) {
      ctx.addIssue({
        code: 'custom',
        path: ['endDate'],
        message: `The date range cannot be longer than ${MAX_RANGE_MONTHS} months.`,
      });
    }
  });

export const searchConsoleRowSchema = z.object({
  key: z.string(),
  clicks: z.number(),
  impressions: z.number(),
  ctr: z.number(),
  position: z.number(),
});

export const searchConsoleResponseSchema = z.object({
  dimension: z.enum(SEARCH_CONSOLE_DIMENSIONS),
  rows: z.array(searchConsoleRowSchema),
});

export type SearchConsoleQuery = z.infer<typeof searchConsoleQuerySchema>;
export type SearchConsoleResponse = z.infer<typeof searchConsoleResponseSchema>;
