"use client"

import * as React from "react"
import Link from "next/link"
import { usePathname, useSearchParams } from "next/navigation"
import { useSession, signOut } from "next-auth/react"
import { handleSignOut } from "@/lib/logout"
import {
  ChevronRight,
  LayoutDashboard,
  ShoppingBag,
  FileText,
  Users,
  Image as ImageIcon,
  Monitor,
  Settings,
  Store,
  Mail,
  CreditCard,
  BarChart3,
  Truck,
  Landmark,
  Rocket,
  LogOut,
  Pin,
  PinOff,
  MessageSquare,
} from "lucide-react"
import { Logo } from "@/components/ui/logo"
import { useSettings } from "@/components/SettingsProvider"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"

import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible"
import {
  Sidebar,
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarGroupLabel,
  SidebarHeader,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  SidebarMenuSub,
  SidebarMenuSubButton,
  SidebarMenuSubItem,
  SidebarRail,
  useSidebar,
} from "@/components/ui/sidebar"

const data = {
  navMain: [
    {
      title: "Overview",
      url: "/admin/dashboard",
      icon: LayoutDashboard,
      isActive: true,
      items: [
        {
          title: "Dashboard",
          url: "/admin/dashboard",
        },
        {
          title: "Notifications",
          url: "/admin/notifications",
        },
        {
          title: "Unified Inbox",
          url: "/admin/inbox",
          requiresUnifiedInbox: true,
        }
      ],
    },
    {
      title: "Product Management",
      url: "#",
      icon: ShoppingBag,
      items: [
        {
          title: "All Products",
          url: "/admin/products",
        },
        {
          title: "Add Product",
          url: "/admin/products/new",
        },
        {
          title: "Upcoming Expire",
          url: "/admin/upcoming-expiry",
        },
        {
          title: "Low Stock",
          url: "/admin/low-stock",
        },
        {
          title: "Categories",
          url: "/admin/categories",
        },
        {
          title: "Brands",
          url: "/admin/brands",
        },
        {
          title: "Combo",
          url: "/admin/combos",
        },
      ],
    },
    {
      title: "Sales & Orders",
      url: "#",
      icon: FileText,
      items: [
        {
          title: "All Orders",
          url: "/admin/orders",
        },
        {
          title: "Courier Hub",
          url: "/admin/steadfast",
          requiresCourierConfig: true,
        },
        {
          title: "Abandoned Carts",
          url: "/admin/abandoned-carts",
        },
        {
          title: "Offers / Quotations",
          url: "/admin/offers",
        },
        {
          title: "Delivery Challans",
          url: "/admin/chalans",
        },
        {
          title: "Client Bills",
          url: "/admin/bills",
        },
      ],
    },
    {
      title: "Suppliers & Purchases",
      url: "#",
      icon: Truck,
      items: [
        {
          title: "Suppliers / Vendors",
          url: "/admin/suppliers",
        },
        {
          title: "Supplier Bills",
          url: "/admin/supplier-bills",
        },
      ],
    },
    {
      title: "Ledger & Accounting",
      url: "#",
      icon: CreditCard,
      items: [
        {
          title: "All Accounts",
          url: "/admin/accounts",
        },
        {
          title: "Expenses & Incomes",
          url: "/admin/expenses-incomes",
        },
        {
          title: "Add New Entry",
          url: "/admin/expenses-incomes?action=new",
        },
        {
          title: "Category",
          url: "/admin/expenses-incomes/categories",
        },
        {
          title: "Accounts Ledger",
          url: "/admin/ledger",
        },
        {
          title: "Account Payable",
          url: "/admin/ledger/payable",
        },
        {
          title: "Account Receivable",
          url: "/admin/ledger/receivable",
        },
      ],
    },
    {
      title: "Loan",
      url: "#",
      icon: Landmark,
      items: [
        {
          title: "Add Loan Provider",
          url: "/admin/loans/providers/new",
        },
        {
          title: "All Loan Providers",
          url: "/admin/loans/providers",
        },
        {
          title: "All Loans",
          url: "/admin/loans",
        },
        {
          title: "Upcoming Payable",
          url: "/admin/loans/upcoming",
        },
      ],
    },
    {
      title: "Reports & Analytics",
      url: "#",
      icon: BarChart3,
      items: [
        {
          title: "Daily Report",
          url: "/admin/reports/daily",
        },
        {
          title: "Monthly Report",
          url: "/admin/reports/monthly",
        },
        {
          title: "Order Profit Report",
          url: "/admin/reports/order-profit",
        },
        {
          title: "Item Profit Report",
          url: "/admin/reports/item-profit",
        },
        {
          title: "Top & Low Sales",
          url: "/admin/reports/product-sales",
        },
        {
          title: "Reseller Sales",
          url: "/admin/reports/reseller-sales",
        },
        {
          title: "Reseller Commission",
          url: "/admin/reports/reseller-commission",
        },
        {
          title: "Brand Wise Sales",
          url: "/admin/reports/brand-sales",
        },
        {
          title: "Purchase Report",
          url: "/admin/reports/purchase",
        },
        {
          title: "Expense Report",
          url: "/admin/reports/expense",
        },
      ],
    },
    {
      title: "User Management",
      url: "#",
      icon: Users,
      items: [
        {
          title: "All Users",
          url: "/admin/users",
        },
        {
          title: "Customers",
          url: "/admin/users?role=user",
        },
        {
          title: "Resellers",
          url: "/admin/users?role=reseller",
        },
        {
          title: "Admins",
          url: "/admin/users?role=admin",
        },
        {
          title: "Managers",
          url: "/admin/users?role=manager",
        },
        {
          title: "Moderators",
          url: "/admin/users?role=moderator",
        },
      ],
    },
    {
      title: "Reseller Management",
      url: "#",
      icon: Store,
      items: [
        {
          title: "Resellers",
          url: "/admin/resellers",
        },
        {
          title: "Pending Approval",
          url: "/admin/resellers?status=pending",
        },
        {
          title: "Reseller Payouts",
          url: "/admin/payouts",
        },
      ],
    },
    {
      title: "CMS Manager",
      url: "#",
      icon: ImageIcon,
      items: [
        {
          title: "Banners",
          url: "/admin/cms/banners",
        },
      ],
    },
    {
      title: "Landing Pages",
      url: "#",
      icon: Monitor,
      items: [
        {
          title: "All Landing Pages",
          url: "/admin/landing-pages",
        },
      ],
    },
    {
      title: "Blogs",
      url: "#",
      icon: FileText,
      items: [
        {
          title: "Manage Blog",
          url: "/admin/blogs",
        },
        {
          title: "Add New Blog",
          url: "/admin/blogs/new",
        },
      ],
    },
    {
      title: "System Settings",
      url: "#",
      icon: Settings,
      items: [
        {
          title: "Coupons",
          url: "/admin/coupons",
        },
        {
          title: "General Settings",
          url: "/admin/settings",
        },
        {
          title: "Marketing Settings",
          url: "/admin/marketing",
        },
        {
          title: "Subscribers",
          url: "/admin/subscribers",
          icon: Mail,
        },
        {
          title: "Cloud Usage",
          url: "/admin/cloud-usage",
          requiresVercelUsage: true,
        },
        {
          title: "Infrastructure & Marketing",
          url: "/admin/system-design",
          superOnly: true
        },
      ],
    },
  ],
}

