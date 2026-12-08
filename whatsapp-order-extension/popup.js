const storeUrlInput = document.getElementById("storeUrl");
const saveBtn = document.getElementById("saveBtn");
const testBtn = document.getElementById("testBtn");
const statusMsg = document.getElementById("statusMsg");

function setStatus(msg, isError = false) {
  statusMsg.textContent = msg;
  statusMsg.style.color = isError ? "#f87171" : "#4ade80";
}

async function init() {
  const res = await chrome.runtime.sendMessage({ type: "GET_STORE_CONFIG" });
  if (res?.ok && res.config) {
    storeUrlInput.value = res.config.storeUrl || "";
  }
}

saveBtn.addEventListener("click", async () => {
  const storeUrl = storeUrlInput.value.trim().replace(/\/+$/, "");
  if (!storeUrl) {
    setStatus("Please enter a valid Store URL", true);
    return;
  }
  await chrome.storage.local.set({
    storeConfig: {
      storeUrl,
      syncSecret: "",
    },
  });
  setStatus("✓ Saved! Refresh web.whatsapp.com.");
});

testBtn.addEventListener("click", async () => {
  const storeUrl = storeUrlInput.value.trim().replace(/\/+$/, "");
  if (!storeUrl) {
    setStatus("Please enter a valid Store URL", true);
    return;
  }
  await chrome.storage.local.set({
    storeConfig: {
      storeUrl,
      syncSecret: "",
    },
  });
  setStatus("Connecting...");
  const res = await chrome.runtime.sendMessage({ type: "PING_STORE" });
  if (res?.ok && res.data?.ok) {
    setStatus(`✓ Connected to ${res.data.storeName || "Store"}!`);
  } else {
    setStatus(`✗ ${res?.data?.message || res?.message || "Connection failed"}`, true);
  }
});

init();
