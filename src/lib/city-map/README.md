# City map

The website Map page (`/websites/{websiteId}/map`) draws a dot per city, sized by visitors.
Umami stores each session's country and city name but no coordinates, so `cities.json` maps a
(country code, city name) pair to a latitude and longitude.

## Data and attribution

City coordinates come from [GeoNames](https://www.geonames.org/), licensed under
[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Map page shows the same credit
under the map.

`cities.json` holds:

- every place in GeoNames `cities15000` (population 15,000 or more);
- for Great Britain, every place in `cities500` (population 500 or more), so villages are found;
- for each country, a centre: the population-weighted centre of its places in `cities500`.

Each place is keyed by its GeoNames `name` and `asciiname`, then by its `alternatenames`, so
"Cologne" finds Köln and "Seville" finds Sevilla. An alternate name never replaces a key set from
a `name` or `asciiname`, and an alternate name that is also the name of a place in `cities500`
for the same country is skipped, so a small town that is not in the file still falls back to its
country centre rather than a big city far away. To keep the file small, alternate names come only from places of 100,000
people or more, and only those written as capitalised words in plain Latin letters (the city
names Umami stores are English).

Names are folded by `normalizeCityName` (accents, case and punctuation removed, "saint" written
"st"), so "Saint Albans", "St Albans" and "St. Albans" are one key. Where two places in a country
share a name, the larger one wins. Coordinates are rounded to two decimals (about 1 km). The file
is about 1.8 MB and is read on the server only; the browser receives map dots.

## Regenerating

```bash
pnpm exec tsx scripts/build-city-coordinates.ts
```

The script downloads the GeoNames dumps, writes `cities.json` and prints its size. Commit the
generated file, not the downloads. To add villages for another country, add its code to
`DETAILED_COUNTRIES` in the script.

## How dots are built

`/api/websites/{websiteId}/map` reads visitors by country and city, and by country, with the
same query as Breakdown and the same access check (a share link needs its Breakdown section).
`buildMapDots` then gives:

- a filled dot for each city found in `cities.json`;
- a smaller, hollow dot at the country centre for everyone else in that country: cities not
  found, sessions with no city, and rows past the query's 500-row limit;
- at most 500 dots: above that, the smallest cities move into their country's dot.

Visitors with no known country are counted in the total but not drawn.
