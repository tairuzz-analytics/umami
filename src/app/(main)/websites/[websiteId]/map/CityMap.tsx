import {
  Box,
  Button,
  Column,
  FloatingTooltip,
  Icon,
  Row,
  Text,
  Tooltip,
  TooltipTrigger,
  useTheme,
} from '@umami/react-zen';
import { type ReactNode, useMemo, useState } from 'react';
import {
  ComposableMap,
  Geographies,
  Geography,
  Marker,
  useZoomPanContext,
  ZoomableGroup,
} from 'react-simple-maps';
import { Empty } from '@/components/common/Empty';
import { useCountryNames, useLocale, useMessages } from '@/components/hooks';
import { RotateCcw, ZoomIn, ZoomOut } from '@/components/icons';
import type { MapDot } from '@/lib/city-map/dots';
import { getDotRadius } from '@/lib/city-map/scale';
import { getThemeColors } from '@/lib/colors';
import { ISO_COUNTRIES, MAP_FILE } from '@/lib/constants';
import { formatLongNumber } from '@/lib/format';
import styles from './CityMap.module.css';

const START = { center: [0, 40] as [number, number], zoom: 0.8 };
const MIN_ZOOM = 0.7;
const MAX_ZOOM = 40;
const ZOOM_STEP = 2;

export interface CityMapProps {
  dots: MapDot[];
}

export function CityMap({ dots }: CityMapProps) {
  const { theme } = useTheme();
  const { colors } = getThemeColors(theme);
  const { t, labels } = useMessages();
  const [position, setPosition] = useState(START);
  const [hovered, setHovered] = useState<MapDot | null>(null);

  // Hollow country dots go underneath, then cities biggest first, so every city stays hoverable.
  const sorted = useMemo(
    () =>
      [...dots].sort(
        (a, b) => Number(a.type === 'city') - Number(b.type === 'city') || b.visitors - a.visitors,
      ),
    [dots],
  );
  const maxVisitors = Math.max(0, ...dots.map(dot => dot.visitors));

  const zoomBy = (factor: number) =>
    setPosition(({ center, zoom }) => ({
      center,
      zoom: Math.min(Math.max(zoom * factor, MIN_ZOOM), MAX_ZOOM),
    }));

  return (
    <Column gap="3">
      <Box className={styles.map} data-test="city-map">
        <Row className={styles.controls} gap="1">
          <MapButton label={t('cityMap.zoomIn')} onPress={() => zoomBy(ZOOM_STEP)}>
            <ZoomIn />
          </MapButton>
          <MapButton label={t('cityMap.zoomOut')} onPress={() => zoomBy(1 / ZOOM_STEP)}>
            <ZoomOut />
          </MapButton>
          <MapButton label={t(labels.reset)} onPress={() => setPosition(START)}>
            <RotateCcw />
          </MapButton>
        </Row>
        {!dots.length && (
          <Row className={styles.empty}>
            <Empty />
          </Row>
        )}
        <ComposableMap projection="geoMercator" width={800} height={460}>
          <ZoomableGroup
            center={position.center}
            zoom={position.zoom}
            minZoom={MIN_ZOOM}
            maxZoom={MAX_ZOOM}
            onMoveEnd={({ coordinates, zoom }) => {
              if (coordinates) setPosition({ center: coordinates, zoom });
            }}
          >
            <Geographies geography={`${process.env.basePath || ''}${MAP_FILE}`}>
              {({ geographies }) =>
                geographies
                  .filter(geo => ISO_COUNTRIES[geo.id] !== 'AQ')
                  .map(geo => (
                    <Geography
                      key={geo.rsmKey}
                      geography={geo}
                      fill={colors.chart.line}
                      stroke={colors.theme.fill}
                      strokeWidth={0.5}
                      vectorEffect="non-scaling-stroke"
                      className={styles.geography}
                    />
                  ))
              }
            </Geographies>
            {sorted.map(dot => (
              <Dot
                key={`${dot.type}:${dot.country}:${dot.city ?? ''}`}
                dot={dot}
                maxVisitors={maxVisitors}
                color={colors.map.baseColor}
                onHover={setHovered}
              />
            ))}
          </ZoomableGroup>
        </ComposableMap>
      </Box>
      <Legend color={colors.map.baseColor} />
      {hovered && <DotTooltip dot={hovered} />}
    </Column>
  );
}