function isUrlActive(
  itemUrl: string,
  pathname: string,
  searchParams: ReturnType<typeof useSearchParams> | null,
  allSiblingUrls: string[]
) {
  if (!itemUrl || itemUrl === "#" || itemUrl === "/admin") {
    return pathname === itemUrl;
  }

  // Parse path and query params from itemUrl
  const [itemPath, itemQuery] = itemUrl.split("?");

  if (itemQuery) {
    // If the menu item specifies query parameters (e.g. /admin/users?role=admin)
    if (pathname !== itemPath) return false;
    if (!searchParams) return false;

    const itemSearchParams = new URLSearchParams(itemQuery);
    for (const [key, val] of itemSearchParams.entries()) {
      if (searchParams.get(key) !== val) {
        return false;
      }
    }
    return true;
  } else {
    // Menu item has NO query parameters (e.g. /admin/users)
    const pathMatches =
      pathname === itemPath ||
      (pathname.startsWith(itemPath + "/") &&
        !allSiblingUrls.some(
          (other) =>
            other !== itemUrl &&
            other.length > itemUrl.length &&
            (pathname === other || pathname.startsWith(other + "/"))
        ));

    if (!pathMatches) return false;

    // If pathname matches, check if any other sibling specifically matches current searchParams
    if (searchParams && searchParams.toString().length > 0) {
      const moreSpecificSiblingMatches = allSiblingUrls.some((siblingUrl) => {
        if (!siblingUrl.includes("?")) return false;
        const [sibPath, sibQuery] = siblingUrl.split("?");
        if (sibPath !== pathname) return false;
        const sibSearchParams = new URLSearchParams(sibQuery);
        for (const [key, val] of sibSearchParams.entries()) {
          if (searchParams.get(key) !== val) return false;
        }
        return true;
      });

      if (moreSpecificSiblingMatches) {
        return false;
      }
    }

    return true;
  }
}

