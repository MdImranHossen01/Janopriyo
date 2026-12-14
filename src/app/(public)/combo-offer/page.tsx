import { Metadata } from 'next';
import { getCachedCombos, getCachedSettings } from '@/lib/data-fetching';
import { ComboOfferListingClient } from './_components/ComboOfferListingClient';

export const revalidate = 31536000;

export async function generateMetadata(): Promise<Metadata> {
  const settings = await getCachedSettings();
  const brandName = settings?.brandName || process.env.NEXT_PUBLIC_STORE_NAME || 'Store';
  return {
    title: `Combo Offers | ${brandName}`,
    description: `Explore special mix-and-match combo offers and bundle deals at ${brandName}.`,
  };
}

export default async function ComboOfferListingPage() {
  const combos = await getCachedCombos(200);
  return <ComboOfferListingClient combos={combos} />;
}