function Dot({
  dot,
  maxVisitors,
  color,
  onHover,
}: {
  dot: MapDot;
  maxVisitors: number;
  color: string;
  onHover: (dot: MapDot | null) => void;
}) {
  // Keep dots the same size on screen at every zoom level.
  const { k } = useZoomPanContext();
  const radius = getDotRadius(dot.visitors, maxVisitors, dot.type) / k;
  const isCountry = dot.type === 'country';

  return (
    <Marker
      coordinates={[dot.lon, dot.lat]}
      onMouseEnter={() => onHover(dot)}
      onMouseLeave={() => onHover(null)}
      data-test={`map-dot-${dot.type}`}
    >
      <circle
        r={radius}
        fill={isCountry ? 'transparent' : color}
        fillOpacity={isCountry ? 1 : 0.55}
        stroke={color}
        strokeWidth={isCountry ? 1.5 : 1}
        strokeDasharray={isCountry ? '3 2' : undefined}
        vectorEffect="non-scaling-stroke"
        className={styles.dot}
      />
    </Marker>
  );
}

function DotTooltip({ dot }: { dot: MapDot }) {
  const { t, labels } = useMessages();
  const { locale } = useLocale();
  const { countryNames } = useCountryNames(locale);
  const countryName = countryNames[dot.country] || dot.country;
  const visitors = `${formatLongNumber(dot.visitors)} ${t(labels.visitors).toLocaleLowerCase(locale)}`;

  return (
    <FloatingTooltip style={{ backgroundColor: 'transparent', padding: 0 }}>
      <Column
        style={{ backgroundColor: 'rgba(0,0,0,0.8)', color: 'white' }}
        padding
        borderRadius="md"
        gap="1"
        maxWidth="280px"
      >
        {dot.type === 'city' ? (
          <>
            <Text weight="bold" style={{ color: 'inherit' }}>
              {dot.city}
            </Text>
            <Text style={{ color: 'inherit' }}>{countryName}</Text>
          </>
        ) : (
          <>
            <Text weight="bold" style={{ color: 'inherit' }}>
              {countryName}
            </Text>
            <Text style={{ color: 'inherit' }}>
              {dot.places
                ? t('cityMap.groupedPlaces', {
                    count: dot.places,
                    names: dot.sample.join(', '),
                  })
                : t('cityMap.otherPlaces')}
            </Text>
          </>
        )}
        <Text style={{ color: 'inherit' }}>{visitors}</Text>
      </Column>
    </FloatingTooltip>
  );
}

function Legend({ color }: { color: string }) {
  const { t } = useMessages();

  return (
    <Row gap="6" wrap="wrap" alignItems="center">
      <Row gap="2" alignItems="center">
        <svg width="14" height="14" aria-hidden="true">
          <circle cx="7" cy="7" r="6" fill={color} fillOpacity={0.55} stroke={color} />
        </svg>
        <Text size="sm" color="muted">
          {t('cityMap.legendCity')}
        </Text>
      </Row>
      <Row gap="2" alignItems="center">
        <svg width="14" height="14" aria-hidden="true">
          <circle
            cx="7"
            cy="7"
            r="5"
            fill="transparent"
            stroke={color}
            strokeWidth={1.5}
            strokeDasharray="3 2"
          />
        </svg>
        <Text size="sm" color="muted">
          {t('cityMap.legendCountry')}
        </Text>
      </Row>
    </Row>
  );
}

function MapButton({
  label,
  onPress,
  children,
}: {
  label: string;
  onPress: () => void;
  children: ReactNode;
}) {
  return (
    <TooltipTrigger delay={0}>
      <Button size="sm" variant="quiet" onPress={onPress} aria-label={label}>
        <Icon>{children}</Icon>
      </Button>
      <Tooltip>{label}</Tooltip>
    </TooltipTrigger>
  );
}