function NavMainCollapsibleItem({
  item,
  pathname,
  searchParams,
  handleLinkClick,
}: {
  item: any;
  pathname: string;
  searchParams: ReturnType<typeof useSearchParams> | null;
  handleLinkClick: () => void;
}) {
  const siblingUrls = item.items.map((subItem: any) => subItem.url);
  const isParentActive =
    item.items.some((subItem: any) =>
      isUrlActive(subItem.url, pathname, searchParams, siblingUrls)
    ) || isUrlActive(item.url, pathname, searchParams, []);

  const [isOpen, setIsOpen] = React.useState(isParentActive);

  React.useEffect(() => {
    if (isParentActive) {
      setIsOpen(true);
    }
  }, [isParentActive]);

  return (
    <Collapsible
      open={isOpen}
      onOpenChange={setIsOpen}
      className="group/collapsible"
    >
      <SidebarMenuItem>
        <CollapsibleTrigger
          render={
            <SidebarMenuButton
              tooltip={item.title}
              isActive={isParentActive}
              className={`h-10 rounded-xl px-3 transition-all duration-200 group-data-[collapsible=icon]:!size-10 group-data-[collapsible=icon]:!p-0 group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:mx-auto ${
                isParentActive
                  ? "!bg-primary !text-white font-bold shadow-md shadow-primary/30 data-active:!bg-primary data-active:!text-white data-[active=true]:!bg-primary data-[active=true]:!text-white"
                  : "text-slate-300 hover:text-white hover:bg-slate-800/60"
              }`}
            />
          }
        >
          {item.icon && <item.icon className={`h-5 w-5 shrink-0 ${isParentActive ? "!text-white" : "text-slate-300"}`} />}
          <span className={`text-sm font-medium tracking-tight ml-1.5 truncate group-data-[collapsible=icon]:hidden ${isParentActive ? "!text-white font-bold" : "text-slate-200"}`}>
            {item.title}
          </span>
          <ChevronRight className={`ml-auto h-4 w-4 transition-transform duration-200 group-data-[collapsible=icon]:hidden group-data-[state=open]/collapsible:rotate-90 group-data-open/collapsible:rotate-90 group-[[data-state=open]]/collapsible:rotate-90 ${isParentActive ? "!text-white opacity-90" : "text-slate-400 opacity-70"}`} />
        </CollapsibleTrigger>
        <CollapsibleContent>
          <SidebarMenuSub className="ml-4 pl-2 border-l border-slate-800/80 my-1 space-y-1">
            {item.items.map((subItem: any) => {
              const isSubActive = isUrlActive(subItem.url, pathname, searchParams, siblingUrls);

              return (
                <SidebarMenuSubItem key={subItem.title}>
                  <SidebarMenuSubButton
                    render={<Link prefetch={false} href={subItem.url} onClick={handleLinkClick} />}
                    isActive={isSubActive}
                    className={`h-8 rounded-lg px-3 text-xs transition-all duration-150 ${
                      isSubActive
                        ? "!bg-primary !text-white font-bold shadow-sm data-active:!bg-primary data-active:!text-white"
                        : "text-slate-400 hover:text-white hover:bg-slate-800/60"
                    }`}
                  >
                    <span className={isSubActive ? "!text-white font-bold" : ""}>{subItem.title}</span>
                  </SidebarMenuSubButton>
                </SidebarMenuSubItem>
              );
            })}
          </SidebarMenuSub>
        </CollapsibleContent>
      </SidebarMenuItem>
    </Collapsible>
  );
}

