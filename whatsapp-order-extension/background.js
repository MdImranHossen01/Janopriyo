const DEFAULT_CONFIG = {
  storeUrl: "https://www.janopriyo.com",
  syncSecret: "",
};

async function getConfig() {
  const stored = await chrome.storage.local.get(["storeConfig"]);
  return {
    ...DEFAULT_CONFIG,
    ...(stored.storeConfig || {}),
  };
}

async function callStoreApi(path, options = {}) {
  const config = await getConfig();
  const base = (config.storeUrl || "").replace(/\/+$/, "");
  if (!base) {
    return { ok: false, status: 400, data: { message: "Store URL is not configured" } };
  }

  const headers = {
    "Content-Type": "application/json",
    ...(options.headers || {}),
  };
  if (config.syncSecret) {
    headers["x-sync-secret"] = config.syncSecret;
  }

  const res = await fetch(`${base}${path}`, {
    ...options,
    headers,
    credentials: "include",
  });

  const data = await res.json().catch(() => ({ ok: false, message: `HTTP ${res.status}` }));
  return { ok: res.ok, status: res.status, data };
}

chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      if (message.type === "GET_STORE_CONFIG") {
        const config = await getConfig();
        sendResponse({ ok: true, config });
        return;
      }

      if (message.type === "PING_STORE") {
        const result = await callStoreApi("/api/admin/whatsapp-sync?ping=1", { method: "GET" });
        sendResponse(result);
        return;
      }

      if (message.type === "FETCH_CUSTOMER_ORDERS") {
        const phone = encodeURIComponent(message.phone || "");
        const result = await callStoreApi(`/api/admin/whatsapp-sync?phone=${phone}`, { method: "GET" });
        sendResponse(result);
        return;
      }

      if (message.type === "SEARCH_STORE_PRODUCTS") {
        const q = encodeURIComponent(message.query || "");
        const result = await callStoreApi(`/api/admin/whatsapp-sync?searchProducts=${q}`, { method: "GET" });
        sendResponse(result);
        return;
      }

      if (message.type === "CREATE_MANUAL_ORDER") {
        const result = await callStoreApi("/api/admin/whatsapp-sync", {
          method: "POST",
          body: JSON.stringify({
            action: "create_order",
            ...(message.payload || {}),
          }),
        });
        sendResponse(result);
        return;
      }

      if (message.type === "UPDATE_MANUAL_ORDER") {
        const result = await callStoreApi("/api/admin/whatsapp-sync", {
          method: "POST",
          body: JSON.stringify({
            action: "update_order",
            ...(message.payload || {}),
          }),
        });
        sendResponse(result);
        return;
      }

      if (message.type === "UPDATE_ORDER_STATUS") {
        const result = await callStoreApi("/api/admin/whatsapp-sync", {
          method: "POST",
          body: JSON.stringify({
            orderId: message.orderId,
            ...(message.status ? { status: message.status } : {}),
            ...(message.markContacted === true ? { markContacted: true } : {}),
          }),
        });
        sendResponse(result);
        return;
      }

      if (message.type === "BOOK_COURIER") {
        const provider = String(message.provider || "steadfast").toLowerCase();
        if (!["steadfast", "pathao", "redx"].includes(provider)) {
          sendResponse({ ok: false, data: { message: "Invalid courier provider" } });
          return;
        }
        const result = await callStoreApi(`/api/admin/courier/${provider}`, {
          method: "POST",
          body: JSON.stringify({ orderIds: [message.orderId] }),
        });
        sendResponse(result);
        return;
      }

      sendResponse({ ok: false, message: "Unknown message type" });
    } catch (err) {
      sendResponse({ ok: false, message: err?.message || "Extension error" });
    }
  })();

  return true;
});
