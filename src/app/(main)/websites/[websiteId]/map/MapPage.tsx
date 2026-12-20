'use client';
import { Column, Row, StatusLight, Text } from '@umami/react-zen';
import { useState } from 'react';
import { WebsiteControls } from '@/app/(main)/websites/[websiteId]/WebsiteControls';
import { ErrorMessage } from '@/components/common/ErrorMessage';
import { LoadingPanel } from '@/components/common/LoadingPanel';
import { Panel } from '@/components/common/Panel';
import { useMessages, useMobile } from '@/components/hooks';
import { FilterButtons } from '@/components/input/FilterButtons';
import { MetricCard } from '@/components/metrics/MetricCard';
import { MetricsBar } from '@/components/metrics/MetricsBar';
import { CityMap } from './CityMap';
import { useCityMapQuery } from './useCityMapQuery';

const GEONAMES_URL = 'https://www.geonames.org/';
const LICENCE_URL = 'https://creativecommons.org/licenses/by/4.0/';
const LINK_STYLE = { color: 'inherit', textDecoration: 'underline' };

export function MapPage({ websiteId }: { websiteId: string }) {
  const { t, labels } = useMessages();
  const { isPhone } = useMobile();
  const [mode, setMode] = useState('range');
  const live = mode === 'live';
  const { data, isLoading, error } = useCityMapQuery(websiteId, live);
  const dots = data?.dots ?? [];
  const cities = dots.filter(dot => dot.type === 'city').length;
  const countries = new Set(dots.map(dot => dot.country)).size;

  return (
    <Column gap>
      <Row alignItems="center" gap="4" wrap="wrap">
        <FilterButtons
          items={[
            { id: 'range', label: t(labels.dateRange) },
            { id: 'live', label: t('cityMap.live') },
          ]}
          value={mode}
          onChange={setMode}
        />
        {live && (
          <Row alignItems="center" gap="2">
            <StatusLight variant="success" />
            <Text color="muted">{t('cityMap.liveDescription')}</Text>
          </Row>
        )}
      </Row>
      <WebsiteControls websiteId={websiteId} allowDateFilter={!live} />
      {error ? (
        <ErrorMessage />
      ) : (
        <LoadingPanel data={data} isLoading={isLoading && !data} isEmpty={false} minHeight="300px">
          <Column gap>
            <MetricsBar
              columns={
                isPhone ? 'repeat(3, minmax(0, 1fr))' : 'repeat(auto-fit, minmax(160px, 1fr))'
              }
            >
              <MetricCard label={t(labels.visitors)} value={data?.visitors ?? 0} />
              <MetricCard label={t(labels.cities)} value={cities} />
              <MetricCard label={t(labels.countries)} value={countries} />
            </MetricsBar>
            <Panel allowFullscreen>
              <CityMap dots={dots} />
              <Text size="sm" color="muted">
                {data?.unplaced ? `${t('cityMap.unplaced', { count: data.unplaced })} ` : ''}
                City locations from{' '}
                <a href={GEONAMES_URL} target="_blank" rel="noreferrer" style={LINK_STYLE}>
                  GeoNames
                </a>
                , licensed under{' '}
                <a href={LICENCE_URL} target="_blank" rel="noreferrer" style={LINK_STYLE}>
                  CC BY 4.0
                </a>
                .
              </Text>
            </Panel>
          </Column>
        </LoadingPanel>
      )}
    </Column>
  );
}
