import type { MetadataRoute } from 'next';
import { getCachedSettings } from '@/lib/data-fetching';

export const revalidate = 31536000;

/**
 * Mapping of theme names to hex colors for PWA theme_color
 */
const THEME_COLORS: Record<string, string> = {
  vintage: '#B8860B',
  tangerine: '#FF8C00',
  t3: '#E91E63',
  quantum: '#FF00FF',
  ocean: '#008080',
  darkmatter: '#1A1A1A',
  cyberpunk: '#FFFF00',
  clay: '#7B68EE',
  catppuccin: '#CBA6F7',
  green: '#00D1B2',
  default: '#00D1B2',
};

function getIconMimeType(url: string): string {
  const clean = url.split('?')[0].toLowerCase();
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg')) return 'image/jpeg';
  if (clean.endsWith('.svg')) return 'image/svg+xml';
  return 'image/png';
}

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const settings = await getCachedSettings();

  const brandName = settings?.brandName || process.env.NEXT_PUBLIC_STORE_NAME || 'Store';
  const themeName = settings?.uiTemplates?.theme?.toLowerCase() || 'default';
  const themeColor = THEME_COLORS[themeName] || THEME_COLORS.default;
  const logoSrc = settings?.logoUrl || '/icon-512x512.png';
  const logoType = getIconMimeType(logoSrc);

  const icons: MetadataRoute.Manifest['icons'] = [
    {
      src: logoSrc,
      sizes: '192x192',
      type: logoType,
      purpose: 'any',
    },
    {
      src: logoSrc,
      sizes: '512x512',
      type: logoType,
      purpose: 'any',
    },
    {
      src: logoSrc,
      sizes: '512x512',
      type: logoType,
      purpose: 'maskable',
    },
  ];

  if (logoSrc !== '/icon-512x512.png') {
    icons.push(
      {
        src: '/icon-512x512.png',
        sizes: '192x192',
        type: 'image/png',
        purpose: 'any',
      },
      {
        src: '/icon-512x512.png',
        sizes: '512x512',
        type: 'image/png',
        purpose: 'maskable',
      }
    );
  }

  return {
    id: '/',
    name: brandName,
    short_name: brandName.split(' ')[0],
    description: settings?.metaDescription || `The most popular online shop in Bangladesh. High performance ecommerce platform for ${brandName}.`,
    start_url: '/',
    scope: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#ffffff',
    theme_color: themeColor,
    icons,
  };
}

