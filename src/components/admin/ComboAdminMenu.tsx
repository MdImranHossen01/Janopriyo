'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { useSession } from 'next-auth/react';
import { Edit, Loader2, MoreVertical, PlusCircle, Settings, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import Swal from 'sweetalert2';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';

interface ComboAdminMenuProps {
  combo: {
    _id: string;
    name?: string;
    slug?: string;
  };
  variant?: 'card' | 'details';
  className?: string;
}

export function ComboAdminMenu({ combo, variant = 'card', className = '' }: ComboAdminMenuProps) {
  const { data: session } = useSession();
  const router = useRouter();
  const [deleting, setDeleting] = useState(false);

  const role = (session?.user as any)?.role;
  if (!role || !['admin', 'super_admin', 'manager'].includes(role)) {
    return null;
  }

  if (!combo?._id) return null;

  const handleDelete = async (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();

    const result = await Swal.fire({
      title: 'Delete Combo Offer?',
      text: `"${combo.name || 'This combo offer'}" will be permanently deleted.`,
      icon: 'warning',
      showCancelButton: true,
      confirmButtonColor: '#dc2626',
      cancelButtonColor: '#64748b',
      confirmButtonText: 'Yes, delete',
      customClass: {
        popup: 'rounded-xl',
        confirmButton: 'rounded-lg px-4 py-2 font-bold',
        cancelButton: 'rounded-lg px-4 py-2 font-bold',
      },
    });

    if (!result.isConfirmed) return;

    setDeleting(true);
    try {
      const res = await fetch(`/api/combos/${combo._id}`, { method: 'DELETE' });
      if (res.ok) {
        toast.success('Combo offer deleted successfully');
        if (variant === 'details') {
          router.push('/combo-offer');
        }
        router.refresh();
      } else {
        const err = await res.json().catch(() => ({}));
        toast.error(err.message || 'Failed to delete combo offer');
      }
    } catch {
      toast.error('Error deleting combo offer');
    } finally {
      setDeleting(false);
    }
  };

  const triggerClasses =
    variant === 'card'
      ? 'flex items-center justify-center size-7 rounded-full bg-background/90 backdrop-blur-sm border border-border/70 text-foreground hover:bg-primary hover:text-primary-foreground shadow-sm transition-colors cursor-pointer'
      : 'flex items-center justify-center size-9 rounded-full bg-card border border-border text-foreground hover:bg-primary hover:text-primary-foreground shadow-sm transition-colors cursor-pointer';

  return (
    <div
      className={className}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
    >
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            disabled={deleting}
            aria-label="Combo admin actions"
            title="Admin Actions"
            className={triggerClasses}
          >
            {deleting ? <Loader2 className="size-3.5 animate-spin" /> : <MoreVertical className="size-4" />}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48 z-[60]">
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation();
              router.push(`/admin/combos/${combo._id}/edit`);
            }}
            className="cursor-pointer"
          >
            <Edit className="mr-2 size-4 text-primary" />
            Edit Combo
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={handleDelete}
            className="cursor-pointer text-destructive focus:text-destructive"
          >
            <Trash2 className="mr-2 size-4" />
            Delete Combo
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation();
              router.push('/admin/combos');
            }}
            className="cursor-pointer"
          >
            <Settings className="mr-2 size-4 text-muted-foreground" />
            Manage Combos
          </DropdownMenuItem>
          <DropdownMenuItem
            onClick={(e) => {
              e.stopPropagation();
              router.push('/admin/combos/new');
            }}
            className="cursor-pointer"
          >
            <PlusCircle className="mr-2 size-4 text-muted-foreground" />
            Create Combo
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}
