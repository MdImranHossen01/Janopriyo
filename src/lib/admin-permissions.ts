export interface AdminPermissionItem {
  title: string;
  url: string;
}

export interface AdminPermissionGroup {
  title: string;
  items: AdminPermissionItem[];
}

/**
 * Single source of truth for assignable Manager/Moderator sidebar tabs & nested sub-menus.
 * Super-admin-only routes (e.g. /admin/system-design) are intentionally excluded.
 */
export const ADMIN_NAV_PERMISSIONS: AdminPermissionGroup[] = [
  {
    title: 'Overview',
    items: [
      { title: 'Dashboard', url: '/admin/dashboard' },
      { title: 'Notifications', url: '/admin/notifications' },
      { title: 'Unified Inbox', url: '/admin/inbox' },
    ],
  },
  {
    title: 'Product Management',
    items: [
      { title: 'All Products', url: '/admin/products' },
      { title: 'Add Product', url: '/admin/products/new' },
      { title: 'Upcoming Expire', url: '/admin/upcoming-expiry' },
      { title: 'Low Stock', url: '/admin/low-stock' },
      { title: 'Categories', url: '/admin/categories' },
      { title: 'Brands', url: '/admin/brands' },
      { title: 'Combo', url: '/admin/combos' },
    ],
  },
  {
    title: 'Sales & Orders',
    items: [
      { title: 'All Orders', url: '/admin/orders' },
      { title: 'Courier Hub', url: '/admin/courier-hub' },
      { title: 'Abandoned Carts', url: '/admin/abandoned-carts' },
      { title: 'Offers / Quotations', url: '/admin/offers' },
      { title: 'Delivery Challans', url: '/admin/chalans' },
      { title: 'Client Bills', url: '/admin/bills' },
    ],
  },
  {
    title: 'Suppliers & Purchases',
    items: [
      { title: 'Suppliers / Vendors', url: '/admin/suppliers' },
      { title: 'Supplier Bills', url: '/admin/supplier-bills' },
    ],
  },
  {
    title: 'Ledger & Accounting',
    items: [
      { title: 'All Accounts', url: '/admin/accounts' },
      { title: 'Expenses & Incomes', url: '/admin/expenses-incomes' },
      { title: 'Add New Entry', url: '/admin/expenses-incomes?action=new' },
      { title: 'Category', url: '/admin/expenses-incomes/categories' },
      { title: 'Accounts Ledger', url: '/admin/ledger' },
      { title: 'Account Payable', url: '/admin/ledger/payable' },
      { title: 'Account Receivable', url: '/admin/ledger/receivable' },
    ],
  },
  {
    title: 'Loan',
    items: [
      { title: 'Add Loan Provider', url: '/admin/loans/providers/new' },
      { title: 'All Loan Providers', url: '/admin/loans/providers' },
      { title: 'All Loans', url: '/admin/loans' },
      { title: 'Upcoming Payable', url: '/admin/loans/upcoming' },
    ],
  },
  {
    title: 'Reports & Analytics',
    items: [
      { title: 'Daily Report', url: '/admin/reports/daily' },
      { title: 'Monthly Report', url: '/admin/reports/monthly' },
      { title: 'Order Profit Report', url: '/admin/reports/order-profit' },
      { title: 'Item Profit Report', url: '/admin/reports/item-profit' },
      { title: 'Top & Low Sales', url: '/admin/reports/product-sales' },
      { title: 'Reseller Sales', url: '/admin/reports/reseller-sales' },
      { title: 'Reseller Commission', url: '/admin/reports/reseller-commission' },
      { title: 'Brand Wise Sales', url: '/admin/reports/brand-sales' },
      { title: 'Purchase Report', url: '/admin/reports/purchase' },
      { title: 'Expense Report', url: '/admin/reports/expense' },
    ],
  },
  {
    title: 'User Management',
    items: [
      { title: 'All Users', url: '/admin/users' },
      { title: 'Customers', url: '/admin/users?role=user' },
      { title: 'Resellers', url: '/admin/users?role=reseller' },
      { title: 'Admins', url: '/admin/users?role=admin' },
      { title: 'Managers', url: '/admin/users?role=manager' },
      { title: 'Moderators', url: '/admin/users?role=moderator' },
    ],
  },
  {
    title: 'Reseller Management',
    items: [
      { title: 'Resellers', url: '/admin/resellers' },
      { title: 'Pending Approval', url: '/admin/resellers?status=pending' },
      { title: 'Reseller Payouts', url: '/admin/payouts' },
    ],
  },
  {
    title: 'CMS Manager',
    items: [
      { title: 'Banners', url: '/admin/cms/banners' },
    ],
  },
  {
    title: 'Landing Pages',
    items: [
      { title: 'All Landing Pages', url: '/admin/landing-pages' },
    ],
  },
  {
    title: 'Blogs',
    items: [
      { title: 'Manage Blog', url: '/admin/blogs' },
      { title: 'Add New Blog', url: '/admin/blogs/new' },
    ],
  },
  {
    title: 'System Settings',
    items: [
      { title: 'Coupons', url: '/admin/coupons' },
      { title: 'General Settings', url: '/admin/settings' },
      { title: 'Marketing Settings', url: '/admin/marketing' },
      { title: 'Subscribers', url: '/admin/subscribers' },
      { title: 'Cloud Usage', url: '/admin/cloud-usage' },
      { title: 'Activity Logs', url: '/admin/activity-logs' },
    ],
  },
];

