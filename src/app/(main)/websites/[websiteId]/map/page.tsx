import type { Metadata } from 'next';
import { MapPage } from './MapPage';

export default async function ({ params }: { params: Promise<{ websiteId: string }> }) {
  const { websiteId } = await params;

  return <MapPage websiteId={websiteId} />;
}

export const metadata: Metadata = {
  title: 'Map',
};
