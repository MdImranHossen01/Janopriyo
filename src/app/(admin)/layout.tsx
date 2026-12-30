'use client';

import { useSession } from 'next-auth/react';
import { useRouter, usePathname, useSearchParams } from 'next/navigation';
import { Suspense, useEffect } from 'react';
import { Loader2, ShieldAlert } from 'lucide-react';
import { AppSidebar } from '@/components/layout/AppSidebar';
import AdminTopbar from '@/components/layout/AdminTopbar';
import { SidebarProvider, SidebarInset } from '@/components/ui/sidebar';
import { Button } from '@/components/ui/button';
import { LiveCallScreenPop } from '@/components/admin/PhoneCallCompanion';
import {
  hasAdminRouteAccess,
  getFirstAllowedAdminRoute,
} from '@/lib/admin-permissions';

function AdminRouteGuard({
  role,
  adminPermissions,
  children,
}: {
  role?: string;
  adminPermissions?: string[];
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const router = useRouter();

  const isAllowed = hasAdminRouteAccess(role, adminPermissions, pathname, searchParams);

  if (!isAllowed) {
    const fallbackRoute = getFirstAllowedAdminRoute(role, adminPermissions);
    return (
      <div className="flex min-h-[60vh] items-center justify-center p-4">
        <div className="max-w-md w-full rounded-2xl border border-border bg-card p-6 text-center shadow-sm space-y-4">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-destructive/10 text-destructive">
            <ShieldAlert className="h-6 w-6" />
          </div>
          <div className="space-y-1">
            <h2 className="text-lg font-bold text-foreground">Access Restricted</h2>
            <p className="text-xs text-muted-foreground">
              You do not have permission to access this page. Please contact an administrator if you need access.
            </p>
          </div>
          <Button
            type="button"
            onClick={() => router.push(fallbackRoute)}
            className="bg-primary text-primary-foreground hover:bg-primary/90 font-semibold text-xs"
          >
            Go to Allowed Page
          </Button>
        </div>
      </div>
    );
  }

  return <>{children}</>;
}

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  const { data: session, status } = useSession();
  const router = useRouter();

  useEffect(() => {
    if (status === 'unauthenticated') {
      router.push('/login');
    } else if (status === 'authenticated' && session?.user) {
      const role = (session.user as any)?.role;
      if (role !== 'admin' && role !== 'super_admin' && role !== 'manager' && role !== 'moderator' && role !== 'store_manager') {
        router.push('/dashboard');
      }
    }
  }, [status, session, router]);

  if (status === 'loading') {
    return (
      <div className="flex h-screen items-center justify-center bg-background">
        <div className="flex flex-col items-center gap-2">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="text-xs text-muted-foreground font-bold">Checking permissions...</p>
        </div>
      </div>
    );
  }

  if (status === 'unauthenticated') {
    return null;
  }

  const role = (session?.user as any)?.role;
  const adminPermissions = (session?.user as any)?.adminPermissions as string[] | undefined;

  if (role !== 'admin' && role !== 'super_admin' && role !== 'manager' && role !== 'moderator' && role !== 'store_manager') {
    return null;
  }

  return (
    <SidebarProvider defaultOpen={false}>
      <AppSidebar />
      <SidebarInset className="min-w-0 overflow-x-hidden">
        <AdminTopbar />
        <main className="flex-1 items-start gap-4 px-[2px] pt-6 pb-24 md:px-4 md:py-6 md:gap-8 md:pb-8 w-full min-w-0">
          <Suspense fallback={children}>
            <AdminRouteGuard role={role} adminPermissions={adminPermissions}>
              {children}
            </AdminRouteGuard>
          </Suspense>
        </main>
      </SidebarInset>
      <LiveCallScreenPop />
    </SidebarProvider>
  );
}