export const ALL_ASSIGNABLE_ADMIN_URLS: string[] = ADMIN_NAV_PERMISSIONS.flatMap((g) =>
  g.items.map((i) => i.url)
);

export const DEFAULT_MANAGER_PERMISSIONS: string[] = [
  '/admin/dashboard',
  '/admin/notifications',
  '/admin/inbox',
  '/admin/products',
  '/admin/products/new',
  '/admin/upcoming-expiry',
  '/admin/low-stock',
  '/admin/categories',
  '/admin/brands',
  '/admin/combos',
  '/admin/orders',
  '/admin/courier-hub',
  '/admin/abandoned-carts',
  '/admin/offers',
  '/admin/chalans',
  '/admin/bills',
  '/admin/cms/banners',
  '/admin/landing-pages',
  '/admin/blogs',
  '/admin/blogs/new',
  '/admin/coupons',
  '/admin/marketing',
  '/admin/subscribers',
];

export const DEFAULT_MODERATOR_PERMISSIONS: string[] = [
  '/admin/dashboard',
  '/admin/notifications',
  '/admin/inbox',
  '/admin/orders',
  '/admin/courier-hub',
  '/admin/abandoned-carts',
  '/admin/cms/banners',
  '/admin/blogs',
  '/admin/blogs/new',
];

export const STORE_MANAGER_PERMISSIONS: string[] = [
  '/admin/orders',
  '/admin/courier-hub',
];

export function sanitizeAdminPermissions(permissions: unknown): string[] {
  if (!Array.isArray(permissions)) return [];
  const validSet = new Set(ALL_ASSIGNABLE_ADMIN_URLS);
  const cleaned = new Set<string>();
  for (const item of permissions) {
    if (typeof item === 'string' && validSet.has(item)) {
      cleaned.add(item);
    }
  }
  return Array.from(cleaned);
}

export function getEffectivePermissions(
  role?: string,
  adminPermissions?: string[] | null
): string[] {
  if (role === 'store_manager') {
    return STORE_MANAGER_PERMISSIONS;
  }
  if (Array.isArray(adminPermissions)) {
    return adminPermissions;
  }
  if (role === 'moderator') return DEFAULT_MODERATOR_PERMISSIONS;
  return DEFAULT_MANAGER_PERMISSIONS;
}

