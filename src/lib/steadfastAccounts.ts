export interface SteadfastAccount {
  id: string;
  name: string;
  apiKey: string;
  secretKey: string;
  isDefault?: boolean;
}

export function getSteadfastAccounts(courierConfig: any): SteadfastAccount[] {
  const rawList = Array.isArray(courierConfig?.steadfastAccounts)
    ? courierConfig.steadfastAccounts
    : [];

  const validList: SteadfastAccount[] = rawList
    .filter((acc: any) => acc && acc.apiKey?.trim() && acc.secretKey?.trim())
    .map((acc: any, idx: number) => ({
      id: String(acc.id || `sf-${idx + 1}`).trim(),
      name: String(acc.name || `Warehouse ${idx + 1}`).trim(),
      apiKey: String(acc.apiKey).trim(),
      secretKey: String(acc.secretKey).trim(),
      isDefault: Boolean(acc.isDefault),
    }));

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
      },
    ];
  }

  return [];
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