function NavMain({
  items,
  pathname,
  searchParams,
  role,
  showVercelUsage,
  showUnifiedInbox,
  showCourierHub,
}: {
  items: typeof data.navMain;
  pathname: string;
  searchParams: ReturnType<typeof useSearchParams> | null;
  role?: string;
  showVercelUsage?: boolean;
  showUnifiedInbox?: boolean;
  showCourierHub?: boolean;
}) {
  const { setOpenMobile, isMobile } = useSidebar()

  const isWarehouseManager = role === 'warehouse_manager';
  const isLimitedStaff = role === 'manager' || role === 'moderator';
  const allowedPrefixes = isWarehouseManager
    ? ["/admin/orders", "/admin/steadfast"]
    : [
        "/admin/dashboard",
        "/admin/products",
        "/admin/categories",
        "/admin/brands",
        "/admin/combos",
        "/admin/upcoming-expiry",
        "/admin/low-stock",
        "/admin/orders",
        "/admin/steadfast",
        "/admin/offers",
        "/admin/coupons",
        "/admin/chalans",
        "/admin/bills",
        "/admin/abandoned-carts",
        "/admin/cms",
        "/admin/landing-pages",
        "/admin/catalog",
        "/admin/blogs",
        "/admin/subscribers",
        "/admin/fraud-checker",
        "/admin/marketing",
        "/admin/inbox"
      ];

  const filteredItems = items.map(item => ({
    ...item,
    items: item.items.filter((subItem: any) => {
      if (subItem.superOnly && role !== 'super_admin') return false;
      if (subItem.requiresVercelUsage && !showVercelUsage) return false;
      if (subItem.requiresUnifiedInbox && !showUnifiedInbox) return false;
      if (subItem.requiresCourierConfig && !showCourierHub) return false;
      if (isLimitedStaff || isWarehouseManager) {
        return allowedPrefixes.some(prefix => subItem.url === prefix || subItem.url.startsWith(prefix + "/") || subItem.url.startsWith(prefix + "?"));
      }
      return true;
    })
  })).filter(item => item.items.length > 0);

  const handleLinkClick = () => {
    if (isMobile) {
      setOpenMobile(false)
    }
  }

  return (
    <SidebarGroup className="py-2">
      <SidebarMenu className="gap-1">
        {filteredItems.map((item) => (
          <NavMainCollapsibleItem
            key={item.title}
            item={item}
            pathname={pathname}
            searchParams={searchParams}
            handleLinkClick={handleLinkClick}
          />
        ))}
      </SidebarMenu>
    </SidebarGroup>
  )
}

function NavMainWithSearchParams({
  items,
  pathname,
  role,
  showVercelUsage,
  showUnifiedInbox,
  showCourierHub,
}: {
  items: typeof data.navMain;
  pathname: string;
  role?: string;
  showVercelUsage?: boolean;
  showUnifiedInbox?: boolean;
  showCourierHub?: boolean;
}) {
  const searchParams = useSearchParams();
  return <NavMain items={items} pathname={pathname} searchParams={searchParams} role={role} showVercelUsage={showVercelUsage} showUnifiedInbox={showUnifiedInbox} showCourierHub={showCourierHub} />;
}

