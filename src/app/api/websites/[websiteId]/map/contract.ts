import { z } from 'zod';
import { analyticsSchema } from '@/lib/analytics-schema';
import { defineOperation } from '@/openapi/operation';
import { badRequestResponse, unauthorizedResponse } from '@/openapi/schemas';

export const mapQuerySchema = analyticsSchema({});

const mapDotSchema = z.object({
  type: z.enum(['city', 'country']),
  country: z.string(),
  city: z.string().nullable(),
  lat: z.number(),
  lon: z.number(),
  visitors: z.number(),
  places: z.number().optional(),
  sample: z.array(z.string()).optional(),
});

export const operations = [
  defineOperation({
    method: 'get',
    path: '/api/websites/{websiteId}/map',
    audience: 'internal',
    auth: 'bearer-or-share',
    operation: {
      operationId: 'getWebsiteMap',
      summary: 'Get website visitor map',
      description:
        'Returns visitors by city as map dots with coordinates. Cities without known coordinates, and the smallest cities above 500 dots, are grouped into one dot at their country centre.',
      tags: ['Websites'],
      requestParams: { path: z.object({ websiteId: z.uuid() }), query: mapQuerySchema },
      responses: {
        '200': {
          description: 'The operation completed successfully.',
          content: {
            'application/json': {
              schema: z.object({
                dots: z.array(mapDotSchema),
                visitors: z.number(),
                unplaced: z.number(),
              }),
            },
          },
        },
        '400': badRequestResponse,
        '401': unauthorizedResponse,
      },
    },
  }),
] as const;
