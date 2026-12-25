export interface SteadfastAccount {
  id: string;
  name: string;
  apiKey: string;
  secretKey: string;
  isDefault?: boolean;
  managerUserId?: string;
  managerName?: string;
  pathaoStoreId?: string;
  redxPickupStoreId?: string;
  redxApiKey?: string;
}

function mapAccount(acc: any, idx: number): SteadfastAccount {
  return {
    id: String(acc.id || `sf-${idx + 1}`).trim(),
    name: String(acc.name || `Warehouse ${idx + 1}`).trim(),
    apiKey: String(acc.apiKey || '').trim(),
    secretKey: String(acc.secretKey || '').trim(),
    isDefault: Boolean(acc.isDefault),
    managerUserId: acc.managerUserId ? String(acc.managerUserId).trim() : '',
    managerName: acc.managerName ? String(acc.managerName).trim() : '',
    pathaoStoreId: acc.pathaoStoreId ? String(acc.pathaoStoreId).trim() : '',
    redxPickupStoreId: acc.redxPickupStoreId ? String(acc.redxPickupStoreId).trim() : '',
    redxApiKey: acc.redxApiKey ? String(acc.redxApiKey).trim() : '',
  };
}

/**
 * Returns all configured warehouses (for Steadfast, Pathao, RedX, and Warehouse Manager assignment).
 */
export function getWarehouses(courierConfig: any): SteadfastAccount[] {
  const rawList = Array.isArray(courierConfig?.steadfastAccounts)
    ? courierConfig.steadfastAccounts
    : [];

  const validList: SteadfastAccount[] = rawList
    .filter(
      (acc: any) =>
        acc &&
        (acc.name?.trim() ||
          (acc.apiKey?.trim() && acc.secretKey?.trim()) ||
          acc.pathaoStoreId?.trim() ||
          acc.redxPickupStoreId?.trim() ||
          acc.redxApiKey?.trim())
    )
    .map(mapAccount);

  if (validList.length > 0) {
    if (!validList.some((a) => a.isDefault)) {
      validList[0].isDefault = true;
    }
    return validList;
  }

  // Legacy single-account fallback
  const legacyKey = courierConfig?.steadfast?.apiKey?.trim();
  const legacySecret = courierConfig?.steadfast?.secretKey?.trim();
  if (legacyKey && legacySecret) {
    return [
      {
        id: 'default',
        name: 'Default Warehouse',
        apiKey: legacyKey,
        secretKey: legacySecret,
        isDefault: true,
        managerUserId: '',
        managerName: '',
        pathaoStoreId: courierConfig?.pathao?.storeId ? String(courierConfig.pathao.storeId).trim() : '',
        redxPickupStoreId: '',
      },
    ];
  }

  return [];
}

/**
 * Returns warehouses that have Steadfast API credentials configured.
 */
export function getSteadfastAccounts(courierConfig: any): SteadfastAccount[] {
  const rawList = Array.isArray(courierConfig?.steadfastAccounts)
    ? courierConfig.steadfastAccounts
    : [];

  const validList: SteadfastAccount[] = rawList
    .filter((acc: any) => acc && acc.apiKey?.trim() && acc.secretKey?.trim())
    .map(mapAccount);

  if (validList.length > 0) {
    if (!validList.some((a) => a.isDefault)) {
      validList[0].isDefault = true;
    }
    return validList;
  }

  // Legacy single-account fallback
  const legacyKey = courierConfig?.steadfast?.apiKey?.trim();
  const legacySecret = courierConfig?.steadfast?.secretKey?.trim();
  if (legacyKey && legacySecret) {
    return [
      {
        id: 'default',
        name: 'Default Steadfast',
        apiKey: legacyKey,
        secretKey: legacySecret,
        isDefault: true,
        managerUserId: '',
        managerName: '',
        pathaoStoreId: courierConfig?.pathao?.storeId ? String(courierConfig.pathao.storeId).trim() : '',
        redxPickupStoreId: '',
      },
    ];
  }

  return [];
}

export function resolveWarehouse(
  courierConfig: any,
  warehouseId?: string | null
): SteadfastAccount | null {
  const warehouses = getWarehouses(courierConfig);
  if (warehouses.length === 0) return null;

  if (warehouseId) {
    const exact = warehouses.find((a) => a.id === warehouseId);
    if (exact) return exact;
  }

  return warehouses.find((a) => a.isDefault) || warehouses[0];
}

export function resolveSteadfastAccount(
  courierConfig: any,
  accountId?: string | null
): SteadfastAccount | null {
  const accounts = getSteadfastAccounts(courierConfig);
  if (accounts.length === 0) return null;

  if (accountId) {
    const exact = accounts.find((a) => a.id === accountId);
    if (exact) return exact;
  }

  return accounts.find((a) => a.isDefault) || accounts[0];
}

export function resolveRedxApiKey(
  courierConfig: any,
  warehouseId?: string | null
): string {
  const wh = resolveWarehouse(courierConfig, warehouseId);
  if (wh?.redxApiKey) return wh.redxApiKey;
  if (courierConfig?.redx?.apiKey) return String(courierConfig.redx.apiKey).trim();
  const anyWhWithRedx = getWarehouses(courierConfig).find((w) => Boolean(w.redxApiKey));
  return anyWhWithRedx?.redxApiKey || '';
}

export function hasAnyRedxConfig(courierConfig: any): boolean {
  if (courierConfig?.redx?.apiKey?.trim()) return true;
  return getWarehouses(courierConfig).some((w) => Boolean(w.redxApiKey));
}

export function getWarehousesForManager(
  courierConfig: any,
  managerUserId?: string | null
): SteadfastAccount[] {
  if (!managerUserId) return [];
  const targetId = String(managerUserId).trim();
  const rawList = Array.isArray(courierConfig?.steadfastAccounts)
    ? courierConfig.steadfastAccounts
    : [];
  return rawList
    .filter((acc: any) => acc && String(acc.managerUserId || '').trim() === targetId)
    .map(mapAccount);
}