function hasAnyConfiguredCourier(cfg: any): boolean {
  if (!cfg) return false;
  const hasSteadfast =
    Boolean(cfg?.steadfast?.apiKey && cfg?.steadfast?.secretKey) ||
    (Array.isArray(cfg?.steadfastAccounts) &&
      cfg.steadfastAccounts.some((a: any) => Boolean(a?.apiKey && a?.secretKey)));
  const hasPathao = Boolean(cfg?.pathao?.clientId && cfg?.pathao?.clientSecret);
  const hasRedx = Boolean(cfg?.redx?.apiKey);
  return hasSteadfast || hasPathao || hasRedx;
}

let sidebarSettingsCache: { role?: string; showVercelUsage: boolean; showUnifiedInbox: boolean; showCourierHub: boolean; at: number } | null = null;
const SIDEBAR_SETTINGS_CACHE_TTL = 10 * 60 * 1000;

export function AppSidebar({ ...props }: React.ComponentProps<typeof Sidebar>) {
  const pathname = usePathname()
  const { data: session } = useSession()
  const { open, toggleSidebar } = useSidebar()
  const settings = useSettings()
  const { brandName } = settings
  const role = (session?.user as any)?.role
  const user = session?.user
  const [showVercelUsage, setShowVercelUsage] = React.useState<boolean>(
    sidebarSettingsCache?.showVercelUsage ?? Boolean(settings?.vercelUsageConfig?.showToAdmin)
  )
  const [showUnifiedInbox, setShowUnifiedInbox] = React.useState<boolean>(
    sidebarSettingsCache?.showUnifiedInbox ?? Boolean(settings?.messagingConfig?.enabled)
  )
  const [showCourierHub, setShowCourierHub] = React.useState<boolean>(
    sidebarSettingsCache?.showCourierHub ?? hasAnyConfiguredCourier((settings as any)?.courierConfig)
  )

  React.useEffect(() => {
    setShowVercelUsage(Boolean(settings?.vercelUsageConfig?.showToAdmin))
    setShowUnifiedInbox(Boolean(settings?.messagingConfig?.enabled))
    if (hasAnyConfiguredCourier((settings as any)?.courierConfig)) {
      setShowCourierHub(true)
    }
  }, [settings?.vercelUsageConfig?.showToAdmin, settings?.messagingConfig?.enabled, (settings as any)?.courierConfig])

  React.useEffect(() => {
    const syncUsageVisibility = async (force = false) => {
      if (
        !force &&
        sidebarSettingsCache &&
        sidebarSettingsCache.role === role &&
        Date.now() - sidebarSettingsCache.at < SIDEBAR_SETTINGS_CACHE_TTL
      ) {
        setShowVercelUsage(sidebarSettingsCache.showVercelUsage)
        setShowUnifiedInbox(sidebarSettingsCache.showUnifiedInbox)
        setShowCourierHub(sidebarSettingsCache.showCourierHub)
        return
      }
      try {
        const res = await fetch('/api/settings', { cache: 'no-store' })
        if (res.ok) {
          const d = await res.json()
          const next = {
            role,
            showVercelUsage: Boolean(d?.vercelUsageConfig?.showToAdmin),
            showUnifiedInbox: Boolean(d?.messagingConfig?.enabled),
            showCourierHub: hasAnyConfiguredCourier(d?.courierConfig),
            at: Date.now(),
          }
          sidebarSettingsCache = next
          setShowVercelUsage(next.showVercelUsage)
          setShowUnifiedInbox(next.showUnifiedInbox)
          setShowCourierHub(next.showCourierHub)
        }
      } catch {
        // Ignore transient errors
      }
    }
    syncUsageVisibility(false)
    const onUpdated = () => syncUsageVisibility(true)
    window.addEventListener('settings-updated', onUpdated)
    return () => window.removeEventListener('settings-updated', onUpdated)
  }, [role])

  const rawBrand = (brandName || process.env.NEXT_PUBLIC_STORE_NAME || "SWAPNOBAZ").trim()
  const upperBrand = rawBrand.toUpperCase()

  const brandDisplay = upperBrand.endsWith("BAZ") ? (
    <>
      <span className="text-white group-hover:text-white">{upperBrand.slice(0, -3)}</span>
      <span className="text-primary group-hover:text-primary">BAZ</span>
    </>
  ) : (
    <span className="text-white group-hover:text-white">{upperBrand}</span>
  )

  return (
    <Sidebar collapsible="icon" expandOnHover {...props} className="border-r border-slate-800/80 bg-[#0a152e] text-slate-100">
      <SidebarHeader className="border-b border-slate-800/80 h-14 px-3 flex flex-row items-center justify-between gap-1 bg-[#0a152e] group-data-[collapsible=icon]:justify-center group-data-[collapsible=icon]:px-1.5">
        <Logo
          href="/"
          className="flex items-center justify-center gap-2.5 min-w-0"
          imageClassName={settings?.uiTemplates?.logoShape === 'rounded' ? "!size-9 shrink-0" : "!size-8 shrink-0 rounded-md"}
          textClassName="!text-lg md:!text-xl font-black tracking-tight font-logo truncate max-w-[155px] group-data-[collapsible=icon]:hidden"
        >
          {brandDisplay}
        </Logo>
        <button
          type="button"
          onClick={toggleSidebar}
          className="hidden md:flex items-center justify-center p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/70 transition-colors shrink-0 group-data-[collapsible=icon]:hidden"
          title={open ? "Unpin sidebar (auto-hide on hover)" : "Pin sidebar open"}
        >
          {open ? <PinOff className="h-3.5 w-3.5" /> : <Pin className="h-3.5 w-3.5" />}
        </button>
      </SidebarHeader>

      <SidebarContent className="gap-0 bg-[#0a152e] scrollbar-thin scrollbar-thumb-slate-800">
        <React.Suspense fallback={<NavMain items={data.navMain} pathname={pathname} searchParams={null} role={role} showVercelUsage={showVercelUsage} showUnifiedInbox={showUnifiedInbox} showCourierHub={showCourierHub} />}>
          <NavMainWithSearchParams items={data.navMain} pathname={pathname} role={role} showVercelUsage={showVercelUsage} showUnifiedInbox={showUnifiedInbox} showCourierHub={showCourierHub} />
        </React.Suspense>
      </SidebarContent>

      <SidebarFooter className="border-t border-slate-800/80 p-3 bg-[#081024] group-data-[collapsible=icon]:px-1.5">
        {/* User Profile Mini Footer */}
        <div className="flex items-center justify-between group-data-[collapsible=icon]:justify-center">
          <div className="flex items-center gap-2.5 min-w-0">
            <Avatar className="h-8 w-8 border border-slate-700 shrink-0">
              <AvatarImage src={user?.image || ""} alt={user?.name || "Admin"} />
              <AvatarFallback className="bg-primary text-white font-bold text-xs">
                {user?.name ? user.name.slice(0, 2).toUpperCase() : "AD"}
              </AvatarFallback>
            </Avatar>
            <div className="min-w-0 group-data-[collapsible=icon]:hidden">
              <p className="text-xs font-bold text-slate-100 truncate">{user?.name || "Admin User"}</p>
              <p className="text-[10px] text-slate-400 capitalize">{role || "Administrator"}</p>
            </div>
          </div>
          <button
            onClick={() => handleSignOut('/login')}
            className="p-1.5 text-slate-400 hover:text-rose-400 hover:bg-slate-800/60 rounded-lg transition-colors shrink-0 group-data-[collapsible=icon]:hidden"
            title="Log Out"
          >
            <LogOut className="h-4 w-4" />
          </button>
        </div>
      </SidebarFooter>
      <SidebarRail />
    </Sidebar>
  )
}
