/* Donut Watch — FamPay/UPI checkout drop-in (prepared 2026-12-25).
 *
 * Works with the existing subscription page:
 *   window.DonutWatchCheckout.open({ planId, cycle, optionLabel })
 *     planId:      "single" | "combo" | "all-inclusive"   (PLANS[].id)
 *     cycle:       "monthly" | "yearly"
 *     optionLabel: selectedOptions[planId], e.g. "Anime" or "Anime + Cinema"
 *
 * The amount shown comes from the server-created invoice, never from this
 * file. Prices are validated again in Supabase (create_watch_invoice).
 *
 * BEFORE GOING LIVE: set CONFIG.upiId to Ariv's real FamPay/UPI ID.
 * Until then checkout refuses to create invoices, so nobody can pay into
 * the void.
 */
(() => {
  "use strict";

  const CONFIG = {
    // ⚠️ PLACEHOLDER — replace with Ariv's FamPay/UPI ID exactly as shown
    // in his FamPay app. Do not guess this value.
    upiId: "8928426270@fam",
    payeeName: "Donut Studio",
    pollEveryMs: 5000,
    pollTimeoutMs: 10 * 60 * 1000,
  };

  const PLAN_NAMES = {
    "single": "Single Plan",
    "combo": "Combo Plan",
    "all-inclusive": "All Inclusive",
  };

  let layer = null;
  let pollTimer = null;
  let currentInvoice = null;

  const esc = (value) => String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

  const rupees = (paise) => `₹${(Number(paise) / 100).toLocaleString("en-IN")}`;

  function ensureLayer() {
    if (layer) return layer;
    layer = document.createElement("div");
    layer.className = "dw-checkout-layer";
    layer.hidden = true;
    layer.innerHTML = `
      <section class="dw-checkout" role="dialog" aria-modal="true"
               aria-labelledby="dw-checkout-title" tabindex="-1">
        <button type="button" class="dw-checkout-close" aria-label="Close">×</button>
        <div class="dw-checkout-body"></div>
      </section>`;
    document.body.appendChild(layer);
    layer.querySelector(".dw-checkout-close").addEventListener("click", close);
    layer.addEventListener("click", (event) => {
      if (event.target === layer) close();
    });
    document.addEventListener("keydown", (event) => {
      if (event.key === "Escape" && layer && !layer.hidden) close();
    });
    return layer;
  }

  function show(html) {
    const root = ensureLayer();
    root.querySelector(".dw-checkout-body").innerHTML = html;
    root.hidden = false;
    root.querySelector(".dw-checkout")?.focus({ preventScroll: true });
  }

  function close() {
    stopPolling();
    if (layer) layer.hidden = true;
  }

  function stopPolling() {
    if (pollTimer) window.clearInterval(pollTimer);
    pollTimer = null;
  }

  function message(title, copy, extra = "") {
    show(`
      <h2 id="dw-checkout-title">${esc(title)}</h2>
      <p class="dw-checkout-copy">${esc(copy)}</p>
      ${extra}`);
  }

  async function open({ planId, cycle, optionLabel } = {}) {
    stopPolling();
    currentInvoice = null;

    if (!PLAN_NAMES[planId] || !["monthly", "yearly"].includes(cycle)) {
      message("Something went wrong", "That plan could not be found. Please refresh and try again.");
      return;
    }
    if (CONFIG.upiId.startsWith("REPLACE_WITH")) {
      message(
        "Payments opening soon",
        "Online payment is not switched on yet, so no invoice was created and nothing is due today.",
      );
      return;
    }

    const account = window.DonutAccount;
    const client = account?.getClient?.();
    const user = account?.getUser?.();
    if (!client || !user || !account.getUserId?.()) {
      message(
        "Sign in first",
        "Your subscription is tied to your Donut Studio account, so sign in before buying. Then tap Buy Now again.",
        `<button type="button" class="dw-checkout-cta" id="dw-checkout-signin">Sign in</button>`,
      );
      document.getElementById("dw-checkout-signin")?.addEventListener("click", () => {
        close();
        account?.open?.("signin");
      });
      return;
    }

    const categories = String(optionLabel ?? "")
      .split("+")
      .map((part) => part.trim())
      .filter(Boolean);

    message("Creating your invoice…", "One moment — locking in your plan and price.");

    const { data, error } = await client.rpc("create_watch_invoice", {
      p_plan_id: planId,
      p_billing_cycle: cycle,
      p_categories: categories,
    });

    if (error || !data || data.status === "rejected" || !data.invoice) {
      message(
        "Could not create invoice",
        "Please check you are signed in and try again. If it keeps failing, contact Donut Studio support.",
      );
      return;
    }

    currentInvoice = data.invoice;
    renderPayment(client);
  }

  function upiLink(invoice) {
    const params = new URLSearchParams({
      pa: CONFIG.upiId,
      pn: CONFIG.payeeName,
      am: (Number(invoice.amount_paise) / 100).toFixed(2),
      cu: "INR",
      tn: `Donut Watch ${invoice.id}`,
    });
    return `upi://pay?${params.toString()}`;
  }

  function renderPayment(client) {
    const invoice = currentInvoice;
    const planName = PLAN_NAMES[invoice.plan_id];
    const period = invoice.billing_cycle === "yearly" ? "year" : "month";
    const expires = new Date(invoice.expires_at).toLocaleString("en-IN", {
      day: "numeric", month: "short", hour: "numeric", minute: "2-digit",
    });

    show(`
      <p class="dw-checkout-kicker">${esc(planName)} · ${esc(invoice.categories.join(" + "))}</p>
      <h2 id="dw-checkout-title">Pay ${esc(rupees(invoice.amount_paise))} <span class="dw-checkout-period">/ ${period}</span></h2>
      <div class="dw-checkout-summary">
        <div class="dw-checkout-row"><span>Invoice</span><strong class="dw-checkout-mono">${esc(invoice.id)}</strong></div>
        <div class="dw-checkout-row"><span>Devices</span><strong>${esc(invoice.device_limit)}</strong></div>
        <div class="dw-checkout-row"><span>Pay before</span><strong>${esc(expires)}</strong></div>
      </div>
      <label class="dw-checkout-label" for="dw-checkout-upi">Pay to this FamPay / UPI ID</label>
      <div class="dw-checkout-copyrow">
        <input id="dw-checkout-upi" class="dw-checkout-input" readonly value="${esc(CONFIG.upiId)}">
        <button type="button" class="dw-checkout-ghost" id="dw-checkout-copy">Copy</button>
      </div>
      <a class="dw-checkout-cta dw-checkout-paylink" href="${esc(upiLink(invoice))}">Pay with UPI app</a>
      <p class="dw-checkout-copy">After paying, paste the 12-digit UTR from your payment receipt below. Your subscription activates automatically once the payment is verified — usually within a few minutes.</p>
      <label class="dw-checkout-label" for="dw-checkout-utr">UTR number</label>
      <input id="dw-checkout-utr" class="dw-checkout-input dw-checkout-mono"
             inputmode="numeric" autocomplete="off" maxlength="12"
             placeholder="12-digit UTR">
      <p class="dw-checkout-error" id="dw-checkout-error" hidden></p>
      <button type="button" class="dw-checkout-cta" id="dw-checkout-submit">I have paid — verify</button>
    `);

    document.getElementById("dw-checkout-copy")?.addEventListener("click", async (event) => {
      try {
        await navigator.clipboard.writeText(CONFIG.upiId);
        event.currentTarget.textContent = "Copied";
      } catch {
        document.getElementById("dw-checkout-upi")?.select();
      }
    });

    document.getElementById("dw-checkout-submit")?.addEventListener("click", () => {
      submitUtr(client);
    });
  }

  async function submitUtr(client) {
    const input = document.getElementById("dw-checkout-utr");
    const errorBox = document.getElementById("dw-checkout-error");
    const button = document.getElementById("dw-checkout-submit");
    const utr = String(input?.value ?? "").replace(/\s+/g, "");

    const fail = (text) => {
      if (errorBox) {
        errorBox.textContent = text;
        errorBox.hidden = false;
      }
    };

    if (!/^[0-9]{12}$/.test(utr)) {
      fail("Enter the exact 12-digit UTR from your payment receipt.");
      input?.focus();
      return;
    }

    if (button) {
      button.disabled = true;
      button.textContent = "Submitting…";
    }

    const { data, error } = await client.rpc("submit_watch_utr", {
      p_invoice_id: currentInvoice.id,
      p_utr: utr,
    });

    if (error || !data || data.status !== "submitted") {
      const reasons = {
        invalid_utr: "That UTR does not look right — it should be exactly 12 digits.",
        utr_already_used: "That UTR has already been used for another purchase and cannot be reused.",
        utr_already_submitted: "A different UTR is already submitted for this invoice. Contact support if you paid again.",
        invoice_expired: "This invoice has expired. Close this and tap Buy Now to create a fresh one.",
        already_paid: "This invoice is already paid — your subscription should be active.",
      };
      fail(reasons[data?.reason] ?? "Could not submit the UTR. Please try again.");
      if (button) {
        button.disabled = false;
        button.textContent = "I have paid — verify";
      }
      return;
    }

    renderPending(client);
  }

  function renderPending(client) {
    message(
      "Verifying your payment…",
      "We are matching your UTR with the payment received. Keep this open — this usually takes a few minutes. You will also get a confirmation email.",
      `<div class="dw-checkout-spinner" aria-hidden="true"></div>
       <p class="dw-checkout-copy" id="dw-checkout-poll-note"></p>`,
    );

    const startedAt = Date.now();
    const check = async () => {
      const { data } = await client
        .from("watch_invoices")
        .select("status, reject_reason")
        .eq("id", currentInvoice.id)
        .single();

      if (data?.status === "paid") {
        stopPolling();
        message(
          "Subscription active 🎉",
          "Payment verified. Your plan is active on this account — a bill and plan details have been emailed to you. Thank you for supporting Donut Studio!",
          `<button type="button" class="dw-checkout-cta" id="dw-checkout-done">Start watching</button>`,
        );
        document.getElementById("dw-checkout-done")?.addEventListener("click", close);
        window.dispatchEvent(new CustomEvent("donut-watch-subscription-active"));
        return;
      }
      if (data?.status === "expired" || data?.status === "rejected" ||
          data?.status === "cancelled") {
        stopPolling();
        message(
          "Payment not verified",
          "We could not verify this payment against the invoice. If money left your account, reply to your invoice email or contact Donut Studio support with your UTR — do not pay again.",
        );
        return;
      }
      if (Date.now() - startedAt > CONFIG.pollTimeoutMs) {
        stopPolling();
        const note = document.getElementById("dw-checkout-poll-note");
        if (note) {
          note.textContent =
            "Still verifying. You can close this — activation continues automatically and the confirmation email will tell you when it is done.";
        }
      }
    };

    check();
    pollTimer = window.setInterval(check, CONFIG.pollEveryMs);
  }

  window.DonutWatchCheckout = { open, close, CONFIG };
})();