/**
 * Checks whether a specific sidebar menu item URL should be visible for the user.
 */
export function isSidebarItemAllowed(
  itemUrl: string,
  role?: string,
  adminPermissions?: string[] | null
): boolean {
  if (role === 'super_admin' || role === 'admin') return true;
  if (role === 'store_manager') {
    return STORE_MANAGER_PERMISSIONS.includes(itemUrl);
  }
  if (role !== 'manager' && role !== 'moderator') return false;
  const effective = getEffectivePermissions(role, adminPermissions);
  return effective.includes(itemUrl);
}

/**
 * Checks whether the current route (pathname + optional searchParams) is allowed for the user.
 */
export function hasAdminRouteAccess(
  role: string | undefined,
  adminPermissions: string[] | null | undefined,
  pathname: string,
  searchParams?: URLSearchParams | { get: (key: string) => string | null } | null
): boolean {
  if (role === 'super_admin' || role === 'admin') return true;
  if (role !== 'manager' && role !== 'moderator' && role !== 'store_manager') return false;

  // Never allow managers/moderators/store_managers into super-admin system-design
  if (pathname === '/admin/system-design' || pathname.startsWith('/admin/system-design/')) {
    return false;
  }

  const effective = getEffectivePermissions(role, adminPermissions);
  if (effective.length === 0) return false;

  // 1. Check if any exact query-parameterized rule in ALL_ASSIGNABLE_ADMIN_URLS matches the current URL
  const matchingQueryMenuItems = ALL_ASSIGNABLE_ADMIN_URLS.filter((menuUrl) => {
    if (!menuUrl.includes('?')) return false;
    const [mPath, mQuery] = menuUrl.split('?');
    if (mPath !== pathname || !searchParams) return false;
    const params = new URLSearchParams(mQuery);
    for (const [k, v] of params.entries()) {
      if (searchParams.get(k) !== v) return false;
    }
    return true;
  });

  if (matchingQueryMenuItems.length > 0) {
    // Allow if the exact query item OR its base path is permitted
    return matchingQueryMenuItems.some(
      (u) => effective.includes(u) || effective.includes(pathname)
    );
  }

  // 2. Exact pathname match
  if (effective.includes(pathname)) return true;

  // 3. Check if pathname is a dynamic sub-route of an allowed base route (e.g. /admin/products/123/edit),
  //    while respecting more specific sibling menu items (e.g. /admin/products/new when unchecked).
  const moreSpecificMenuExists = ALL_ASSIGNABLE_ADMIN_URLS.some((other) => {
    const [oPath] = other.split('?');
    return oPath !== pathname && pathname.startsWith(oPath + '/')
      ? false
      : oPath === pathname && !other.includes('?');
  });
  if (moreSpecificMenuExists) {
    // The exact pathname is a known menu item and it was NOT in `effective`
    return false;
  }

  return effective.some((allowedUrl) => {
    const [aPath, aQuery] = allowedUrl.split('?');
    if (aQuery) return false;
    return pathname.startsWith(aPath + '/');
  });
}

export function getFirstAllowedAdminRoute(
  role?: string,
  adminPermissions?: string[] | null
): string {
  if (role === 'super_admin' || role === 'admin') return '/admin/dashboard';
  if (role === 'store_manager') return '/admin/orders';
  const effective = getEffectivePermissions(role, adminPermissions);
  return effective[0] || '/dashboard';
}

export function hasAdminApiAccess(
  session: { user?: any } | null | undefined,
  requiredUrls: string[]
): boolean {
  const role = session?.user?.role as string | undefined;
  if (!role) return false;
  if (role === 'super_admin' || role === 'admin') return true;
  if (role !== 'manager' && role !== 'moderator') return false;
  const effective = getEffectivePermissions(role, session?.user?.adminPermissions);
  return requiredUrls.some((url) => effective.includes(url));
}
