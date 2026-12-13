(() => {
  const ORDER_STATUSES = [
    "Order Placed",
    "Confirmed",
    "Paid",
    "Ready for Delivery",
    "Released for Delivery",
    "Delivered",
    "Cancelled",
  ];

  let storeConfig = { storeUrl: "" };
  let lastPhone = "";
  let activeData = null;

  function escapeHtml(str) {
    return String(str || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatMoney(val) {
    return Number(val || 0).toLocaleString("en-US");
  }

  function formatDate(iso) {
    if (!iso) return "";
    try {
      return new Date(iso).toLocaleDateString("en-GB", {
        day: "2-digit",
        month: "short",
        year: "numeric",
      });
    } catch {
      return "";
    }
  }

  function formatCopyablePhone(raw) {
    const trimmed = String(raw || "").trim();
    if (trimmed.startsWith("@")) return trimmed;
    const digits = trimmed.replace(/[^0-9]/g, "");
    if (digits.length === 13 && digits.startsWith("880")) {
      return `0${digits.slice(3)}`;
    }
    return digits || trimmed;
  }

  function getOrderRef(order) {
    return order?.shortId || String(order?._id || "").slice(-6).toUpperCase();
  }

  function getOrderShareUrl(order) {
    if (order?.shareUrl) return order.shareUrl;
    const base = (storeConfig.storeUrl || "").replace(/\/+$/, "");
    return base && order?._id ? `${base}/orders/${order._id}` : "";
  }

  function getStatusBadgeStyle(status) {
    switch (status) {
      case "Delivered":
      case "Paid":
        return "background:#065f46;color:#a7f3d0;";
      case "Confirmed":
      case "Ready for Delivery":
      case "Released for Delivery":
        return "background:#1e3a8a;color:#bfdbfe;";
      case "Cancelled":
        return "background:#7f1d1d;color:#fecaca;";
      default:
        return "background:#78350f;color:#fde68a;";
    }
  }

  function extractPhoneFromText(text) {
    if (!text) return "";
    const match = String(text).match(
      /(?:\+?880[\s\-]?1[3-9]\d{2}[\s\-]?\d{6}|01[3-9]\d{2}[\s\-]?\d{6}|\+\d{1,3}[\s\-]?\d{3,5}[\s\-]?\d{4,6})/
    );
    if (match) return match[0].trim();
    const userMatch = String(text).match(/(?:^|\s)(@[a-zA-Z0-9._]{3,40})(?:\s|$)/);
    return userMatch ? userMatch[1].trim() : "";
  }

  function getActiveChatPhone() {
    const header = document.querySelector("#main header");
    if (header) {
      const titled = header.querySelectorAll("[title]");
      for (const el of titled) {
        const found = extractPhoneFromText(el.getAttribute("title"));
        if (found) return found;
      }
      const direct = extractPhoneFromText(header.innerText || "");
      if (direct) return direct;
    }

    const selectedRow =
      document.querySelector('#pane-side [aria-selected="true"]') ||
      document.querySelector('#pane-side [data-active="true"]');
    if (selectedRow) {
      // Check ONLY the contact title (first [title]) — never the last message preview!
      const firstTitleEl = selectedRow.querySelector('span[dir="auto"][title], [title]');
      if (firstTitleEl) {
        const found = extractPhoneFromText(firstTitleEl.getAttribute("title") || "");
        if (found) return found;
      }
    }

    // Fallback for saved contacts: extract real phone from message data-id="..._8801XXXXXXXXX@c.us_..."
    const msgWithJid = document.querySelector('#main [data-id*="@c.us"]');
    if (msgWithJid) {
      const dataId = msgWithJid.getAttribute("data-id") || "";
      const jidMatch = dataId.match(/(?:true|false)_(\d{10,15})@c\.us_/);
      if (jidMatch) {
        return `+${jidMatch[1]}`;
      }
    }

    // Fallback for @lid saved contacts when the right-hand Contact Info / Business Info drawer is open
    const sideHeaders = document.querySelectorAll("#app header");
    for (const h of sideHeaders) {
      if (h.closest("#pane-side") || h.closest("#main") || h.closest("#st-wa-order-bar")) continue;
      if (/contact info|business info/i.test(h.innerText || "")) {
        let container = h.parentElement;
        while (
          container &&
          container.parentElement &&
          container.parentElement.id !== "app" &&
          !container.parentElement.querySelector("#main") &&
          !container.parentElement.querySelector("#pane-side")
        ) {
          container = container.parentElement;
        }
        if (container && !container.querySelector("#main") && !container.querySelector("#pane-side")) {
          const found = extractPhoneFromText(container.innerText || "");
          if (found) return found;
        }
      }
    }
    return "";
  }

  function insertIntoComposer(text) {
    const composer =
      document.querySelector('#main footer [contenteditable="true"][role="textbox"]') ||
      document.querySelector('#main footer [contenteditable="true"]') ||
      document.querySelector('footer [contenteditable="true"]');

    if (!composer) {
      navigator.clipboard?.writeText(text).catch(() => {});
      showToast("Copied to clipboard — paste in chat (Ctrl+V)");
      return;
    }

    composer.focus();
    const dt = new DataTransfer();
    dt.setData("text/plain", text);
    composer.dispatchEvent(
      new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true })
    );
  }

  function showToast(msg, isError = false) {
    document.getElementById("st-wa-toast")?.remove();
    const el = document.createElement("div");
    el.id = "st-wa-toast";
    el.textContent = msg;
    Object.assign(el.style, {
      position: "fixed",
      bottom: "20px",
      left: "20px",
      zIndex: "999999",
      background: isError ? "#dc2626" : "#059669",
      color: "#fff",
      padding: "10px 14px",
      borderRadius: "10px",
      fontSize: "12px",
      fontWeight: "600",
      fontFamily: "system-ui, -apple-system, sans-serif",
      boxShadow: "0 10px 25px rgba(0,0,0,0.3)",
    });
    document.body.appendChild(el);
    setTimeout(() => el.remove(), 3200);
  }

  function ensureBar() {
    let bar = document.getElementById("st-wa-order-bar");
    if (bar) return bar;

    bar = document.createElement("div");
    bar.id = "st-wa-order-bar";
    Object.assign(bar.style, {
      position: "fixed",
      top: "66px",
      right: "18px",
      zIndex: "99998",
      background: "#111b21",
      color: "#e9edef",
      border: "1px solid #2a3942",
      borderRadius: "12px",
      padding: "7px 11px",
      display: "flex",
      alignItems: "center",
      flexWrap: "wrap",
      gap: "6px",
      fontFamily: "system-ui, -apple-system, sans-serif",
      fontSize: "12px",
      boxShadow: "0 8px 24px rgba(0,0,0,0.35)",
      width: "fit-content",
      maxWidth: "min(620px, calc(100vw - 380px))",
    });

    bar.innerHTML = `
      <span style="font-weight:700;color:#38bdf8;white-space:nowrap;flex:0 0 auto;">🛒 Orders</span>
      <span id="st-wa-summary" style="color:#aebac1;white-space:nowrap;">Select customer chat</span>
      <button id="st-wa-copy-phone-btn" type="button" style="display:none;background:#202c33;color:#e9edef;border:1px solid #3b4a54;border-radius:7px;padding:3px 7px;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;flex:0 0 auto;" title="Copy phone number">
        📋 Copy
      </button>
      <span id="st-wa-risk-badge" style="display:none;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;white-space:nowrap;"></span>
      <span id="st-wa-due-badge" style="display:none;padding:2px 7px;border-radius:999px;font-size:10px;font-weight:700;white-space:nowrap;background:#991b1b;color:#fecaca;"></span>
      <select id="st-wa-status-select" style="display:none;width:auto !important;max-width:145px;flex:0 0 auto;background:#202c33;color:#e9edef;border:1px solid #3b4a54;border-radius:8px;padding:4px 7px;font-size:11px;font-weight:600;cursor:pointer;">
        ${ORDER_STATUSES.map((s) => `<option value="${s}">${s}</option>`).join("")}
      </select>
      <button id="st-wa-confirm-btn" type="button" style="display:none;background:#16a34a;color:#fff;border:none;border-radius:8px;padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;">
        ✓ Confirm
      </button>
      <button id="st-wa-tracking-btn" type="button" style="display:none;background:#2563eb;color:#fff;border:none;border-radius:8px;padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;">
        🚚 Tracking
      </button>
      <button id="st-wa-details-btn" type="button" style="display:none;background:#202c33;color:#e9edef;border:1px solid #3b4a54;border-radius:8px;padding:4px 8px;font-size:11px;font-weight:600;cursor:pointer;white-space:nowrap;">
        🧾 History
      </button>
      <button id="st-wa-new-order-btn" type="button" style="display:none;background:#ea580c;color:#fff;border:none;border-radius:8px;padding:4px 8px;font-size:11px;font-weight:700;cursor:pointer;white-space:nowrap;" title="Create Manual Order">
        + Manual Order
      </button>
    `;

    document.body.appendChild(bar);

    bar.querySelector("#st-wa-copy-phone-btn").addEventListener("click", async () => {
      const toCopy = formatCopyablePhone(lastPhone || activeData?.latestOrder?.shippingAddress?.phone || "");
      if (!toCopy) return;
      try {
        await navigator.clipboard.writeText(toCopy);
        const btn = bar.querySelector("#st-wa-copy-phone-btn");
        const orig = btn.textContent;
        btn.textContent = "✓ Copied";
        showToast(`✓ Copied: ${toCopy}`);
        setTimeout(() => {
          btn.textContent = orig;
        }, 1500);
      } catch {
        showToast("Failed to copy", true);
      }
    });

    const statusSelect = bar.querySelector("#st-wa-status-select");
    statusSelect.addEventListener("change", async (e) => {
      if (!activeData?.latestOrder?._id) return;
      await updateOrderStatus(activeData.latestOrder._id, e.target.value);
    });

    bar.querySelector("#st-wa-confirm-btn").addEventListener("click", async () => {
      if (!activeData?.latestOrder?._id) return;
      await updateOrderStatus(activeData.latestOrder._id, "Confirmed");
    });

    bar.querySelector("#st-wa-tracking-btn").addEventListener("click", () => {
      const order = activeData?.latestOrder;
      if (!order) return;
      insertIntoComposer(buildTrackingMessage(order));
      showToast("✓ Tracking message pasted — press Enter to send!");
    });

    bar.querySelector("#st-wa-details-btn").addEventListener("click", () => {
      toggleOrderDetailsDrawer();
    });

    bar.querySelector("#st-wa-new-order-btn").addEventListener("click", () => {
      toggleCreateManualOrderDrawer();
    });

    return bar;
  }

  function recomputeLocalStats() {
    if (!activeData || !Array.isArray(activeData.orders)) return;
    const orders = activeData.orders;
    const activeOrders = orders.filter((o) => o.status !== "Cancelled");
    activeData.stats = {
      totalOrders: orders.length,
      deliveredCount: orders.filter((o) => o.status === "Delivered").length,
      cancelledCount: orders.filter((o) => o.status === "Cancelled").length,
      totalSpent: activeOrders.reduce((s, o) => s + Number(o.totalAmount || 0), 0),
      totalPaid: activeOrders.reduce((s, o) => s + Number(o.paidAmount || 0), 0),
      totalDue: activeOrders.reduce((s, o) => s + Number(o.dueAmount || 0), 0),
      totalDiscount: activeOrders.reduce((s, o) => s + Number(o.discount || 0), 0),
    };
  }

  async function updateOrderStatus(orderId, newStatus) {
    const res = await chrome.runtime.sendMessage({
      type: "UPDATE_ORDER_STATUS",
      orderId,
      status: newStatus,
    });
    if (res?.ok && res.data?.ok) {
      const targetOrders = [
        ...(activeData?.orders || []),
        ...(activeData?.latestOrder ? [activeData.latestOrder] : []),
      ];
      for (const ord of targetOrders) {
        if (String(ord._id) === String(orderId)) {
          ord.status = newStatus;
          if (newStatus === "Paid" || newStatus === "Delivered") {
            ord.paymentStatus = "Paid";
            ord.paidAmount = Number(ord.totalAmount || 0);
            ord.dueAmount = 0;
          } else if (newStatus === "Cancelled") {
            ord.dueAmount = 0;
          } else {
            ord.dueAmount = Math.max(0, Number(ord.totalAmount || 0) - Number(ord.paidAmount || 0));
          }
        }
      }
      recomputeLocalStats();
      renderBarState();
      if (document.getElementById("st-wa-details-drawer")) {
        renderOrderDetailsDrawerContent();
      }
      showToast(
        res.data.purchaseCapiSent
          ? `✓ Order Confirmed & FB Purchase Sent!`
          : `✓ Order status updated to ${newStatus}`
      );
    } else {
      showToast(res?.data?.message || "Failed to update order", true);
    }
  }

  function renderBarState() {
    const bar = ensureBar();
    const summaryEl = bar.querySelector("#st-wa-summary");
    const riskBadge = bar.querySelector("#st-wa-risk-badge");
    const dueBadge = bar.querySelector("#st-wa-due-badge");
    const statusSelect = bar.querySelector("#st-wa-status-select");
    const confirmBtn = bar.querySelector("#st-wa-confirm-btn");
    const trackingBtn = bar.querySelector("#st-wa-tracking-btn");
    const detailsBtn = bar.querySelector("#st-wa-details-btn");

    if (!activeData || !activeData.matched || !activeData.latestOrder) {
      summaryEl.textContent = lastPhone ? "No orders found" : "Select customer chat";
      riskBadge.style.display = "none";
      dueBadge.style.display = "none";
      statusSelect.style.display = "none";
      confirmBtn.style.display = "none";
      trackingBtn.style.display = "none";
      detailsBtn.style.display = "none";
      return;
    }

    const order = activeData.latestOrder;
    const stats = activeData.stats;
    const orderRef = getOrderRef(order);

    summaryEl.textContent = `#${orderRef} • ৳${formatMoney(order.totalAmount)}`;
    statusSelect.value = ORDER_STATUSES.includes(order.status) ? order.status : "Order Placed";
    statusSelect.style.display = "inline-block";
    trackingBtn.style.display = "inline-block";
    detailsBtn.style.display = "inline-block";
    detailsBtn.textContent = stats ? `🧾 History (${stats.totalOrders})` : "🧾 History";
    confirmBtn.style.display = order.status === "Order Placed" ? "inline-block" : "none";

    if (stats) {
      riskBadge.style.display = "inline-block";
      if (stats.cancelledCount > 0) {
        riskBadge.style.background = "#991b1b";
        riskBadge.style.color = "#fecaca";
        riskBadge.textContent = `⚠️ ${stats.totalOrders} Orders • ৳${formatMoney(stats.totalSpent)} (${stats.cancelledCount} Canc.)`;
      } else {
        riskBadge.style.background = "#065f46";
        riskBadge.style.color = "#a7f3d0";
        riskBadge.textContent = `✓ ${stats.totalOrders} Orders • ৳${formatMoney(stats.totalSpent)}`;
      }

      if (Number(stats.totalDue || 0) > 0) {
        dueBadge.style.display = "inline-block";
        dueBadge.textContent = `Due ৳${formatMoney(stats.totalDue)}`;
      } else {
        dueBadge.style.display = "none";
      }
    }
  }

  function buildInvoiceMessage(order, isDueRequest = false) {
    const orderRef = getOrderRef(order);
    const shareUrl = getOrderShareUrl(order);
    const customerName = order.shippingAddress?.fullName || "Sir/Madam";
    const storeName = activeData?.storeName || "Store";
    const itemsList = (order.items || [])
      .map((it) => {
        const variant = [it.color, it.size].filter(Boolean).join("/");
        return `• ${it.quantity}× ${it.name}${variant ? ` (${variant})` : ""} — ৳${formatMoney(it.lineTotal || it.price * it.quantity)}`;
      })
      .join("\n");

    if (isDueRequest) {
      const lines = [
        `আসসালামু আলাইকুম ${customerName}!`,
        "",
        `🧾 *অর্ডার ইনভয়েস #${orderRef}*`,
        "",
        `📊 *বিল সামারি:*`,
        `• মোট বিল: *৳${formatMoney(order.totalAmount)}*`,
      ];
      if (Number(order.paidAmount || 0) > 0) {
        lines.push(`• পরিশোধিত: *৳${formatMoney(order.paidAmount)}*`);
      }
      lines.push(`• অবশিষ্ট বকেয়া (Due): *৳${formatMoney(order.dueAmount)}*`);
      if (shareUrl) {
        lines.push("");
        lines.push(`🔗 *ইনভয়েস লিংক:*`);
        lines.push(shareUrl);
      }
      lines.push("");
      lines.push(`অনুগ্রহ করে বকেয়া টাকা পরিশোধ করে আমাদের কনফার্ম করুন। ধন্যবাদ — *${storeName}*`);
      return lines.join("\n");
    }

    const lines = [
      `আসসালামু আলাইকুম ${customerName}!`,
      "",
      `🧾 *অর্ডার ইনভয়েস #${orderRef}* (${order.status})`,
    ];
    if (itemsList) lines.push(itemsList);
    lines.push("");
    lines.push(`📊 *বিল সামারি:*`);
    if (Number(order.subtotal || 0) > 0) {
      lines.push(`• সাবটোটাল: ৳${formatMoney(order.subtotal)}`);
    }
    if (Number(order.deliveryCharge || 0) > 0) {
      lines.push(`• ডেলিভারি চার্জ: ৳${formatMoney(order.deliveryCharge)}`);
    }
    if (Number(order.discount || 0) > 0) {
      lines.push(`• ডিসকাউন্ট: -৳${formatMoney(order.discount)}`);
    }
    lines.push(`• মোট বিল: *৳${formatMoney(order.totalAmount)}*`);
    if (Number(order.paidAmount || 0) > 0) {
      lines.push(`• পরিশোধিত: *৳${formatMoney(order.paidAmount)}*`);
    }
    if (Number(order.dueAmount || 0) > 0) {
      lines.push(`• অবশিষ্ট বকেয়া (Due): *৳${formatMoney(order.dueAmount)}*`);
    } else {
      lines.push(`• পেমেন্ট স্ট্যাটাস: *সম্পূর্ণ পরিশোধিত (Paid) ✅*`);
    }
    if (shareUrl) {
      lines.push("");
      lines.push(`🔗 *ইনভয়েস লিংক:*`);
      lines.push(shareUrl);
    }
    lines.push("");
    lines.push(`ধন্যবাদ — *${storeName}*`);
    return lines.join("\n");
  }

  function buildTrackingMessage(order) {
    const storeUrl = (storeConfig.storeUrl || "").replace(/\/+$/, "");
    const orderRef = getOrderRef(order);
    const courier = order.shippingDetails?.courierName || "";
    const tracking =
      order.shippingDetails?.trackingId ||
      order.shippingDetails?.trackingCode ||
      order.shippingDetails?.consignmentId ||
      "";
    const trackLink =
      order.shippingDetails?.trackingUrl ||
      (storeUrl ? `${storeUrl}/track-order${order?._id ? `?id=${encodeURIComponent(order._id)}` : ""}` : "");
    const invoiceLink = getOrderShareUrl(order);

    const lines = [
      `আসসালামু আলাইকুম ${order.shippingAddress?.fullName || ""}!`,
      `আপনার অর্ডার #${orderRef} (৳${formatMoney(order.totalAmount)}) এর বর্তমান স্ট্যাটাস: *${order.status}*।`,
    ];
    if (courier || tracking) {
      lines.push(`কুরিয়ার: ${courier || "Courier"}${tracking ? ` | Tracking/Consignment: ${tracking}` : ""}`);
    }
    if (trackLink) {
      lines.push(`অর্ডার ট্র্যাক করুন: ${trackLink}`);
    }
    if (invoiceLink) {
      lines.push(`ইনভয়েস লিংক: ${invoiceLink}`);
    }
    lines.push(`ধন্যবাদ — *${activeData?.storeName || "Store"}*`);
    return lines.join("\n");
  }

  function renderOrderDetailsDrawerContent() {
    const drawer = document.getElementById("st-wa-details-drawer");
    if (!drawer || !activeData?.latestOrder) return;

    const orders = activeData.orders && activeData.orders.length > 0 ? activeData.orders : [activeData.latestOrder];
    const stats = activeData.stats || {
      totalOrders: orders.length,
      deliveredCount: 0,
      cancelledCount: 0,
      totalSpent: Number(activeData.latestOrder.totalAmount || 0),
      totalPaid: Number(activeData.latestOrder.paidAmount || 0),
      totalDue: Number(activeData.latestOrder.dueAmount || 0),
      totalDiscount: Number(activeData.latestOrder.discount || 0),
    };
    const latest = activeData.latestOrder;

    const ordersHtml = orders
      .map((order) => {
        const ref = getOrderRef(order);
        const shareUrl = getOrderShareUrl(order);
        const tracking =
          order.shippingDetails?.trackingId ||
          order.shippingDetails?.trackingCode ||
          order.shippingDetails?.consignmentId ||
          "";
        const itemsHtml = (order.items || [])
          .map((it) => {
            const variant = [it.color, it.size].filter(Boolean).join(" / ");
            const lineTotal = it.lineTotal ?? Number(it.price || 0) * Number(it.quantity || 1);
            return `<div style="display:flex;justify-content:space-between;gap:8px;padding:3px 0;border-bottom:1px dashed #1e293b;font-size:11px;">
              <span style="overflow:hidden;text-overflow:ellipsis;white-space:nowrap;color:#e2e8f0;" title="${escapeHtml(it.name)}">${it.quantity}× ${escapeHtml(it.name)}${variant ? ` <span style="color:#94a3b8;">(${escapeHtml(variant)})</span>` : ""}</span>
              <span style="color:#4ade80;white-space:nowrap;font-weight:600;">৳${formatMoney(lineTotal)}</span>
            </div>`;
          })
          .join("");

        const statusOptions = ORDER_STATUSES.map(
          (s) => `<option value="${s}" ${order.status === s ? "selected" : ""}>${s}</option>`
        ).join("");

        const hasDue = Number(order.dueAmount || 0) > 0 && order.status !== "Cancelled";
        const payBadge =
          order.status === "Cancelled"
            ? `<span style="background:#7f1d1d;color:#fecaca;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;">Cancelled</span>`
            : hasDue
            ? `<span style="background:#991b1b;color:#fecaca;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;">Due ৳${formatMoney(order.dueAmount)}</span>`
            : `<span style="background:#065f46;color:#a7f3d0;padding:1px 6px;border-radius:999px;font-size:10px;font-weight:700;">Paid</span>`;

        return `
          <div style="background:#0f172a;border:1px solid #1e293b;border-radius:10px;padding:9px;margin-bottom:8px;">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:6px;margin-bottom:5px;flex-wrap:wrap;">
              <div style="display:flex;align-items:center;gap:6px;flex-wrap:wrap;">
                ${
                  shareUrl
                    ? `<a href="${escapeHtml(shareUrl)}" target="_blank" style="color:#38bdf8;font-weight:700;text-decoration:none;font-size:12px;">#${escapeHtml(ref)} ↗</a>`
                    : `<strong style="color:#38bdf8;font-size:12px;">#${escapeHtml(ref)}</strong>`
                }
                <span style="color:#94a3b8;font-size:10px;">${formatDate(order.createdAt)}</span>
                ${payBadge}
              </div>
              <select class="st-order-status-sel" data-order-id="${escapeHtml(order._id)}" style="width:auto !important;max-width:135px;flex:0 0 auto;background:#1e293b;color:#e9edef;border:1px solid #334155;border-radius:6px;padding:2px 6px;font-size:10px;font-weight:600;cursor:pointer;">
                ${statusOptions}
              </select>
            </div>

            <div style="margin:4px 0 6px 0;">
              ${itemsHtml || `<div style="color:#64748b;font-size:11px;">No items</div>`}
            </div>

            <div style="display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:3px 8px;font-size:10.5px;color:#cbd5e1;background:#111b21;border-radius:7px;padding:6px 8px;margin-bottom:6px;">
              <div>Subtotal: <strong>৳${formatMoney(order.subtotal ?? order.totalAmount)}</strong></div>
              <div>Delivery: <strong>৳${formatMoney(order.deliveryCharge || 0)}</strong></div>
              ${
                Number(order.discount || 0) > 0
                  ? `<div style="color:#fbbf24;">Discount${order.couponCode ? ` (${escapeHtml(order.couponCode)})` : ""}: <strong>-৳${formatMoney(order.discount)}</strong></div>`
                  : `<div style="color:#64748b;">Discount: ৳0</div>`
              }
              <div>Total: <strong style="color:#38bdf8;">৳${formatMoney(order.totalAmount)}</strong></div>
              <div style="color:#4ade80;">Paid: <strong>৳${formatMoney(order.paidAmount || 0)}</strong></div>
              <div style="color:${hasDue ? "#f87171" : "#94a3b8"};">Due: <strong>৳${formatMoney(order.dueAmount || 0)}</strong></div>
            </div>

            ${
              order.shippingDetails?.courierName || tracking
                ? `<div style="font-size:10.5px;color:#4ade80;margin-bottom:6px;background:rgba(22,163,74,0.12);border:1px solid rgba(74,222,128,0.28);border-radius:6px;padding:4px 7px;">✅ Booked: <strong>${escapeHtml(order.shippingDetails?.courierName || "Courier")}</strong>${tracking ? ` • <span style="color:#e2e8f0;">${escapeHtml(tracking)}</span>` : ""}</div>`
                : `<div style="display:flex;gap:5px;align-items:center;margin-bottom:6px;">
                    <select class="st-courier-sel" data-order-id="${escapeHtml(order._id)}" style="background:#0f172a;color:#e2e8f0;border:1px solid #334155;border-radius:6px;padding:3px 6px;font-size:10.5px;outline:none;cursor:pointer;">
                      <option value="steadfast">Steadfast</option>
                      <option value="pathao">Pathao</option>
                      <option value="redx">RedX</option>
                    </select>
                    <button type="button" class="st-book-courier-btn" data-order-id="${escapeHtml(order._id)}" style="background:#ea580c;color:#fff;border:none;border-radius:6px;padding:4px 8px;font-size:10.5px;font-weight:700;cursor:pointer;">📦 Book Courier</button>
                  </div>`
            }

            <div style="display:flex;gap:5px;flex-wrap:wrap;">
              ${
                shareUrl
                  ? `<button type="button" class="st-copy-inv-btn" data-url="${escapeHtml(shareUrl)}" style="background:#1e293b;color:#e2e8f0;border:1px solid #334155;border-radius:6px;padding:4px 7px;font-size:10.5px;font-weight:600;cursor:pointer;">📋 Copy Link</button>`
                  : ""
              }
              <button type="button" class="st-send-inv-btn" data-order-id="${escapeHtml(order._id)}" style="background:#2563eb;color:#fff;border:none;border-radius:6px;padding:4px 7px;font-size:10.5px;font-weight:600;cursor:pointer;">📤 Send Invoice</button>
              <button type="button" class="st-send-track-btn" data-order-id="${escapeHtml(order._id)}" style="background:#0284c7;color:#fff;border:none;border-radius:6px;padding:4px 7px;font-size:10.5px;font-weight:600;cursor:pointer;">🚚 Tracking</button>
              <button type="button" class="st-edit-ord-btn" data-order-id="${escapeHtml(order._id)}" style="background:#4f46e5;color:#fff;border:none;border-radius:6px;padding:4px 7px;font-size:10.5px;font-weight:600;cursor:pointer;">✏️ Edit</button>
              ${
                hasDue
                  ? `<button type="button" class="st-req-due-btn" data-order-id="${escapeHtml(order._id)}" style="background:#dc2626;color:#fff;border:none;border-radius:6px;padding:4px 7px;font-size:10.5px;font-weight:700;cursor:pointer;">⚠️ Request Due</button>`
                  : ""
              }
            </div>
          </div>
        `;
      })
      .join("");

    drawer.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;border-bottom:1px solid #2a3942;padding-bottom:6px;">
        <div>
          <strong style="color:#38bdf8;font-size:13px;">🧾 Customer Orders & Invoices</strong>
          <div style="font-size:10.5px;color:#94a3b8;">${escapeHtml(latest.shippingAddress?.fullName || "Customer")} • ${escapeHtml(formatCopyablePhone(latest.shippingAddress?.phone || lastPhone))}</div>
        </div>
        <button id="st-close-drawer" type="button" style="background:transparent;border:none;color:#8696a0;cursor:pointer;font-size:15px;">✕</button>
      </div>

      <div style="display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:5px;margin-bottom:8px;text-align:center;">
        <div style="background:#0f172a;border:1px solid #1e293b;border-radius:8px;padding:5px 4px;">
          <div style="font-size:9.5px;color:#94a3b8;">Orders</div>
          <div style="font-size:12px;font-weight:700;color:#e2e8f0;">${stats.totalOrders}</div>
        </div>
        <div style="background:#0f172a;border:1px solid #1e293b;border-radius:8px;padding:5px 4px;">
          <div style="font-size:9.5px;color:#94a3b8;">Value</div>
          <div style="font-size:12px;font-weight:700;color:#38bdf8;">৳${formatMoney(stats.totalSpent)}</div>
        </div>
        <div style="background:#0f172a;border:1px solid #1e293b;border-radius:8px;padding:5px 4px;">
          <div style="font-size:9.5px;color:#94a3b8;">Paid</div>
          <div style="font-size:12px;font-weight:700;color:#4ade80;">৳${formatMoney(stats.totalPaid)}</div>
        </div>
        <div style="background:#0f172a;border:1px solid ${stats.totalDue > 0 ? "#991b1b" : "#1e293b"};border-radius:8px;padding:5px 4px;">
          <div style="font-size:9.5px;color:#94a3b8;">Due</div>
          <div style="font-size:12px;font-weight:700;color:${stats.totalDue > 0 ? "#f87171" : "#94a3b8"};">৳${formatMoney(stats.totalDue)}</div>
        </div>
      </div>

      ${
        latest.shippingAddress?.street || latest.shippingAddress?.city
          ? `<div style="font-size:10.5px;color:#94a3b8;margin-bottom:8px;">📍 ${escapeHtml([latest.shippingAddress?.street, latest.shippingAddress?.city, latest.shippingAddress?.division].filter(Boolean).join(", "))}</div>`
          : ""
      }

      <div>${ordersHtml}</div>
    `;

    drawer.querySelector("#st-close-drawer")?.addEventListener("click", () => drawer.remove());

    drawer.querySelectorAll(".st-order-status-sel").forEach((sel) => {
      sel.addEventListener("change", async (e) => {
        const oid = e.target.getAttribute("data-order-id");
        if (oid) await updateOrderStatus(oid, e.target.value);
      });
    });

    drawer.querySelectorAll(".st-copy-inv-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const url = btn.getAttribute("data-url");
        if (!url) return;
        try {
          await navigator.clipboard.writeText(url);
          const orig = btn.textContent;
          btn.textContent = "✓ Copied";
          showToast("✓ Invoice link copied!");
          setTimeout(() => {
            btn.textContent = orig;
          }, 1500);
        } catch {
          showToast("Failed to copy link", true);
        }
      });
    });

    drawer.querySelectorAll(".st-send-inv-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const oid = btn.getAttribute("data-order-id");
        const ord = orders.find((o) => String(o._id) === String(oid));
        if (!ord) return;
        insertIntoComposer(buildInvoiceMessage(ord, false));
        showToast("✓ Invoice message pasted — press Enter to send!");
      });
    });

    drawer.querySelectorAll(".st-send-track-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const oid = btn.getAttribute("data-order-id");
        const ord = orders.find((o) => String(o._id) === String(oid));
        if (!ord) return;
        insertIntoComposer(buildTrackingMessage(ord));
        showToast("✓ Tracking message pasted — press Enter to send!");
      });
    });

    drawer.querySelectorAll(".st-book-courier-btn").forEach((btn) => {
      btn.addEventListener("click", async () => {
        const oid = btn.getAttribute("data-order-id");
        if (!oid) return;
        const sel = drawer.querySelector(`.st-courier-sel[data-order-id="${oid}"]`);
        const provider = sel ? sel.value : "steadfast";
        const providerLabel = provider === "pathao" ? "Pathao" : provider === "redx" ? "RedX" : "Steadfast";

        const origText = btn.textContent;
        btn.disabled = true;
        btn.textContent = `Booking ${providerLabel}...`;

        try {
          const res = await chrome.runtime.sendMessage({
            type: "BOOK_COURIER",
            orderId: oid,
            provider,
          });

          const firstResult = Array.isArray(res?.data?.results) ? res.data.results[0] : null;
          if (res?.ok && (!firstResult || firstResult.success !== false)) {
            showToast(`✓ Order booked with ${providerLabel}!`);
            if (lastPhone) {
              await fetchAndRenderOrders(lastPhone, true);
              renderOrderDetailsDrawerContent();
            }
          } else {
            const errMsg =
              firstResult?.message ||
              res?.data?.message ||
              res?.message ||
              `Failed to book with ${providerLabel}`;
            showToast(`✗ ${errMsg}`, true);
            btn.disabled = false;
            btn.textContent = origText;
          }
        } catch (err) {
          showToast(`✗ ${err?.message || "Courier booking error"}`, true);
          btn.disabled = false;
          btn.textContent = origText;
        }
      });
    });

    drawer.querySelectorAll(".st-edit-ord-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const oid = btn.getAttribute("data-order-id");
        const ord = orders.find((o) => String(o._id) === String(oid));
        if (ord) {
          drawer.remove();
          toggleCreateManualOrderDrawer(ord);
        }
      });
    });

    drawer.querySelectorAll(".st-req-due-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const oid = btn.getAttribute("data-order-id");
        const ord = orders.find((o) => String(o._id) === String(oid));
        if (!ord) return;
        insertIntoComposer(buildInvoiceMessage(ord, true));
        showToast("✓ Due payment request pasted — press Enter to send!");
      });
    });
  }

  function toggleOrderDetailsDrawer() {
    const existing = document.getElementById("st-wa-details-drawer");
    if (existing) {
      existing.remove();
      return;
    }
    document.getElementById("st-wa-create-order-drawer")?.remove();
    if (!activeData?.latestOrder) return;

    const drawer = document.createElement("div");
    drawer.id = "st-wa-details-drawer";
    Object.assign(drawer.style, {
      position: "fixed",
      top: "112px",
      right: "18px",
      zIndex: "99998",
      width: "390px",
      maxWidth: "calc(100vw - 36px)",
      maxHeight: "min(520px, calc(100vh - 140px))",
      overflowY: "auto",
      background: "#111b21",
      color: "#e9edef",
      border: "1px solid #2a3942",
      borderRadius: "12px",
      padding: "12px",
      fontFamily: "system-ui, -apple-system, sans-serif",
      fontSize: "12px",
      boxShadow: "0 12px 32px rgba(0,0,0,0.45)",
    });

    document.body.appendChild(drawer);
    renderOrderDetailsDrawerContent();
  }

  function getActiveChatName() {
    const ignored = /^(contact info|business info|profile details|profile photo|click here for contact info|last seen|online|typing|search|menu|voice call|video call)$/i;
    const header = document.querySelector("#main header");
    if (header) {
      for (const el of header.querySelectorAll('span[dir="auto"], [title]')) {
        const txt = (el.getAttribute("title") || el.textContent || "").trim();
        if (txt && !ignored.test(txt) && !extractPhoneFromText(txt)) {
          return txt;
        }
      }
    }
    return "";
  }

  function toggleCreateManualOrderDrawer(existingOrder = null) {
    const existing = document.getElementById("st-wa-create-order-drawer");
    if (existing) {
      existing.remove();
      if (!existingOrder) return;
    }
    document.getElementById("st-wa-details-drawer")?.remove();

    const isEdit = !!(existingOrder && existingOrder._id);
    const prevAddr = isEdit
      ? existingOrder.shippingAddress || {}
      : activeData?.latestOrder?.shippingAddress || {};
    const defaultPhone = isEdit
      ? prevAddr.phone || formatCopyablePhone(lastPhone)
      : formatCopyablePhone(lastPhone || prevAddr.phone || "");
    const defaultName = prevAddr.fullName || getActiveChatName() || "";
    const defaultEmail = prevAddr.email || "";
    const defaultStreet = prevAddr.street || "";
    const defaultPayMethod = isEdit ? existingOrder.paymentMethod || "COD" : "COD";
    const defaultPayStatus = isEdit ? existingOrder.paymentStatus || "Pending" : "Pending";
    const defaultStatus = isEdit ? existingOrder.status || "Order Placed" : "Confirmed";
    const defaultDelivery = isEdit ? Number(existingOrder.deliveryCharge ?? 120) : 120;
    const defaultDiscount = isEdit ? Number(existingOrder.couponDiscountAmount ?? existingOrder.discount ?? 0) : 0;
    const defaultNote = isEdit ? existingOrder.internalNote || "" : "";

    const drawer = document.createElement("div");
    drawer.id = "st-wa-create-order-drawer";
    Object.assign(drawer.style, {
      position: "fixed",
      top: "112px",
      right: "18px",
      zIndex: "99998",
      width: "400px",
      maxWidth: "calc(100vw - 36px)",
      maxHeight: "min(560px, calc(100vh - 135px))",
      overflowY: "auto",
      background: "#111b21",
      color: "#e9edef",
      border: "1px solid #2a3942",
      borderRadius: "12px",
      padding: "12px",
      fontFamily: "system-ui, -apple-system, sans-serif",
      fontSize: "12px",
      boxShadow: "0 12px 32px rgba(0,0,0,0.5)",
    });

    const inpStyle =
      "width:100%;box-sizing:border-box;padding:5px 7px;border-radius:6px;border:1px solid #3b4a54;background:#202c33;color:#e9edef;font-size:11.5px;";
    const lblStyle = "font-size:10px;color:#8696a0;margin-bottom:2px;display:block;";

    drawer.innerHTML = `
      <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;border-bottom:1px solid #2a3942;padding-bottom:6px;">
        <strong style="color:#fb923c;font-size:13px;">${isEdit ? `✏️ Edit Order #${escapeHtml(getOrderRef(existingOrder))}` : "🛒 Create Manual Order"}</strong>
        <button id="st-close-mo" type="button" style="background:transparent;border:none;color:#8696a0;cursor:pointer;font-size:15px;">✕</button>
      </div>

      <div style="display:flex;flex-direction:column;gap:7px;">
        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
          <div>
            <label style="${lblStyle}">Full Name *</label>
            <input id="st-mo-name" type="text" value="${escapeHtml(defaultName)}" placeholder="Customer Name" style="${inpStyle}" />
          </div>
          <div>
            <label style="${lblStyle}">WhatsApp # / @user (comma) *</label>
            <input id="st-mo-phone" type="text" value="${escapeHtml(defaultPhone)}" placeholder="017..., @username" style="${inpStyle}" />
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
          <div>
            <label style="${lblStyle}">Street Address *</label>
            <input id="st-mo-street" type="text" value="${escapeHtml(defaultStreet)}" placeholder="123 Road, Area, City" style="${inpStyle}" />
          </div>
          <div>
            <label style="${lblStyle}">Email(s) (comma-separated)</label>
            <input id="st-mo-email" type="text" value="${escapeHtml(defaultEmail)}" placeholder="a@gmail.com, b@gmail.com" style="${inpStyle}" />
          </div>
        </div>

        <div style="background:#0b141a;border:1px solid #1f2c34;border-radius:8px;padding:7px;position:relative;">
          <label style="${lblStyle}">Search & Add Product *</label>
          <input id="st-mo-prod-search" type="text" placeholder="Type product name or SKU..." autocomplete="off" style="${inpStyle}" />
          <div id="st-mo-search-results" style="display:none;max-height:150px;overflow-y:auto;background:#111b21;border:1px solid #334155;border-radius:6px;margin-top:4px;"></div>
          <div id="st-mo-selected-items" style="margin-top:6px;display:flex;flex-direction:column;gap:5px;"></div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:6px;">
          <div>
            <label style="${lblStyle}">Payment Method</label>
            <select id="st-mo-paymethod" style="${inpStyle}">
              ${["COD", "bKash", "Nagad", "Bank", "Credit"]
                .map((m) => `<option value="${m}" ${defaultPayMethod === m ? "selected" : ""}>${m}</option>`)
                .join("")}
            </select>
          </div>
          <div>
            <label style="${lblStyle}">Payment Status</label>
            <select id="st-mo-paystatus" style="${inpStyle}">
              ${["Pending", "Paid", "Failed"]
                .map((ps) => `<option value="${ps}" ${defaultPayStatus === ps ? "selected" : ""}>${ps}</option>`)
                .join("")}
            </select>
          </div>
          <div>
            <label style="${lblStyle}">Order Status</label>
            <select id="st-mo-status" style="${inpStyle}">
              ${ORDER_STATUSES.map((s) => `<option value="${s}" ${defaultStatus === s ? "selected" : ""}>${s}</option>`).join("")}
            </select>
          </div>
        </div>

        <div style="display:grid;grid-template-columns:1fr 1fr;gap:6px;">
          <div>
            <label style="${lblStyle}">Delivery Charge (৳)</label>
            <input id="st-mo-delivery" type="number" min="0" value="${defaultDelivery}" style="${inpStyle}" />
          </div>
          <div>
            <label style="${lblStyle}">Discount Amount (৳)</label>
            <input id="st-mo-discount" type="number" min="0" value="${defaultDiscount}" style="${inpStyle}" />
          </div>
        </div>

        <div>
          <label style="${lblStyle}">Internal Note</label>
          <input id="st-mo-note" type="text" value="${escapeHtml(defaultNote)}" placeholder="e.g. Customer requested urgent delivery" style="${inpStyle}" />
        </div>

        <div style="background:#0f172a;border:1px solid #1e293b;border-radius:8px;padding:7px 9px;display:flex;justify-content:space-between;align-items:center;font-size:11.5px;">
          <span style="color:#94a3b8;">Subtotal: <strong id="st-mo-subtotal" style="color:#e2e8f0;">৳0</strong></span>
          <span style="color:#fb923c;font-weight:700;">Grand Total: <strong id="st-mo-gtotal">৳${formatMoney(defaultDelivery)}</strong></span>
        </div>

        <label style="display:flex;align-items:center;gap:6px;font-size:11px;color:#cbd5e1;cursor:pointer;">
          <input id="st-mo-autopaste" type="checkbox" ${isEdit ? "" : "checked"} />
          অর্ডার সেভ করেই ইনভয়েস লিংক WhatsApp চ্যাটে পেস্ট করো
        </label>

        <button id="st-mo-submit" type="button" style="background:${isEdit ? "#4f46e5" : "#ea580c"};color:#fff;border:none;border-radius:8px;padding:8px;font-weight:700;font-size:12px;cursor:pointer;">
          ${isEdit ? "✓ Update Order" : "✓ Create Order"}
        </button>
      </div>
    `;

    document.body.appendChild(drawer);
    drawer.querySelector("#st-close-mo")?.addEventListener("click", () => drawer.remove());

    const selectedItems = isEdit && Array.isArray(existingOrder.items)
      ? existingOrder.items.map((it) => ({
          product: it.product || "",
          name: it.name || "Item",
          quantity: Number(it.quantity || 1),
          price: Number(it.price || 0),
          color: it.color || "",
          size: it.size || "",
          image: it.image || "",
        }))
      : [];
    const searchInput = drawer.querySelector("#st-mo-prod-search");
    const resultsEl = drawer.querySelector("#st-mo-search-results");
    const itemsEl = drawer.querySelector("#st-mo-selected-items");

    function recalcTotals() {
      const subtotal = selectedItems.reduce((s, it) => s + Number(it.price || 0) * Number(it.quantity || 1), 0);
      const delivery = Math.max(0, Number(drawer.querySelector("#st-mo-delivery").value || 0));
      const discount = Math.max(0, Number(drawer.querySelector("#st-mo-discount").value || 0));
      const gTotal = Math.max(0, subtotal + delivery - discount);
      drawer.querySelector("#st-mo-subtotal").textContent = `৳${formatMoney(subtotal)}`;
      drawer.querySelector("#st-mo-gtotal").textContent = `৳${formatMoney(gTotal)}`;
    }

    function renderSelectedItems() {
      if (selectedItems.length === 0) {
        itemsEl.innerHTML = `<div style="color:#64748b;font-size:11px;text-align:center;padding:4px;">Search & click a product above to add</div>`;
        recalcTotals();
        return;
      }
      itemsEl.innerHTML = selectedItems
        .map(
          (it, idx) => `
          <div style="display:grid;grid-template-columns:1fr 48px 72px 22px;gap:4px;align-items:center;background:#111b21;border:1px solid #1e293b;border-radius:6px;padding:4px 6px;">
            <span style="font-size:11px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;" title="${escapeHtml(it.name)}">${escapeHtml(it.name)}</span>
            <input type="number" min="1" value="${it.quantity}" data-idx="${idx}" class="st-mo-qty" style="${inpStyle}padding:3px 5px;" />
            <input type="number" min="0" value="${it.price}" data-idx="${idx}" class="st-mo-price" style="${inpStyle}padding:3px 5px;" />
            <button type="button" data-idx="${idx}" class="st-mo-rm" style="background:transparent;border:none;color:#f87171;cursor:pointer;font-size:13px;padding:0;">✕</button>
          </div>
        `
        )
        .join("");

      itemsEl.querySelectorAll(".st-mo-qty").forEach((el) => {
        el.addEventListener("input", () => {
          selectedItems[Number(el.getAttribute("data-idx"))].quantity = Math.max(1, Number(el.value || 1));
          recalcTotals();
        });
      });
      itemsEl.querySelectorAll(".st-mo-price").forEach((el) => {
        el.addEventListener("input", () => {
          selectedItems[Number(el.getAttribute("data-idx"))].price = Math.max(0, Number(el.value || 0));
          recalcTotals();
        });
      });
      itemsEl.querySelectorAll(".st-mo-rm").forEach((el) => {
        el.addEventListener("click", () => {
          selectedItems.splice(Number(el.getAttribute("data-idx")), 1);
          renderSelectedItems();
        });
      });
      recalcTotals();
    }

    renderSelectedItems();

    let searchTimer = null;
    async function runProductSearch(q) {
      resultsEl.style.display = "block";
      resultsEl.innerHTML = `<div style="padding:6px;color:#94a3b8;font-size:11px;">Searching...</div>`;
      const res = await chrome.runtime.sendMessage({ type: "SEARCH_STORE_PRODUCTS", query: q });
      const prods = res?.ok && Array.isArray(res.data?.products) ? res.data.products : [];
      if (prods.length === 0) {
        resultsEl.innerHTML = `<div style="padding:6px;color:#94a3b8;font-size:11px;">No products found</div>`;
        return;
      }
      resultsEl.innerHTML = prods
        .map(
          (p, i) => `
          <div class="st-mo-pick" data-pidx="${i}" style="display:flex;justify-content:space-between;align-items:center;gap:6px;padding:6px 8px;border-bottom:1px solid #1e293b;cursor:pointer;">
            <div style="min-width:0;">
              <div style="font-weight:600;color:#e2e8f0;font-size:11.5px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;">${escapeHtml(p.name)}</div>
              <div style="font-size:10px;color:#94a3b8;">SKU: ${escapeHtml(p.sku || "None")} • Stock: ${p.stock}</div>
            </div>
            <span style="color:#fb923c;font-weight:700;white-space:nowrap;">৳${formatMoney(p.price)}</span>
          </div>
        `
        )
        .join("");

      resultsEl.querySelectorAll(".st-mo-pick").forEach((el) => {
        el.addEventListener("click", () => {
          const p = prods[Number(el.getAttribute("data-pidx"))];
          if (!p) return;
          const existingIdx = selectedItems.findIndex((it) => it.product === p._id);
          if (existingIdx >= 0) {
            selectedItems[existingIdx].quantity += 1;
          } else {
            selectedItems.push({
              product: p._id,
              name: p.name,
              quantity: 1,
              price: p.price,
              image: p.image || "",
            });
          }
          resultsEl.style.display = "none";
          searchInput.value = "";
          renderSelectedItems();
        });
      });
    }

    searchInput.addEventListener("input", () => {
      clearTimeout(searchTimer);
      searchTimer = setTimeout(() => runProductSearch(searchInput.value.trim()), 300);
    });
    searchInput.addEventListener("focus", () => {
      if (resultsEl.innerHTML === "") runProductSearch(searchInput.value.trim());
      else resultsEl.style.display = "block";
    });

    drawer.querySelector("#st-mo-delivery").addEventListener("input", recalcTotals);
    drawer.querySelector("#st-mo-discount").addEventListener("input", recalcTotals);

    drawer.querySelector("#st-mo-submit").addEventListener("click", async () => {
      const fullName = drawer.querySelector("#st-mo-name").value.trim();
      const phone = drawer.querySelector("#st-mo-phone").value.trim();
      const email = drawer.querySelector("#st-mo-email").value.trim();
      const street = drawer.querySelector("#st-mo-street").value.trim();
      const paymentMethod = drawer.querySelector("#st-mo-paymethod").value;
      const paymentStatus = drawer.querySelector("#st-mo-paystatus").value;
      const status = drawer.querySelector("#st-mo-status").value;
      const deliveryCharge = Number(drawer.querySelector("#st-mo-delivery").value || 0);
      const couponDiscountAmount = Number(drawer.querySelector("#st-mo-discount").value || 0);
      const internalNote = drawer.querySelector("#st-mo-note").value.trim();
      const autoPaste = drawer.querySelector("#st-mo-autopaste").checked;

      if (!fullName || !phone || !street || selectedItems.length === 0) {
        showToast("Full Name, Phone, Street Address & at least 1 product required", true);
        return;
      }

      const btn = drawer.querySelector("#st-mo-submit");
      btn.disabled = true;
      btn.textContent = isEdit ? "Updating Order..." : "Creating Order...";

      const res = await chrome.runtime.sendMessage({
        type: isEdit ? "UPDATE_MANUAL_ORDER" : "CREATE_MANUAL_ORDER",
        payload: {
          ...(isEdit ? { orderId: existingOrder._id } : {}),
          shippingAddress: { fullName, phone, email, street },
          items: selectedItems,
          paymentMethod,
          paymentStatus,
          status,
          deliveryCharge,
          couponDiscountAmount,
          internalNote,
        },
      });

      if (res?.ok && res.data?.ok && res.data.order) {
        const savedOrd = res.data.order;
        drawer.remove();
        showToast(isEdit ? `✓ Order #${savedOrd.shortId} updated!` : `✓ Order #${savedOrd.shortId} created!`);

        if (autoPaste) {
          insertIntoComposer(buildInvoiceMessage(savedOrd, false));
        }

        // Refresh customer's order list immediately
        lastPhone = "";
        refreshActiveCustomer();
      } else {
        btn.disabled = false;
        btn.textContent = isEdit ? "✓ Update Order" : "✓ Create Order";
        showToast(res?.data?.message || (isEdit ? "Failed to update order" : "Failed to create order"), true);
      }
    });
  }

  async function refreshActiveCustomer() {
    const bar = ensureBar();
    const copyBtn = bar.querySelector("#st-wa-copy-phone-btn");
    const newOrderBtn = bar.querySelector("#st-wa-new-order-btn");
    const phone = getActiveChatPhone();
    const chatName = getActiveChatName();
    if (!phone) {
      if (chatName) {
        if (lastPhone !== `__name__:${chatName}`) {
          lastPhone = `__name__:${chatName}`;
          activeData = null;
          copyBtn.style.display = "none";
          newOrderBtn.style.display = "inline-block";
          document.getElementById("st-wa-details-drawer")?.remove();
          document.getElementById("st-wa-create-order-drawer")?.remove();
          renderBarState();
          bar.querySelector("#st-wa-summary").textContent = `${chatName} (Click name for #)`;
        }
        return;
      }
      if (lastPhone) {
        lastPhone = "";
        activeData = null;
        copyBtn.style.display = "none";
        newOrderBtn.style.display = "none";
        document.getElementById("st-wa-details-drawer")?.remove();
        document.getElementById("st-wa-create-order-drawer")?.remove();
        renderBarState();
      }
      return;
    }

    if (phone === lastPhone) return;
    lastPhone = phone;
    copyBtn.style.display = "inline-block";
    newOrderBtn.style.display = "inline-block";
    document.getElementById("st-wa-details-drawer")?.remove();
    document.getElementById("st-wa-create-order-drawer")?.remove();

    bar.querySelector("#st-wa-summary").textContent = `Checking ${phone}...`;

    const res = await chrome.runtime.sendMessage({
      type: "FETCH_CUSTOMER_ORDERS",
      phone,
    });

    if (res?.ok && res.data?.ok) {
      activeData = res.data;
      renderBarState();
    } else if (res?.status === 401) {
      activeData = null;
      renderBarState();
      bar.querySelector("#st-wa-summary").textContent = "Login as Store Admin";
    } else {
      activeData = null;
      renderBarState();
    }
  }

  async function init() {
    const res = await chrome.runtime.sendMessage({ type: "GET_STORE_CONFIG" });
    if (res?.ok && res.config) {
      storeConfig = res.config;
    }
    chrome.storage.onChanged.addListener((changes) => {
      if (changes.storeConfig?.newValue) {
        storeConfig = changes.storeConfig.newValue;
      }
    });
    ensureBar();
    setInterval(refreshActiveCustomer, 2500);

    // Auto-mark order as contacted (max 1 call per order per day) when admin sends a WhatsApp message
    const markedContactedToday = new Set();
    async function markActiveOrderContacted() {
      const orderId = activeData?.latestOrder?._id;
      if (!orderId) return;
      const key = `${new Date().toISOString().slice(0, 10)}:${orderId}`;
      if (markedContactedToday.has(key)) return;
      markedContactedToday.add(key);
      const res = await chrome.runtime.sendMessage({
        type: "UPDATE_ORDER_STATUS",
        orderId,
        markContacted: true,
      });
      if (res?.ok && res.data?.ok) {
        showToast("✓ Marked customer contacted today");
      }
    }

    document.addEventListener(
      "keydown",
      (e) => {
        if (e.key === "Enter" && !e.shiftKey) {
          const target = e.target;
          if (target && target.closest?.("#main footer") && (target.textContent || "").trim().length > 0) {
            markActiveOrderContacted();
          }
        }
      },
      true
    );

    document.addEventListener(
      "click",
      (e) => {
        const target = e.target;
        if (
          target &&
          target.closest?.('#main footer button[aria-label*="Send"], #main footer [data-icon="send"], #main footer [data-icon="wds-ic-send-filled"]')
        ) {
          markActiveOrderContacted();
        }
      },
      true
    );
  }

  const boot = setInterval(() => {
    if (document.querySelector("#pane-side") || document.querySelector("#app")) {
      clearInterval(boot);
      init();
    }
  }, 1500);
})();
