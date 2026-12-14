'use client';

import { use, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { ComboForm } from '@/components/admin/ComboForm';
import { toast } from 'sonner';

export default function EditComboPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = use(params);
  const [combo, setCombo] = useState<any>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    async function load() {
      try {
        setLoading(true);
        const res = await fetch(`/api/combos/${encodeURIComponent(id)}`);
        if (!res.ok) throw new Error('Combo not found');
        const data = await res.json();
        setCombo(data);
      } catch {
        toast.error('Failed to load combo offer');
      } finally {
        setLoading(false);
      }
    }
    load();
  }, [id]);

  if (loading) {
    return (
      <div className="py-20 flex items-center justify-center gap-2 text-sm text-muted-foreground">
        <Loader2 className="h-5 w-5 animate-spin text-primary" /> Loading combo offer...
      </div>
    );
  }

  if (!combo) {
    return (
      <div className="py-20 text-center text-sm text-muted-foreground">
        Combo offer not found.
      </div>
    );
  }

  return <ComboForm initialData={combo} isEdit />;
}
