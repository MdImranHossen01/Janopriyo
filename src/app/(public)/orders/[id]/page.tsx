import { redirect } from 'next/navigation';

/**
 * Public shareable order link (used by the WhatsApp Order Manager extension).
 * Redirects to the public order tracking page with the order id pre-filled.
 */
export default async function PublicOrderSharePage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/track-order/${encodeURIComponent(id)}`);
}
