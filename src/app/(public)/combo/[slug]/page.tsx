import { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { getCachedComboBySlug, getCachedSettings } from '@/lib/data-fetching';
import { ComboDetailsClient } from './_components/ComboDetailsClient';

export const revalidate = 31536000;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string }>;
}): Promise<Metadata> {
  const { slug } = await params;
  const [combo, settings] = await Promise.all([
    getCachedComboBySlug(slug),
    getCachedSettings(),
  ]);

  const brandName = settings?.brandName || process.env.NEXT_PUBLIC_STORE_NAME || 'Store';
  if (!combo) {
    return { title: `Combo Not Found | ${brandName}` };
  }

  const seoTitle = combo.metaTitle?.trim() || `${combo.name} | ${brandName}`;
  const seoDescription =
    combo.metaDescription?.trim() ||
    combo.subtitle ||
    `Pick any ${combo.requiredQuantity} products for ৳${combo.comboPrice} at ${brandName}.`;

  return {
    title: seoTitle,
    description: seoDescription,
    openGraph: {
      title: combo.metaTitle?.trim() || combo.name,
      description: seoDescription,
      images: combo.bannerImage || combo.cardImage ? [combo.bannerImage || combo.cardImage] : [],
    },
  };
}

export default async function ComboDetailsPage({
  params,
}: {
  params: Promise<{ slug: string }>;
}) {
  const { slug } = await params;
  const combo = await getCachedComboBySlug(slug);

  if (!combo) {
    notFound();
  }

  return <ComboDetailsClient combo={combo} />;
}
