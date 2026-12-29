(() => {
  const config = window.DONUT_SUPABASE_CONFIG || {};
  const initialHash = new URLSearchParams(window.location.hash.slice(1));
  let invitationToken = initialHash.get("type") === "invite" ? initialHash.get("access_token") : null;
  const supabaseClient = window.supabase?.createClient && config.url && config.publishableKey
    ? window.supabase.createClient(config.url, config.publishableKey, {
      auth: {
        autoRefreshToken: true,
        detectSessionInUrl: true,
        persistSession: true,
        storageKey: "donut-auth",
      },
    })
    : null;
  let authUser = null;
  let authReady = !supabaseClient;
  let recovering = false;
  const adminHandoffKey = "donut-admin-signin";

  async function signInFromAccount(email, password) {
    const isolated = window.supabase.createClient(config.url, config.publishableKey, {
      auth: { autoRefreshToken: false, detectSessionInUrl: false, persistSession: false, storageKey: "donut-account-signin" },
    });
    const result = await isolated.auth.signInWithPassword({ email, password });
    if (result.error) throw result.error;
    const session = result.data.session;
    if (!session) throw new Error("No sign-in session returned");

    let admin = false;
    try {
      const rpc = isolated.rpc("donut_admin_eligible");
      const eligibility = typeof AbortSignal !== "undefined" && typeof AbortSignal.timeout === "function"
        ? await rpc.abortSignal(AbortSignal.timeout(4500))
        : await rpc;
      admin = !eligibility.error && eligibility.data === true;
    } catch {
      // An unavailable eligibility check must not block a normal sign-in.
    }
    if (admin) {
      const cleanRoutes = Boolean(document.querySelector("script[data-clean-path]"));
      const destination = new URL(cleanRoutes ? "admin/" : "admin.html", document.baseURI);
      try {
        sessionStorage.setItem(adminHandoffKey, JSON.stringify({
          access_token: session.access_token,
          refresh_token: session.refresh_token,
          issuedAt: Date.now(),
        }));
        destination.searchParams.set("from", "account");
      } catch {
        // The Admin sign-in form is available where session storage is blocked.
      }
      window.location.assign(destination.href);
      return { redirected: true };
    }

    return supabaseClient.auth.setSession({
      access_token: session.access_token,
      refresh_token: session.refresh_token,
    });
  }

  function signupErrorMessage(error) {
    switch (error?.code) {
      case "weak_password":
        return "Choose a stronger password and try again.";
      case "email_address_invalid":
      case "validation_failed":
        return "Check your email address and password, then try again.";
      case "email_address_not_authorized":
      case "email_provider_disabled":
      case "signup_disabled":
        return "Donut Studio can’t send signup confirmations right now. Please try again later.";
      case "over_email_send_rate_limit":
      case "over_request_rate_limit":
        return "Too many signup attempts. Wait a while before trying again.";
      default:
        if (error?.name === "AuthRetryableFetchError") {
          if (error.status === 0) {
            return "Couldn’t reach Donut Studio’s account service. Check your connection and try again.";
          }
          if (/confirmation email/i.test(error.message || "")) {
            return "Donut Studio can’t send signup confirmations right now. Please try again later.";
          }
          return "Donut Studio’s account service is temporarily unavailable. Please try again later.";
        }
        return "Donut Studio couldn’t create your account. Try again later, or sign in if you already have an account.";
    }
  }

  function profileErrorMessage(error, kind) {
    if (error?.name === "AuthRetryableFetchError") {
      if (error.status === 0) {
        return "Couldn’t reach Donut Studio’s account service. Check your connection and try again.";
      }
      if (kind === "email" && /email/i.test(error.message || "")) {
        return "Donut Studio can’t send email-change confirmations right now. Check Supabase SMTP or try again later.";
      }
      return "Donut Studio’s account service is temporarily unavailable. Please try again later.";
    }
    if (kind === "email") {
      switch (error?.code) {
        case "email_exists":
        case "email_conflict":
        case "user_already_exists":
          return "That email address is already linked to another Donut Studio account.";
        case "email_address_invalid":
        case "validation_failed":
          return "Enter a valid email address.";
        case "email_address_not_authorized":
        case "email_provider_disabled":
          return "Donut Studio can’t send email-change confirmations right now. Check Supabase SMTP or try again later.";
        case "over_email_send_rate_limit":
        case "over_request_rate_limit":
          return "Too many email change requests. Wait a while before trying again.";
        default:
          if (/already.*(registered|exists|used)/i.test(error?.message || "")) {
            return "That email address is already linked to another Donut Studio account.";
          }
          return "Couldn’t update your email address. Please try again later.";
      }
    }
    return "Couldn’t update your name. Please try again later.";
  }

  function recoveryErrorMessage(error) {
    if (error?.name === "AuthRetryableFetchError") {
      return error.status === 0
        ? "Couldn’t reach Donut Studio’s account service. Check your connection and try again."
        : "Donut Studio can’t send password reset emails right now. Check Supabase SMTP or try again later.";
    }
    switch (error?.code) {
      case "email_address_invalid":
      case "validation_failed":
        return "Enter a valid email address.";
      case "email_address_not_authorized":
      case "email_provider_disabled":
        return "Donut Studio can’t send password reset emails right now. Check Supabase SMTP or try again later.";
      case "over_email_send_rate_limit":
      case "over_request_rate_limit":
        return "Too many password reset requests. Wait a while before trying again.";
      default:
        if (/email|recovery|smtp|mail/i.test(error?.message || "") || error?.status >= 500) {
          return "Donut Studio can’t send password reset emails right now. Check Supabase SMTP or try again later.";
        }
        return "Password reset is temporarily unavailable. Please try again later.";
    }
  }

  const buttons = [];
  const header = document.querySelector("header");
  const manualTrigger = document.body.hasAttribute("data-account-manual");
  const settingsPage = document.body.hasAttribute("data-account-settings");
  const settingsUrl = new URL("account-settings/", document.baseURI);
  const subscriptionUrl = new URL("subscription/", document.baseURI);
  const billingUrl = new URL("billing/", document.baseURI);
  const continueWatchingUrl = new URL("continue-watching/", document.baseURI);
  const getSettingsUrl = () => {
    const destination = new URL(settingsUrl);
    const section = /^#[\w-]+$/.test(location.hash) && location.hash !== "#account" ? location.hash : "";
    destination.searchParams.set("from", location.pathname + section);
    return destination;
  };
  const getSubscriptionUrl = () => {
    const destination = new URL(subscriptionUrl);
    const section = /^#[\w-]+$/.test(location.hash) && location.hash !== "#account" ? location.hash : "";
    destination.searchParams.set("from", location.pathname + section);
    return destination;
  };
  const getBillingUrl = () => {
    const destination = new URL(billingUrl);
    const section = /^#[\w-]+$/.test(location.hash) && location.hash !== "#account" ? location.hash : "";
    destination.searchParams.set("from", location.pathname + section);
    return destination;
  };
  const getContinueWatchingUrl = () => {
    const destination = new URL(continueWatchingUrl);
    const section = /^#[\w-]+$/.test(location.hash) && location.hash !== "#account" ? location.hash : "";
    destination.searchParams.set("from", location.pathname + section);
    return destination;
  };
  const welcomePrompt = document.body.hasAttribute("data-account-welcome");
  const accountCopy = welcomePrompt
    ? "Sign in or create an account to save your timetable and sync your attendance across devices."
    : "Use your Donut Studio account across all Donut Studio pages.";
  if (!header && !manualTrigger && !settingsPage) return;

  if (!manualTrigger && !settingsPage) {
    const trigger = document.createElement("button");
    trigger.type = "button";
    trigger.className = "account-trigger";
    trigger.setAttribute("aria-haspopup", "dialog");
    trigger.setAttribute("aria-label", "Open Donut Studio account");
    trigger.textContent = "Account";
    const host = header.querySelector(".nav-actions, .tools");
    let themeControl = null;
    if (host) {
      themeControl = host.querySelector(".hub-theme-toggle, .theme-toggle, .tg");
      const downloadLink = host.querySelector(".nav-download");
      if (themeControl) {
        if (downloadLink) host.insertBefore(downloadLink, themeControl);
        themeControl.insertAdjacentElement("afterend", trigger);
      } else host.append(trigger);
    }
    else {
      themeControl = header.querySelector(".hub-theme-toggle");
      const navigation = header.querySelector("nav");
      if (themeControl) {
        const actions = document.createElement("div");
        actions.className = "account-actions";
        themeControl.parentNode.insertBefore(actions, themeControl);
        actions.append(themeControl, trigger);
      }
      else if (navigation) navigation.insertAdjacentElement("afterend", trigger);
      else header.append(trigger);
    }
    buttons.push(trigger);
  }

  const layer = document.createElement("div");
  layer.className = "account-layer";
  layer.hidden = true;
  layer.innerHTML = `
    <section class="account-dialog" role="dialog" aria-modal="true" aria-labelledby="account-title" aria-describedby="account-copy" tabindex="-1">
      <button class="account-close" type="button" aria-label="Close account dialog">×</button>
      <p class="account-eyebrow">Your Donut Studio account</p>
      <h2 class="account-title" id="account-title">One account, every Donut Studio app.</h2>
      <p class="account-copy" id="account-copy">${accountCopy}</p>
      <p class="account-preview-note"></p>
      <div class="account-tabs" role="tablist" aria-label="Account options">
        <button class="account-tab" id="account-tab-create" type="button" role="tab" aria-selected="true" aria-controls="account-panel-create">Create account</button>
        <button class="account-tab" id="account-tab-signin" type="button" role="tab" aria-selected="false" aria-controls="account-panel-signin" tabindex="-1">Sign in</button>
      </div>
      <div class="account-panel" id="account-panel-signin" role="tabpanel" aria-labelledby="account-tab-signin" hidden>
        <form data-account-form="signin">
          <label class="account-label" for="account-email-signin">Email address</label>
          <input class="account-input" id="account-email-signin" name="email" type="email" autocomplete="email" placeholder="you@example.com" required>
          <label class="account-label" for="account-password-signin">Password</label>
          <div class="account-password-wrap">
            <input class="account-input" id="account-password-signin" name="password" type="password" autocomplete="current-password" required>
            <button class="account-password-toggle" type="button" data-toggle-password aria-label="Show password" aria-pressed="false"></button>
          </div>
          <button class="account-reset-link" type="button" data-reset-password>Forgot password?</button>
          <button class="account-primary" type="submit">Sign in</button>
          <p class="account-message" aria-live="polite"></p>
        </form>
      </div>
      <div class="account-panel" id="account-panel-create" role="tabpanel" aria-labelledby="account-tab-create">
        <form data-account-form="create">
          <label class="account-label" for="account-name-create">Full name</label>
          <input class="account-input" id="account-name-create" name="name" autocomplete="name" placeholder="Your name" required>
          <label class="account-label" for="account-email-create">Email address</label>
          <input class="account-input" id="account-email-create" name="email" type="email" autocomplete="email" placeholder="you@example.com" required>
          <label class="account-label" for="account-password-create">Password</label>
          <div class="account-password-wrap">
            <input class="account-input" id="account-password-create" name="password" type="password" autocomplete="new-password" minlength="8" required>
            <button class="account-password-toggle" type="button" data-toggle-password aria-label="Show password" aria-pressed="false"></button>
          </div>
          <button class="account-primary" type="submit">Create account</button>
          <p class="account-message" aria-live="polite"></p>
        </form>
      </div>
      <div class="account-panel" id="account-panel-reset" hidden>
        <form data-password-reset-form>
          <label class="account-label" for="account-password-new">New password</label>
          <div class="account-password-wrap">
            <input class="account-input" id="account-password-new" name="password" type="password" autocomplete="new-password" minlength="8" required>
            <button class="account-password-toggle" type="button" data-toggle-password aria-label="Show password" aria-pressed="false"></button>
          </div>
          <button class="account-primary" type="submit">Save new password</button>
          <p class="account-message" aria-live="polite"></p>
        </form>
      </div>
      <div class="account-panel" id="account-panel-logo" role="region" aria-label="Account logo" hidden>
        <div class="account-logo-preview-card">
          <div class="account-avatar account-logo-preview" id="account-logo-preview"></div>
          <div class="account-logo-preview-meta">
            <strong id="account-logo-preview-name">Account</strong>
            <span>Shown beside your name across Donut Studio</span>
          </div>
        </div>
        <div class="account-logo-presets" id="account-logo-presets" role="group" aria-label="Preset logos"></div>
        <div class="account-logo-upload-row">
          <input type="file" id="account-logo-file" accept="image/*" hidden>
          <button class="account-secondary account-logo-upload-btn" type="button" id="account-logo-upload-btn">Upload custom logo / photo</button>
          <button class="account-secondary account-logo-reset-btn" type="button" id="account-logo-reset-btn">Use default Memoji</button>
        </div>
        <form id="account-logo-form">
          <label class="account-label" for="account-logo-input">Or enter an emoji or image URL</label>
          <div class="account-inline-row">
            <input class="account-input" id="account-logo-input" name="avatar" maxlength="2900" placeholder="Emoji like 😎 or https://... image URL" autocomplete="off" spellcheck="false">
            <button class="account-inline-btn" type="submit">Save logo</button>
          </div>
          <p class="account-message" id="account-logo-message" aria-live="polite"></p>
        </form>
      </div>
      <div class="account-panel" id="account-panel-subscription" role="region" aria-label="Subscription" hidden>
        <div class="account-sub-card">
          <span class="account-sub-badge">Coming Soon · Free</span>
          <h3>Free for current users</h3>
          <p>Paid subscription plans will arrive in the future, but Donut Studio remains free for all current users.</p>
          <div class="account-sub-meta">
            <div><strong>Current plan</strong><span>Free (Early Member)</span></div>
            <div><strong>Status</strong><span>Active · Full access</span></div>
          </div>
        </div>
        <button class="account-primary" type="button" id="account-sub-close">Got it</button>
      </div>
      <div class="account-panel" id="account-panel-menu" role="region" aria-label="Account quick menu" hidden>
        <div class="account-user-card">
          <div class="account-avatar" id="account-menu-avatar">A</div>
          <div style="min-width:0;flex:1">
            <div class="account-menu-name-row">
              <strong id="account-menu-name">Ariv</strong>
              <span class="account-menu-handle" id="account-menu-handle" hidden></span>
            </div>
            <small id="account-menu-email"></small>
          </div>
        </div>
        <p class="account-menu-sync"><span class="account-menu-dot" aria-hidden="true"></span><span>Synced across Donut Studio apps &amp; devices</span></p>
        <div class="account-menu-links">
          <a class="account-secondary account-menu-link" href="index.html">Donut Studio Home</a>
          <a class="account-secondary account-menu-link" href="index.html#apps">All Apps</a>
          <a class="account-secondary account-menu-link" href="index.html#support">Support</a>
        </div>
        <button class="account-primary" type="button" id="account-menu-full">Open full account settings →</button>
        <button class="account-secondary account-menu-signout" type="button" id="account-menu-signout">Sign out</button>
      </div>
      ${welcomePrompt ? '<button class="account-reset-link account-guest" type="button" hidden>Continue without signing in</button>' : ""}
    </section>`;
  document.body.append(layer);

  const dropdown = document.createElement("div");
  dropdown.className = "account-dropdown";
  dropdown.id = "account-dropdown";
  dropdown.setAttribute("role", "menu");
  dropdown.setAttribute("aria-label", "Account menu");
  dropdown.hidden = true;
  document.body.append(dropdown);
  let activeTriggerEl = null;

  const DD_ICONS = {
    user: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="8" r="4"/><path d="M5 20a7 7 0 0 1 14 0"/></svg>',
    bookmark: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M6 3h12v18l-6-4.5L6 21z"/></svg>',
    history: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></svg>',
    heart: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20.5s-7.5-4.6-9.5-9A5.4 5.4 0 0 1 12 6.6a5.4 5.4 0 0 1 9.5 4.9c-2 4.4-9.5 9-9.5 9Z"/></svg>',
    gamepad: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="6" width="20" height="12" rx="6"/><path d="M6 12h4M8 10v4M15.5 11h.01M18 13h.01"/></svg>',
    play: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><polygon points="6 4 20 12 6 20 6 4"/></svg>',
    refresh: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7"/><path d="M21 3v6h-6"/></svg>',
    download: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M4 19h16"/></svg>',
    home: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="m3 10.5 9-7.5 9 7.5"/><path d="M5 9.5V20h14V9.5"/></svg>',
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    help: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="9"/><path d="M9.5 9.5a2.5 2.5 0 0 1 4.8.8c0 1.7-2.3 2-2.3 3.4"/><path d="M12 17h.01"/></svg>',
    signout: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/></svg>',
    signin: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><path d="M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4"/><path d="m10 17 5-5-5-5"/><path d="M15 12H3"/></svg>',
    card: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="2" y="5" width="20" height="14" rx="3"/><path d="M2 10h20"/><path d="M6 15h4"/></svg>',
    image: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.5"/><path d="m21 16-5-5L5 20"/></svg>',
    camera: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.12 2.12 0 0 1 3 3L7 19l-4 1 1-4Z"/></svg>',
    chevron: '<svg class="account-dd-chev" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="m9 18 6-6-6-6"/></svg>'
  };

  const eyeSvg = (visible) => visible
    ? '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.94 17.94A10.94 10.94 0 0 1 12 20c-7 0-11-8-11-8a21.77 21.77 0 0 1 5.06-6.94M9.9 4.24A10.94 10.94 0 0 1 12 4c7 0 11 8 11 8a21.8 21.8 0 0 1-3.17 4.49"/><path d="M1 1l22 22"/><path d="M9.88 9.88a3 3 0 1 0 4.24 4.24"/></svg>'
    : '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/><circle cx="12" cy="12" r="3"/></svg>';
  layer.querySelectorAll("[data-toggle-password]").forEach((btn) => {
    btn.innerHTML = eyeSvg(false);
    btn.addEventListener("click", () => {
      const input = btn.previousElementSibling;
      if (!input) return;
      const show = input.type === "password";
      input.type = show ? "text" : "password";
      btn.setAttribute("aria-pressed", String(show));
      btn.setAttribute("aria-label", show ? "Hide password" : "Show password");
      btn.innerHTML = eyeSvg(show);
    });
  });

  const dialog = layer.querySelector(".account-dialog");
  const closeButton = layer.querySelector(".account-close");
  const guestButton = layer.querySelector(".account-guest");
  const tabsWrap = layer.querySelector(".account-tabs");
  const titleEl = layer.querySelector("#account-title");
  const copyEl = layer.querySelector("#account-copy");
  const menuPanel = layer.querySelector("#account-panel-menu");
  const logoPanel = layer.querySelector("#account-panel-logo");
  const subPanel = layer.querySelector("#account-panel-subscription");
  const subCloseBtn = layer.querySelector("#account-sub-close");
  const logoPreviewEl = layer.querySelector("#account-logo-preview");
  const logoPreviewNameEl = layer.querySelector("#account-logo-preview-name");
  const logoPresetsEl = layer.querySelector("#account-logo-presets");
  const logoForm = layer.querySelector("#account-logo-form");
  const logoInput = layer.querySelector("#account-logo-input");
  const logoFileInput = layer.querySelector("#account-logo-file");
  const logoUploadBtn = layer.querySelector("#account-logo-upload-btn");
  const logoResetBtn = layer.querySelector("#account-logo-reset-btn");
  const logoMessageEl = layer.querySelector("#account-logo-message");
  const tabs = [...layer.querySelectorAll("[role=tab]")];
  const panels = [...layer.querySelectorAll("[role=tabpanel]")];
  const displayName = (user) => user?.user_metadata?.full_name || user?.user_metadata?.name || user?.email?.split("@")[0] || "Donut Studio member";
  const AVATAR_PRESETS = ["🧑🏻‍💻", "😎", "🦊", "🐼", "🦁", "🚀", "🎮", "🎬", "🍩"];
  const AVATAR_IMAGE_PRESETS = [{ id: "male", label: "Male avatar", src: "account-avatar-male.png?v=1" }, { id: "female", label: "Female avatar", src: "account-avatar-female.png?v=1" }];
  const getDefaultAvatarUrl = () => new URL("default-avatar.png?v=1", document.baseURI).href;
  const escAvatarHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const isSafeImageUrl = (v) => {
    if (typeof v !== "string") return false;
    const s = v.trim();
    if (/^data:image\/(?:png|jpeg|jpg|webp|gif);base64,[A-Za-z0-9+/=]+$/.test(s)) return s.length <= 2900;
    try {
      const u = new URL(s, document.baseURI);
      return u.protocol === "https:";
    } catch {
      return false;
    }
  };
  const parseAvatarValue = (rawValue) => {
    const raw = typeof rawValue === "string" ? rawValue.trim() : "";
    if (!raw || raw === "default") {
      return { kind: "memoji", isDefault: true, src: getDefaultAvatarUrl(), emoji: "", raw: "" };
    }
    if (raw.startsWith("preset:")) {
      const preset = AVATAR_IMAGE_PRESETS.find((item) => item.id === raw.slice(7));
      if (preset) return { kind: "image", isDefault: false, src: new URL(preset.src, document.baseURI).href, emoji: "", raw: `preset:${preset.id}`, presetId: preset.id };
      return { kind: "memoji", isDefault: true, src: getDefaultAvatarUrl(), emoji: "", raw: "" };
    }
    if (raw.startsWith("emoji:")) {
      const emoji = raw.slice(6).trim().slice(0, 16);
      if (emoji) return { kind: "emoji", isDefault: false, src: "", emoji, raw: `emoji:${emoji}` };
      return { kind: "memoji", isDefault: true, src: getDefaultAvatarUrl(), emoji: "", raw: "" };
    }
    if (isSafeImageUrl(raw)) {
      const preset = AVATAR_IMAGE_PRESETS.find((item) => new URL(item.src, document.baseURI).href === raw);
      return { kind: "image", isDefault: false, src: raw, emoji: "", raw, presetId: preset?.id || "" };
    }
    if (!/^https?:/i.test(raw) && !raw.startsWith("data:")) {
      const emoji = raw.slice(0, 16);
      if (emoji) return { kind: "emoji", isDefault: false, src: "", emoji, raw: `emoji:${emoji}` };
    }
    return { kind: "memoji", isDefault: true, src: getDefaultAvatarUrl(), emoji: "", raw: "" };
  };
  const readStoredAvatar = (userId) => {
    if (!userId) return "";
    try { return localStorage.getItem(`donut-avatar:${userId}`) || ""; } catch { return ""; }
  };
  const writeStoredAvatar = (userId, raw) => {
    if (!userId) return;
    try {
      if (raw) localStorage.setItem(`donut-avatar:${userId}`, raw);
      else localStorage.removeItem(`donut-avatar:${userId}`);
    } catch {}
  };
  const getUserAvatarInfo = (userObj = authUser) => {
    const metaVal = typeof userObj?.user_metadata?.donut_avatar === "string" ? userObj.user_metadata.donut_avatar : "";
    const cached = !metaVal && userObj?.id ? readStoredAvatar(userObj.id) : "";
    return parseAvatarValue(metaVal || cached);
  };
  const renderAvatarInto = (container, info) => {
    if (!container) return;
    const resolved = info || getUserAvatarInfo();
    container.dataset.avatarKind = resolved.kind;
    if (resolved.kind === "emoji") {
      container.innerHTML = `<span class="account-avatar-emoji" aria-hidden="true">${escAvatarHtml(resolved.emoji)}</span>`;
      return;
    }
    const img = document.createElement("img");
    img.className = "account-avatar-img";
    img.src = resolved.src;
    img.alt = "";
    img.decoding = "async";
    img.referrerPolicy = "no-referrer";
    img.addEventListener("error", () => {
      if (img.dataset.fallback) return;
      img.dataset.fallback = "1";
      img.src = getDefaultAvatarUrl();
    });
    container.replaceChildren(img);
  };
  const renderAvatarMarkup = (info) => {
    const resolved = info || getUserAvatarInfo();
    if (resolved.kind === "emoji") {
      return `<span class="account-avatar-emoji" aria-hidden="true">${escAvatarHtml(resolved.emoji)}</span>`;
    }
    return `<img class="account-avatar-img" src="${escAvatarHtml(resolved.src)}" alt="" decoding="async" referrerpolicy="no-referrer" data-avatar-fallback="${escAvatarHtml(getDefaultAvatarUrl())}">`;
  };
  const compressAvatarFile = (file) => new Promise((resolve, reject) => {
    if (!file || !file.type?.startsWith("image/")) {
      reject(new Error("Choose an image file (PNG, JPG, WebP, or GIF)."));
      return;
    }
    const objectUrl = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const w = img.naturalWidth || img.width || 1;
        const h = img.naturalHeight || img.height || 1;
        const side = Math.min(w, h);
        const sx = Math.floor((w - side) / 2);
        const sy = Math.floor((h - side) / 2);
        const sizes = [96, 80, 64, 52];
        const mimes = ["image/webp", "image/jpeg"];
        const qualities = [0.82, 0.72, 0.6, 0.48];
        let best = "";
        for (const dim of sizes) {
          const canvas = document.createElement("canvas");
          canvas.width = dim;
          canvas.height = dim;
          const ctx = canvas.getContext("2d");
          ctx.drawImage(img, sx, sy, side, side, 0, 0, dim, dim);
          for (const mime of mimes) {
            for (const q of qualities) {
              const out = canvas.toDataURL(mime, q);
              if (out.startsWith(`data:${mime}`) && out.length <= 2800) {
                best = out;
                break;
              }
            }
            if (best) break;
          }
          if (best) break;
        }
        URL.revokeObjectURL(objectUrl);
        if (!best) {
          reject(new Error("Image is too complex to save cleanly. Try a simpler image or paste a link."));
          return;
        }
        resolve(best);
      } catch (err) {
        URL.revokeObjectURL(objectUrl);
        reject(err);
      }
    };
    img.onerror = () => {
      URL.revokeObjectURL(objectUrl);
      reject(new Error("Could not read this image file."));
    };
    img.src = objectUrl;
  });
  const getSafeRedirect = () => {
    const allowedOrigins = new Set(["https://user-cariv.github.io", "http://127.0.0.1:4173", "http://localhost:4173"]);
    const origin = allowedOrigins.has(window.location.origin) ? window.location.origin : "https://user-cariv.github.io";
    const path = origin === "https://user-cariv.github.io" ? "/Donut-Studio/" : "/";
    return `${origin}${path}`;
  };
  const username = (user) => {
    const value = user?.user_metadata?.username;
    return typeof value === "string" && /^[A-Za-z0-9][A-Za-z0-9_.-]{2,23}$/.test(value) ? value : "";
  };
  const readAccount = () => {
    if (!authUser) return null;
    const email = authUser.email || "";
    const pendingEmail = authUser.new_email && authUser.new_email.toLowerCase() !== email.toLowerCase() ? authUser.new_email : "";
    const launcherSources = Array.isArray(authUser.user_metadata?.launcher_sources)
      ? authUser.user_metadata.launcher_sources
      : [];
    const launcherRegion = typeof authUser.user_metadata?.launcher_region === "string"
      ? authUser.user_metadata.launcher_region
      : "";
    return { name: displayName(authUser), username: username(authUser), email, pendingEmail, createdAt: authUser.created_at || "", avatar: getUserAvatarInfo(authUser), launcherSources, launcherRegion };
  };
  const accountLinks = [...document.querySelectorAll("[data-account-link]")];
  const updateTriggers = () => {
    const user = readAccount();
    const avatarInfo = user ? user.avatar : null;
    [...buttons, ...accountLinks].forEach((button) => {
      const labelText = user ? (user.username || user.name) : "Account";
      if (button.classList.contains("account-trigger") && !button.hasAttribute("data-account-local")) {
        if (user) {
          let avatarEl = button.querySelector("[data-account-avatar]");
          let labelEl = button.querySelector("[data-account-label]");
          if (!avatarEl || !labelEl) {
            avatarEl = document.createElement("span");
            avatarEl.className = "account-trigger-avatar";
            avatarEl.setAttribute("data-account-avatar", "");
            avatarEl.setAttribute("aria-hidden", "true");
            labelEl = document.createElement("span");
            labelEl.className = "account-trigger-label";
            labelEl.setAttribute("data-account-label", "");
            button.replaceChildren(avatarEl, labelEl);
          }
          renderAvatarInto(avatarEl, avatarInfo);
          labelEl.textContent = labelText;
        } else {
          button.textContent = "Account";
        }
      } else {
        const label = button.querySelector("[data-account-label]") || button;
        label.textContent = labelText;
      }
      if (button.tagName === "A") button.href = user && !button.hasAttribute("data-account-local")
        ? getSettingsUrl() : location.pathname + location.search + "#account";
      button.dataset.signedIn = String(Boolean(user));
      button.setAttribute("aria-label", user ? `Account for ${user.email}` : (button.tagName === "A" ? "Account" : "Open Donut Studio account"));
    });
  };
  const setTab = (name) => {
    tabs.forEach((tab) => {
      const selected = tab.id === `account-tab-${name}`;
      tab.setAttribute("aria-selected", String(selected));
      tab.tabIndex = selected ? 0 : -1;
    });
    panels.forEach((panel) => { panel.hidden = panel.id !== `account-panel-${name}`; });
  };
  const getSiteItems = () => {
    const prod = document.body.dataset.analyticsProduct || "";
    const p = location.pathname.toLowerCase();
    const items = [
      { action: "settings", icon: "user", label: "Account Settings" },
      { action: "subscription", icon: "card", label: "Pricing" },
      { action: "billing", icon: "card", label: "Billing & Subscription" }
    ];
    if (prod === "watch" || /\/watch(?:\/|\.html)?$/i.test(p)) {
      items.push(
        { action: "watch:watchlist", icon: "bookmark", label: "My Watchlist" },
        { action: "watch:history", icon: "history", label: "Continue Watching" },
        { href: "index.html#apps", icon: "grid", label: "All Donut Studio Apps" }
      );
    } else if (prod === "games" || /\/games(?:\/|\.html)?$/i.test(p)) {
      items.push(
        { action: "games:favorite", icon: "heart", label: "Favorite Games" },
        { action: "games:recent", icon: "history", label: "Recent Games" },
        { action: "games:browse", icon: "gamepad", label: "Browse All Games" },
        { href: "index.html#apps", icon: "grid", label: "All Donut Studio Apps" }
      );
    } else if (prod === "attendance" || /\/attendance(?:\/|\.html)?$/i.test(p)) {
      items.push(
        { action: "attendance:sync", icon: "refresh", label: "Sync Account Data" },
        { href: "index.html#apps", icon: "grid", label: "All Donut Studio Apps" }
      );
    } else if (p === "/" || p === "/Donut-Studio/" || /\/index\.html$/i.test(p)) {
      items.push(
        { href: "#apps", icon: "grid", label: "All Donut Studio Apps" },
        { href: "watch.html", icon: "play", label: "Donut Watch" },
        { href: "games.html", icon: "gamepad", label: "Donut Games" }
      );
    } else {
      const hasDl = Boolean(document.getElementById("downloads"));
      if (hasDl) items.push({ href: "#downloads", icon: "download", label: "Downloads & Setup" });
      items.push(
        { href: "index.html", icon: "home", label: "Donut Studio Home" },
        { href: "index.html#apps", icon: "grid", label: "All Donut Studio Apps" }
      );
    }
    return items;
  };

  const positionDropdown = (triggerEl) => {
    const target = triggerEl || activeTriggerEl || buttons[0] || accountLinks[0];
    if (!target || dropdown.hidden) return;
    dropdown.style.maxHeight = "";
    const rect = target.getBoundingClientRect();
    const dw = dropdown.offsetWidth || 292;
    const dh = dropdown.scrollHeight || dropdown.offsetHeight || 360;
    const centeredLeft = rect.left + (rect.width / 2) - (dw / 2);
    const left = Math.max(12, Math.min(window.innerWidth - dw - 12, centeredLeft));
    const maxTop = Math.max(12, window.innerHeight - dh - 12);
    const top = Math.max(12, Math.min(maxTop, rect.bottom + 10));
    dropdown.style.top = `${Math.round(top)}px`;
    dropdown.style.left = `${Math.round(left)}px`;
    dropdown.style.right = "auto";
    dropdown.style.maxHeight = `${Math.max(180, window.innerHeight - Math.round(top) - 12)}px`;
  };

  const closeDropdown = () => {
    if (dropdown.hidden) return;
    dropdown.hidden = true;
    activeTriggerEl?.setAttribute("aria-expanded", "false");
    activeTriggerEl = null;
  };

  const openDropdown = (triggerEl) => {
    const signedUser = readAccount();
    if (!dropdown.hidden && activeTriggerEl === triggerEl) {
      closeDropdown();
      return;
    }
    close();
    activeTriggerEl?.setAttribute("aria-expanded", "false");
    activeTriggerEl = triggerEl || buttons[0] || accountLinks[0] || null;
    activeTriggerEl?.setAttribute("aria-expanded", "true");

    const escHtml = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
    const menuItems = getSiteItems();
    const headHtml = signedUser
      ? (() => {
          const displayTitle = signedUser.username || signedUser.name || "Account";
          const avatarInfo = signedUser.avatar || getUserAvatarInfo(authUser);
          return `<button type="button" class="account-dd-avatar account-dd-avatar-btn" data-dd-action="logo" title="Change account logo" aria-label="Change account logo">${renderAvatarMarkup(avatarInfo)}<span class="account-dd-avatar-edit" aria-hidden="true">${DD_ICONS.camera}</span></button>
        <div class="account-dd-meta">
          <strong>${escHtml(displayTitle)}</strong>
          <span>${escHtml(signedUser.email || "")}</span>
          <em class="account-dd-badge">Donut Studio Account</em>
        </div>`;
        })()
      : `<div class="account-dd-avatar account-dd-avatar-guest" aria-hidden="true">${DD_ICONS.user}</div>
        <div class="account-dd-meta">
          <strong>Guest</strong>
          <span>Sign in to sync your account</span>
          <em class="account-dd-badge">Donut Studio Account</em>
        </div>`;
    const footerHtml = signedUser
      ? `<button class="account-dd-item account-dd-signout" type="button" role="menuitem" data-dd-action="signout">
        <span class="account-dd-ico" aria-hidden="true">${DD_ICONS.signout}</span>
        <span class="account-dd-lbl">Sign Out</span>
      </button>`
      : `<button class="account-dd-item account-dd-signin" type="button" role="menuitem" data-dd-action="signin">
        <span class="account-dd-ico" aria-hidden="true">${DD_ICONS.signin}</span>
        <span class="account-dd-lbl">Sign In</span>
      </button>`;

    dropdown.innerHTML = `
      <div class="account-dd-head">
        ${headHtml}
      </div>
      <div class="account-dd-sep" role="separator"></div>
      <div class="account-dd-list">
        ${menuItems.map((it) => it.href
          ? `<a class="account-dd-item" role="menuitem" href="${escHtml(it.href)}"><span class="account-dd-ico" aria-hidden="true">${DD_ICONS[it.icon] || ""}</span><span class="account-dd-lbl">${escHtml(it.label)}</span>${DD_ICONS.chevron}</a>`
          : `<button class="account-dd-item" type="button" role="menuitem" data-dd-action="${escHtml(it.action)}"><span class="account-dd-ico" aria-hidden="true">${DD_ICONS[it.icon] || ""}</span><span class="account-dd-lbl">${escHtml(it.label)}</span>${DD_ICONS.chevron}</button>`
        ).join("")}
      </div>
      <div class="account-dd-sep" role="separator"></div>
      ${footerHtml}
    `;

    const fallbackImg = dropdown.querySelector("[data-avatar-fallback]");
    if (fallbackImg) {
      fallbackImg.addEventListener("error", () => {
        if (fallbackImg.dataset.fbDone) return;
        fallbackImg.dataset.fbDone = "1";
        fallbackImg.src = fallbackImg.dataset.avatarFallback || getDefaultAvatarUrl();
      });
    }
    dropdown.hidden = false;
    positionDropdown(activeTriggerEl);
  };

  const renderLogoModalState = () => {
    const signedUser = readAccount();
    if (!signedUser || !logoPanel) return;
    const info = signedUser.avatar || getUserAvatarInfo(authUser);
    renderAvatarInto(logoPreviewEl, info);
    if (logoPreviewNameEl) logoPreviewNameEl.textContent = signedUser.username || signedUser.name || "Account";
    if (logoInput) {
      logoInput.value = info.kind === "emoji" ? info.emoji : ((info.isDefault || info.presetId) ? "" : info.raw);
    }
    if (logoPresetsEl) {
      const mBtn = `<button type="button" class="account-logo-preset${info.isDefault ? " is-active" : ""}" data-logo-preset="default" title="Default Apple Memoji" aria-label="Default Apple Memoji"><img src="${escAvatarHtml(getDefaultAvatarUrl())}" alt=""></button>`;
      const imageBtns = AVATAR_IMAGE_PRESETS.map((preset) => {
        const active = info.presetId === preset.id;
        const src = new URL(preset.src, document.baseURI).href;
        return `<button type="button" class="account-logo-preset${active ? " is-active" : ""}" data-logo-preset="preset:${preset.id}" title="${preset.label}" aria-label="${preset.label}"><img src="${escAvatarHtml(src)}" alt=""></button>`;
      }).join("");
      const eBtns = AVATAR_PRESETS.map((em) => {
        const active = info.kind === "emoji" && info.emoji === em;
        return `<button type="button" class="account-logo-preset${active ? " is-active" : ""}" data-logo-preset="${escAvatarHtml(`emoji:${em}`)}" title="Use ${escAvatarHtml(em)}">${escAvatarHtml(em)}</button>`;
      }).join("");
      logoPresetsEl.innerHTML = mBtn + imageBtns + eBtns;
    }
  };

  const openLogoModal = () => {
    const signedUser = readAccount();
    if (!signedUser) {
      open("signin");
      return;
    }
    closeDropdown();
    if (menuPanel) menuPanel.hidden = true;
    const resetPanel = layer.querySelector("#account-panel-reset");
    if (resetPanel) resetPanel.hidden = true;
    panels.forEach((p) => { p.hidden = true; });
    if (tabsWrap) tabsWrap.hidden = true;
    if (guestButton) guestButton.hidden = true;
    if (titleEl) titleEl.textContent = "Account logo.";
    if (copyEl) copyEl.textContent = "Choose the default Apple Memoji, pick an emoji, or upload your own logo.";
    const note = layer.querySelector(".account-preview-note");
    if (note) note.textContent = "";
    if (logoMessageEl) {
      logoMessageEl.textContent = "";
      logoMessageEl.dataset.kind = "";
    }
    if (logoPanel) logoPanel.hidden = false;
    if (subPanel) subPanel.hidden = true;
    renderLogoModalState();
    layer.hidden = false;
    document.body.style.overflow = "hidden";
    dialog.focus({ preventScroll: true });
  };

  const openSubscriptionModal = () => {
    closeDropdown();
    if (menuPanel) menuPanel.hidden = true;
    if (logoPanel) logoPanel.hidden = true;
    const resetPanel = layer.querySelector("#account-panel-reset");
    if (resetPanel) resetPanel.hidden = true;
    panels.forEach((p) => { p.hidden = true; });
    if (tabsWrap) tabsWrap.hidden = true;
    if (guestButton) guestButton.hidden = true;
    if (titleEl) titleEl.textContent = "Subscription.";
    if (copyEl) copyEl.textContent = "Coming soon — free for all current users.";
    const note = layer.querySelector(".account-preview-note");
    if (note) note.textContent = "";
    if (subPanel) subPanel.hidden = false;
    layer.hidden = false;
    document.body.style.overflow = "hidden";
    dialog.focus({ preventScroll: true });
  };

  const open = (tab = "create", automatic = false, triggerEl = null) => {
    const signedUser = readAccount();
    if (signedUser) {
      if (settingsPage) return;
      openDropdown(triggerEl);
      return;
    }
    closeDropdown();
    if (menuPanel) menuPanel.hidden = true;
    if (logoPanel) logoPanel.hidden = true;
    if (subPanel) subPanel.hidden = true;
    if (tabsWrap) tabsWrap.hidden = false;
    if (titleEl) titleEl.textContent = "One account, every Donut Studio app.";
    if (copyEl) copyEl.textContent = accountCopy;
    if (guestButton) guestButton.hidden = !automatic;
    layer.hidden = false;
    document.body.style.overflow = "hidden";
    setTab(tab);
    if (automatic) dialog.focus({ preventScroll: true });
    else layer.querySelector(`#account-panel-${tab} input`)?.focus();
  };
  const close = () => {
    if (logoPanel) logoPanel.hidden = true;
    if (subPanel) subPanel.hidden = true;
    layer.hidden = true;
    document.body.style.overflow = "";
  };
  const notifyAttendanceSession = () => {
    window.dispatchEvent(new Event("donut-account-change"));
    if (!manualTrigger) return;
    const user = authUser ? { id: authUser.id, ...readAccount() } : null;
    window.setTimeout(() => window.dispatchEvent(new CustomEvent("donut-attendance-session", {
      detail: { client: supabaseClient, user },
    })), 0);
  };
  const updateName = async (rawName) => {
    const nextName = String(rawName || "").trim().slice(0, 80);
    if (!supabaseClient || !authUser) return { ok: false, message: "Sign in to update your name." };
    if (!nextName) return { ok: false, message: "Enter your full name." };
    const storedName = authUser.user_metadata?.full_name || authUser.user_metadata?.name || "";
    if (nextName === storedName) return { ok: true, message: "Name is already up to date.", user: readAccount() };
    const { data, error } = await supabaseClient.auth.updateUser({ data: { full_name: nextName } });
    if (error) return { ok: false, message: profileErrorMessage(error, "name") };
    if (data?.user) {
      authUser = data.user;
      updateTriggers();
      notifyAttendanceSession();
      broadcastSyncUpdate(authUser.id);
    }
    return { ok: true, message: "Name updated.", user: readAccount() };
  };
  const updateEmail = async (rawEmail) => {
    const nextEmail = String(rawEmail || "").trim();
    if (!supabaseClient || !authUser) return { ok: false, message: "Sign in to update your email." };
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(nextEmail)) return { ok: false, message: "Enter a valid email address." };
    if (nextEmail.toLowerCase() === (authUser.email || "").toLowerCase()) {
      return { ok: false, message: "Enter a different email address." };
    }
    const { data, error } = await supabaseClient.auth.updateUser({ email: nextEmail }, { emailRedirectTo: getSafeRedirect() });
    if (error) return { ok: false, message: profileErrorMessage(error, "email") };
    if (data?.user) {
      authUser = data.user;
      updateTriggers();
      notifyAttendanceSession();
    }
    const changedImmediately = data?.user?.email?.toLowerCase() === nextEmail.toLowerCase();
    return {
      ok: true,
      message: changedImmediately
        ? "Email address updated."
        : "Check your inbox to confirm your new email address (and your current email if required).",
      user: readAccount(),
    };
  };
  // Normal pages share donut-auth. The admin console keeps its MFA session in memory.
  const signOut = async (options = {}) => {
    if (!supabaseClient) return { ok: false, message: "Sign-out is unavailable." };
    const userId = authUser?.id;
    const { error } = await supabaseClient.auth.signOut({ scope: "local" });
    if (error) return { ok: false, message: error.message || "Couldn’t sign out. Try again." };
    if (userId && !options.fromTab) {
      try { localStorage.setItem("donut-web-signout", JSON.stringify({ userId, at: Date.now() })); } catch {}
    }
    const shouldRedirectToSettings = options?.redirect !== false && settingsPage;
    if (shouldRedirectToSettings && (location.pathname !== settingsUrl.pathname || location.search || location.hash)) {
      location.replace(settingsUrl);
    }
    return { ok: true };
  };
  const updateUsername = async (rawUsername) => {
    const next = String(rawUsername || "").trim();
    if (!supabaseClient || !authUser) return { ok: false, message: "Sign in to update your username." };
    if (!/^[A-Za-z0-9][A-Za-z0-9_.-]{2,23}$/.test(next)) {
      return { ok: false, message: "Use 3–24 characters. Start with a letter or number. You can also use periods, underscores, and hyphens." };
    }
    if (next === username(authUser)) return { ok: true, message: "Username is already up to date." };
    const { data, error } = await supabaseClient.auth.updateUser({ data: { username: next } });
    if (error) return { ok: false, message: "Could not update your username. Try again." };
    if (data?.user) {
      authUser = data.user;
      updateTriggers();
      notifyAttendanceSession();
      broadcastSyncUpdate(authUser.id);
    }
    return { ok: true, message: "Username updated." };
  };
  const updateAvatar = async (rawValue) => {
    if (!supabaseClient || !authUser) return { ok: false, message: "Sign in to update your account logo." };
    const trimmed = typeof rawValue === "string" ? rawValue.trim() : "";
    let storedValue = "";
    if (!trimmed || trimmed === "default") {
      storedValue = "";
    } else if (trimmed.startsWith("emoji:")) {
      const em = trimmed.slice(6).trim().slice(0, 16);
      storedValue = em ? `emoji:${em}` : "";
    } else if (trimmed.startsWith("preset:")) {
      const preset = AVATAR_IMAGE_PRESETS.find((item) => item.id === trimmed.slice(7));
      if (!preset) return { ok: false, message: "Choose an available account logo." };
      storedValue = `preset:${preset.id}`;
    } else if (/^data:image\//i.test(trimmed)) {
      if (!isSafeImageUrl(trimmed)) {
        return { ok: false, message: "Choose a PNG, JPG, or WebP image small enough to sync." };
      }
      storedValue = trimmed;
    } else if (/^https?:\/\//i.test(trimmed)) {
      if (!isSafeImageUrl(trimmed)) {
        return { ok: false, message: "Use a valid https:// image URL." };
      }
      storedValue = trimmed.slice(0, 1500);
    } else {
      storedValue = `emoji:${trimmed.slice(0, 16)}`;
    }
    writeStoredAvatar(authUser.id, storedValue);
    const { data, error } = await supabaseClient.auth.updateUser({ data: { donut_avatar: storedValue } });
    if (error) return { ok: false, message: "Could not save your account logo. Try a smaller image or an emoji." };
    if (data?.user) {
      authUser = data.user;
    } else {
      authUser = { ...authUser, user_metadata: { ...(authUser.user_metadata || {}), donut_avatar: storedValue } };
    }
    broadcastSyncUpdate(authUser.id);
    updateTriggers();
    renderLogoModalState();
    notifyAttendanceSession();
    return { ok: true, message: storedValue ? "Account logo updated." : "Reset to default Apple Memoji.", user: readAccount() };
  };
  const resetProfile = () => {
    layer.querySelector(".account-title").textContent = "One account, every Donut Studio app.";
    layer.querySelector(".account-copy").textContent = accountCopy;
    layer.querySelector(".account-preview-note").textContent = "";
    layer.querySelector(".account-tabs").hidden = false;
    const resetPanel = layer.querySelector("#account-panel-reset");
    if (resetPanel) resetPanel.hidden = true;
    setTab("create");
  };

  const userProfileSignature = (user) => {
    if (!user) return "";
    const meta = user.user_metadata || {};
    return JSON.stringify([user.id || "", user.email || "", user.new_email || "", meta.username || "", meta.full_name || "", meta.name || "", meta.donut_avatar || "", meta.donut_sync || null]);
  };
  const getSyncData = () => {
    const raw = authUser?.user_metadata?.donut_sync;
    return raw && typeof raw === "object" ? raw : {};
  };
  const SYNC_PREF_KEYS = ["watchContinueWatching", "watchWatchlist", "watchLiked", "watchCwDeleted", "gamesRecent", "gamesSaved"];
  const syncTabId = `${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
  const syncBroadcast = typeof BroadcastChannel === "function" ? new BroadcastChannel("donut-sync") : null;
  let syncChannel = null;
  const mergeCwDeletedMap = (base, incoming) => {
    const out = {};
    for (const srcMap of [base, incoming]) {
      if (!srcMap || typeof srcMap !== "object") continue;
      for (const [k, v] of Object.entries(srcMap)) {
        const ts = Number(v || 0);
        if (k && ts > Number(out[k] || 0)) out[k] = ts;
      }
    }
    const entries = Object.entries(out).sort((a, b) => b[1] - a[1]).slice(0, 80);
    return Object.fromEntries(entries);
  };
  const mergeCwList = (base, incoming, delMap) => {
    const del = delMap || {};
    const map = new Map();
    for (const item of [...(Array.isArray(base) ? base : []), ...(Array.isArray(incoming) ? incoming : [])]) {
      if (!item || typeof item !== "object") continue;
      const key = item.k || (item.id !== undefined ? `id:${item.id}` : "");
      if (!key) continue;
      const ts = Number(item.at || 0);
      if (del[key] && Number(del[key]) >= ts) continue;
      const prev = map.get(key);
      if (!prev || ts > Number(prev.at || 0) || (ts === Number(prev.at || 0) && Number(item.t || 0) > Number(prev.t || 0))) {
        map.set(key, item);
      }
    }
    return [...map.values()].sort((a, b) => Number(b.at || 0) - Number(a.at || 0)).slice(0, 20);
  };
  const broadcastSyncUpdate = (userId) => {
    if (!userId) return;
    const msg = { type: "sync-updated", userId, sender: syncTabId, at: Date.now() };
    try { syncBroadcast?.postMessage(msg); } catch {}
    try {
      if (syncChannel) {
        void syncChannel.send({ type: "broadcast", event: "sync-updated", payload: msg }).catch(() => {});
      }
    } catch {}
  };
  if (syncBroadcast) {
    syncBroadcast.addEventListener("message", (event) => {
      const msg = event?.data;
      if (!msg || msg.sender === syncTabId || !authUser?.id || msg.userId !== authUser.id) return;
      void syncRemoteUser(true);
    });
  }
  let lastRemoteSyncAt = 0;
  let remoteSyncPromise = null;
  let refreshingSession = false;
  const syncRemoteUser = async (force = false) => {
    if (!supabaseClient || !authUser) return readAccount();
    const now = Date.now();
    if (!force && now - lastRemoteSyncAt < 2000) return readAccount();
    if (remoteSyncPromise) return remoteSyncPromise;
    lastRemoteSyncAt = now;
    const owner = authUser.id;
    remoteSyncPromise = (async () => {
      try {
        let { data, error } = await supabaseClient.auth.getUser();
        if (authUser?.id !== owner) return readAccount();
        const authInvalid = (err) => Boolean(err && err.name !== "AuthRetryableFetchError" && (err.status === 400 || err.status === 401 || err.status === 403));
        if (error && (error.status === 401 || error.status === 403) && !refreshingSession) {
          refreshingSession = true;
          try {
            const refreshed = await supabaseClient.auth.refreshSession();
            if (authUser?.id !== owner) return readAccount();
            if (!refreshed.error && refreshed.data?.user) {
              ({ data, error } = await supabaseClient.auth.getUser());
            } else if (authInvalid(refreshed.error)) {
              await supabaseClient.auth.signOut({ scope: "local" }).catch(() => {});
              authUser = null;
              updateTriggers();
              notifyAttendanceSession();
              resetProfile();
              return null;
            }
          } finally {
            refreshingSession = false;
          }
        } else if (authInvalid(error)) {
          await supabaseClient.auth.signOut({ scope: "local" }).catch(() => {});
          authUser = null;
          updateTriggers();
          notifyAttendanceSession();
          resetProfile();
          return null;
        }
        if (error || !data?.user || authUser?.id !== owner || data.user.id !== owner) return readAccount();
        const remoteUser = data.user;
        if (!authUser || remoteUser.id !== authUser.id || userProfileSignature(remoteUser) !== userProfileSignature(authUser)) {
          const prevSyncSig = JSON.stringify(authUser?.user_metadata?.donut_sync || null);
          const nextSyncSig = JSON.stringify(remoteUser?.user_metadata?.donut_sync || null);
          authUser = remoteUser;
          updateTriggers();
          notifyAttendanceSession();
          if (prevSyncSig !== nextSyncSig) {
            window.dispatchEvent(new CustomEvent("donut-preferences-change", { detail: { ...accountPrefs, ...getSyncData() } }));
          }
          if (!refreshingSession) {
            refreshingSession = true;
            try {
              await supabaseClient.auth.refreshSession();
            } catch {
              // Ignore transient token refresh failures; live state already reflects server user.
            } finally {
              refreshingSession = false;
            }
          }
        }
      } catch {
        // Keep cached state when offline or on transient network errors.
      } finally {
        remoteSyncPromise = null;
      }
      return readAccount();
    })();
    return remoteSyncPromise;
  };

  let accountPrefs = { theme: "auto", boost_currency: "INR" };
  let prefsUserId = null;
  let prefsChannel = null;

  const teardownPreferences = () => {
    if (prefsChannel && supabaseClient) {
      try { supabaseClient.removeChannel(prefsChannel); } catch (_) {}
    }
    if (syncChannel && supabaseClient) {
      try { supabaseClient.removeChannel(syncChannel); } catch (_) {}
    }
    prefsChannel = null;
    syncChannel = null;
    prefsUserId = null;
  };

  const applyPreferenceRow = (row) => {
    const theme = row?.theme === "dark" || row?.theme === "light" || row?.theme === "auto" ? row.theme : "auto";
    const boost_currency = typeof row?.boost_currency === "string" && /^[A-Z]{3}$/.test(row.boost_currency) ? row.boost_currency : "INR";
    accountPrefs = { theme, boost_currency };
    window.DonutTheme?.applyAccountTheme?.(theme);
    window.dispatchEvent(new CustomEvent("donut-preferences-change", { detail: { ...accountPrefs, ...getSyncData() } }));
  };

  const loadPreferences = async (userId) => {
    if (!supabaseClient || !userId) return;
    try {
      const { data, error } = await supabaseClient
        .from("account_preferences")
        .select("theme, boost_currency")
        .eq("user_id", userId)
        .maybeSingle();
      if (error || authUser?.id !== userId) return;
      if (data) {
        applyPreferenceRow(data);
      } else {
        const initialTheme = window.DonutTheme?.hasPreference?.() ? window.DonutTheme.getPreference() : "auto";
        await savePreferences({ theme: initialTheme, boost_currency: accountPrefs.boost_currency });
      }
    } catch {
      // Ignore transient preference read failures.
    }
  };

  const subscribePreferences = (userId) => {
    if (!supabaseClient?.channel || !userId) return;
    teardownPreferences();
    prefsUserId = userId;
    try {
      prefsChannel = supabaseClient
        .channel(`account-prefs-${userId}`)
        .on("postgres_changes", {
          event: "*",
          schema: "public",
          table: "account_preferences",
          filter: `user_id=eq.${userId}`,
        }, (payload) => {
          if (authUser?.id !== userId) return;
          if (payload.eventType === "DELETE") applyPreferenceRow(null);
          else if (payload.new) applyPreferenceRow(payload.new);
        })
        .subscribe();
    } catch {
      prefsChannel = null;
    }
    try {
      syncChannel = supabaseClient
        .channel(`donut-sync-${userId}`, { config: { broadcast: { self: false } } })
        .on("broadcast", { event: "sync-updated" }, ({ payload }) => {
          if (!authUser?.id || payload?.userId !== authUser.id || payload?.sender === syncTabId) return;
          void syncRemoteUser(true);
        })
        .subscribe();
    } catch {
      syncChannel = null;
    }
  };

  const syncAccountPreferences = (user) => {
    const nextId = user?.id || null;
    if (!nextId) {
      teardownPreferences();
      accountPrefs = { theme: "auto", boost_currency: "INR" };
      window.DonutTheme?.applyAccountTheme?.(null);
      window.dispatchEvent(new CustomEvent("donut-preferences-change", { detail: { ...accountPrefs, ...getSyncData() } }));
      return;
    }
    if (prefsUserId !== nextId) {
      subscribePreferences(nextId);
      loadPreferences(nextId);
    }
  };

  let syncWriteChain = Promise.resolve();
  const savePreferences = async (patch) => {
    if (!patch || typeof patch !== "object") return false;
    const hasCorePref = patch.theme !== undefined || patch.boost_currency !== undefined;
    const next = {
      theme: patch.theme === "dark" || patch.theme === "light" || patch.theme === "auto" ? patch.theme : accountPrefs.theme,
      boost_currency: typeof patch.boost_currency === "string" && /^[A-Z]{3}$/.test(patch.boost_currency)
        ? patch.boost_currency : accountPrefs.boost_currency,
    };
    accountPrefs = next;

    let syncPatch = null;
    for (const k of SYNC_PREF_KEYS) {
      if (patch[k] !== undefined) {
        if (!syncPatch) syncPatch = {};
        syncPatch[k] = patch[k];
      }
    }

    if (!supabaseClient || !authUser?.id) return false;
    let ok = true;

    if (hasCorePref) {
      try {
        const { error } = await supabaseClient
          .from("account_preferences")
          .upsert({ user_id: authUser.id, ...next, updated_at: new Date().toISOString() });
        if (error) ok = false;
      } catch {
        ok = false;
      }
    }

    if (syncPatch) {
      const currentSync = getSyncData();
      const mergedSync = { ...currentSync, ...syncPatch };
      if (syncPatch.watchCwDeleted !== undefined || currentSync.watchCwDeleted !== undefined) {
        mergedSync.watchCwDeleted = mergeCwDeletedMap(currentSync.watchCwDeleted, syncPatch.watchCwDeleted);
      }
      if (syncPatch.watchContinueWatching !== undefined) {
        mergedSync.watchContinueWatching = mergeCwList(currentSync.watchContinueWatching, syncPatch.watchContinueWatching, mergedSync.watchCwDeleted);
      }
      if (JSON.stringify(mergedSync) !== JSON.stringify(currentSync)) {
        authUser = {
          ...authUser,
          user_metadata: { ...(authUser.user_metadata || {}), donut_sync: mergedSync },
        };
        const ownerId = authUser.id;
        const runWrite = async () => {
          try {
            const latest = getSyncData();
            const finalSync = { ...latest, ...syncPatch };
            if (syncPatch.watchCwDeleted !== undefined || latest.watchCwDeleted !== undefined) {
              finalSync.watchCwDeleted = mergeCwDeletedMap(latest.watchCwDeleted, syncPatch.watchCwDeleted);
            }
            if (syncPatch.watchContinueWatching !== undefined) {
              finalSync.watchContinueWatching = mergeCwList(latest.watchContinueWatching, syncPatch.watchContinueWatching, finalSync.watchCwDeleted);
            }
            const { data, error } = await supabaseClient.auth.updateUser({ data: { donut_sync: finalSync } });
            if (!error && data?.user) {
              authUser = data.user;
              window.dispatchEvent(new CustomEvent("donut-preferences-change", { detail: { ...accountPrefs, ...getSyncData() } }));
              broadcastSyncUpdate(ownerId);
            }
            return !error;
          } catch {
            return false;
          }
        };
        syncWriteChain = syncWriteChain.then(runWrite, runWrite);
        const writeOk = await syncWriteChain;
        if (!writeOk) ok = false;
      }
    }
    return ok;
  };

  window.addEventListener("donut-theme-user-change", (event) => {
    const nextTheme = event.detail?.theme;
    if (nextTheme) void savePreferences({ theme: nextTheme });
  });

  const appActivityLastSent = new Map();
  const trackApp = async (product, platform, kind = "active", version = "") => {
    if (!supabaseClient || !config?.url || !config?.publishableKey || !product || !platform) return false;
    let userId = authUser?.id || null;
    let accessToken = null;
    try {
      const { data } = await supabaseClient.auth.getSession();
      accessToken = data?.session?.access_token || null;
      userId = userId || data?.session?.user?.id || null;
    } catch {
      accessToken = null;
    }
    if (!userId || !accessToken) return false;
    const key = `${userId}:${product}:${platform}:${kind}`;
    const now = Date.now();
    const minInterval = kind === "active" ? 90 * 1000 : 2000;
    if (now - (appActivityLastSent.get(key) || 0) < minInterval) return false;
    appActivityLastSent.set(key, now);
    try {
      const response = await fetch(`${config.url}/rest/v1/rpc/record_user_app_activity`, {
        method: "POST",
        keepalive: true,
        headers: {
          apikey: config.publishableKey,
          Authorization: `Bearer ${accessToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          p_product: product,
          p_platform: platform,
          p_kind: kind,
          p_version: typeof version === "string" ? version.slice(0, 32) : "",
        }),
      });
      if (!response.ok) {
        appActivityLastSent.delete(key);
        return false;
      }
      return true;
    } catch {
      appActivityLastSent.delete(key);
      return false;
    }
  };

  const updateLauncherSources = async (sources) => {
    if (!authUser || !supabaseClient) return { ok: false, message: "Sign in first." };
    const clean = Array.isArray(sources) ? sources : [];
    const { data, error } = await supabaseClient.auth.updateUser({ data: { launcher_sources: clean } });
    if (error) return { ok: false, message: "Couldn't update linked sources." };
    if (data?.user) {
      authUser = data.user;
      updateTriggers();
    }
    return { ok: true, message: "Updated linked sources.", user: readAccount() };
  };

  window.DonutAccount = {
    getUser: readAccount,
    getUserId: () => authUser?.id || null,
    getClient: () => supabaseClient,
    getPreferences: () => ({ ...accountPrefs, ...getSyncData() }),
    savePreferences,
    trackApp,
    isReady: () => authReady,
    getSettingsUrl,
    getSubscriptionUrl,
    getBillingUrl,
    open,
    openLogoModal,
    updateName,
    updateUsername,
    updateEmail,
    updateAvatar,
    getAvatarInfo: () => getUserAvatarInfo(authUser),
    renderAvatarInto,
    compressAvatarFile,
    AVATAR_PRESETS,
    AVATAR_IMAGE_PRESETS,
    updateLauncherSources,
    signOut,
    sync: () => syncRemoteUser(true),
  };
  window.DonutAccount.askProductHelp = async (prompt, reference) => {
    if (!authUser?.email_confirmed_at || !supabaseClient) return null;
    const { data, error } = await supabaseClient.functions.invoke("donut-admin", {
      body: { action: "product_help", prompt, reference },
    });
    return !error && typeof data?.text === "string" ? data : null;
  };

  buttons.forEach((button) => {
    button.setAttribute("aria-haspopup", "menu");
    button.setAttribute("aria-expanded", "false");
    button.addEventListener("click", (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (settingsPage && readAccount()) return;
      openDropdown(button);
    });
  });
  accountLinks.forEach((link) => {
    if (link.hasAttribute("data-account-local") || settingsPage) return;
    link.addEventListener("click", (e) => {
      if (readAccount()) {
        e.preventDefault();
        e.stopPropagation();
        open("create", false, link);
      }
    });
  });
  dropdown.addEventListener("click", async (e) => {
    const link = e.target.closest("a.account-dd-item");
    if (link) {
      closeDropdown();
      return;
    }
    const item = e.target.closest("[data-dd-action]");
    if (!item) return;
    const action = item.dataset.ddAction;
    closeDropdown();
    const isSignedIn = Boolean(readAccount());
    // Allow Pricing without signing in; all other account actions prompt Sign In / Create Account for guests
    if (action === "subscription") {
      window.location.assign(getSubscriptionUrl());
    } else if (action === "signin" || !isSignedIn) {
      open("signin", false, null);
    } else if (action === "settings") {
      window.location.assign(getSettingsUrl());
    } else if (action === "billing") {
      window.location.assign(getBillingUrl());
    } else if (action === "watch:history") {
      window.location.assign(getContinueWatchingUrl());
    } else if (action === "logo") {
      openLogoModal();
    } else if (action === "signout") {
      await signOut({ redirect: false });
    } else if (action === "attendance:sync") {
      await syncRemoteUser(true);
    } else {
      window.dispatchEvent(new CustomEvent("donut-account-menu", { detail: { action } }));
    }
  });
  subCloseBtn?.addEventListener("click", close);
  logoPresetsEl?.addEventListener("click", async (e) => {
    const btn = e.target.closest("[data-logo-preset]");
    if (!btn) return;
    btn.disabled = true;
    if (logoMessageEl) {
      logoMessageEl.textContent = "Saving…";
      logoMessageEl.dataset.kind = "";
    }
    const res = await updateAvatar(btn.dataset.logoPreset || "default");
    if (logoMessageEl) {
      logoMessageEl.textContent = res.message || "";
      logoMessageEl.dataset.kind = res.ok ? "" : "error";
    }
    btn.disabled = false;
  });
  logoResetBtn?.addEventListener("click", async () => {
    logoResetBtn.disabled = true;
    const res = await updateAvatar("default");
    if (logoMessageEl) {
      logoMessageEl.textContent = res.message || "";
      logoMessageEl.dataset.kind = res.ok ? "" : "error";
    }
    logoResetBtn.disabled = false;
  });
  logoUploadBtn?.addEventListener("click", () => logoFileInput?.click());
  logoFileInput?.addEventListener("change", async () => {
    const file = logoFileInput.files?.[0];
    logoFileInput.value = "";
    if (!file) return;
    logoUploadBtn.disabled = true;
    if (logoMessageEl) {
      logoMessageEl.textContent = "Processing logo…";
      logoMessageEl.dataset.kind = "";
    }
    try {
      const dataUrl = await compressAvatarFile(file);
      const res = await updateAvatar(dataUrl);
      if (logoMessageEl) {
        logoMessageEl.textContent = res.message || "";
        logoMessageEl.dataset.kind = res.ok ? "" : "error";
      }
    } catch (err) {
      if (logoMessageEl) {
        logoMessageEl.textContent = err?.message || "Could not upload image.";
        logoMessageEl.dataset.kind = "error";
      }
    } finally {
      logoUploadBtn.disabled = false;
    }
  });
  logoForm?.addEventListener("submit", async (e) => {
    e.preventDefault();
    const submitBtn = logoForm.querySelector('button[type="submit"]');
    if (submitBtn) submitBtn.disabled = true;
    const res = await updateAvatar(logoInput?.value || "default");
    if (logoMessageEl) {
      logoMessageEl.textContent = res.message || "";
      logoMessageEl.dataset.kind = res.ok ? "" : "error";
    }
    if (submitBtn) submitBtn.disabled = false;
  });
  document.addEventListener("pointerdown", (e) => {
    if (dropdown.hidden) return;
    if (dropdown.contains(e.target) || activeTriggerEl?.contains(e.target)) return;
    closeDropdown();
  });
  window.addEventListener("resize", () => positionDropdown());
  window.addEventListener("scroll", () => positionDropdown(), { passive: true });
  if (manualTrigger || settingsPage) {
    document.addEventListener("click", (event) => {
      const trigger = event.target.closest("[data-donut-account]");
      if (trigger) {
        const mode = trigger.dataset.donutAccount;
        open(mode === "signin" ? "signin" : "create");
      }
    });
  }
  closeButton.addEventListener("click", close);
  guestButton?.addEventListener("click", close);
  layer.addEventListener("click", (event) => { if (event.target === layer) close(); });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      if (!dropdown.hidden) closeDropdown();
      else if (!layer.hidden) close();
    }
  });
  tabs.forEach((tab) => tab.addEventListener("click", () => setTab(tab.id.replace("account-tab-", ""))));
  layer.querySelectorAll("form[data-account-form]").forEach((form) => {
    form.addEventListener("submit", async (event) => {
      event.preventDefault();
      const data = new FormData(form);
      const email = String(data.get("email") || "").trim();
      const name = String(data.get("name") || "").trim();
      const password = String(data.get("password") || "");
      const message = form.querySelector(".account-message");
      const submit = form.querySelector('button[type="submit"]');
      message.dataset.kind = "";
      if (!supabaseClient) {
        message.textContent = "Donut Studio sign-in could not load. Refresh the page and try again.";
        message.dataset.kind = "error";
        return;
      }
      const originalText = submit.textContent;
      submit.disabled = true;
      submit.textContent = form.dataset.accountForm === "create" ? "Creating account…" : "Signing in…";
      message.textContent = "";
      try {
        const redirectTo = getSafeRedirect();
        const result = form.dataset.accountForm === "create"
          ? await supabaseClient.auth.signUp({
            email,
            password,
            options: { data: { full_name: name }, emailRedirectTo: redirectTo },
          })
          : await signInFromAccount(email, password);
        if (result.redirected) return;
        if (result.error) throw result.error;
        if (form.dataset.accountForm === "create" && !result.data.session) {
          message.textContent = "Check your email for a confirmation link to finish creating your account.";
        } else {
          message.textContent = "You’re signed in.";
          updateTriggers();
          close();
        }
      } catch (error) {
        message.textContent = form.dataset.accountForm === "create"
          ? signupErrorMessage(error)
          : "Email or password is incorrect, or sign-in is temporarily unavailable.";
        message.dataset.kind = "error";
      } finally {
        submit.disabled = false;
        submit.textContent = originalText;
      }
    });
  });
  layer.querySelectorAll("[data-reset-password]").forEach((button) => button.addEventListener("click", async () => {
    const form = button.closest("form");
    const message = form?.querySelector(".account-message");
    const email = String(form?.elements.email?.value || "").trim();
    if (!supabaseClient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      if (message) {
        message.textContent = "Enter a valid email address above, then click Forgot password?.";
        message.dataset.kind = "error";
      }
      form?.elements.email?.focus();
      return;
    }
    const originalText = button.textContent;
    button.disabled = true;
    button.textContent = "Sending reset link…";
    if (message) {
      message.textContent = "";
      message.dataset.kind = "";
    }
    try {
      const { error } = await supabaseClient.auth.resetPasswordForEmail(email, { redirectTo: getSafeRedirect() });
      if (error) throw error;
      // Same response whether the account exists or not.
      if (message) {
        message.textContent = "If an account matches that email, password reset instructions will arrive shortly.";
        message.dataset.kind = "";
      }
    } catch (error) {
      if (message) {
        message.textContent = recoveryErrorMessage(error);
        message.dataset.kind = "error";
      }
    } finally {
      button.disabled = false;
      button.textContent = originalText;
    }
  }));
  layer.querySelector("[data-password-reset-form]")?.addEventListener("submit", async (event) => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = form.querySelector(".account-message");
    const submit = form.querySelector('button[type="submit"]');
    const originalText = submit.textContent;
    submit.disabled = true;
    submit.textContent = "Saving…";
    message.textContent = "";
    message.dataset.kind = "";
    try {
      const { error } = await supabaseClient.auth.updateUser({ password: String(new FormData(form).get("password") || "") });
      if (error) throw error;
      form.reset();
      await supabaseClient.auth.signOut({ scope: "global" });
      resetProfile();
      setTab("signin");
      const signinMessage = layer.querySelector("#account-panel-signin .account-message");
      if (signinMessage) {
        layer.querySelector(".account-title").textContent = "Sign in to Donut Studio.";
        layer.querySelector(".account-copy").textContent = "Use your email and new password.";
        layer.querySelector(".account-tabs").hidden = false;
        signinMessage.textContent = "Password updated. Sign in with your new password.";
        signinMessage.dataset.kind = "";
      }
    } catch {
      message.textContent = "Could not update the password. The link may have expired; request another reset email.";
      message.dataset.kind = "error";
    } finally {
      submit.disabled = false;
      submit.textContent = originalText;
    }
  });
  if (supabaseClient) {
    const callbackParams = new URLSearchParams(window.location.search);
    const hashParams = new URLSearchParams(window.location.hash.slice(1));
    const isRecoveryCallback = callbackParams.get("type") === "recovery" || hashParams.get("type") === "recovery";
    if (isRecoveryCallback) recovering = true;
    const returningFromAuthLink = callbackParams.has("code") && !isRecoveryCallback && !invitationToken;
    const authNotice = callbackParams.get("message");
    const authError = callbackParams.get("error_description") || hashParams.get("error_description");
    supabaseClient.auth.onAuthStateChange((event, session) => {
      const nextUser = session?.user || null;
      const unchangedRefresh = authReady && event === "TOKEN_REFRESHED" && userProfileSignature(nextUser) === userProfileSignature(authUser);
      authReady = true;
      authUser = nextUser;
      if (!unchangedRefresh) {
        updateTriggers();
        notifyAttendanceSession();
      }
      syncAccountPreferences(authUser);
      if (authUser && (event === "INITIAL_SESSION" || event === "SIGNED_IN")) {
        syncRemoteUser(true);
      }
      const invited = Boolean(invitationToken && session?.access_token === invitationToken);
      if (event === "PASSWORD_RECOVERY" || invited) {
        recovering = true;
        if (invited) invitationToken = null;
        layer.hidden = false;
        document.body.style.overflow = "hidden";
        layer.querySelector(".account-title").textContent = "Choose a new password.";
        layer.querySelector(".account-copy").textContent = "Use a new password for your Donut Studio account.";
        layer.querySelector(".account-preview-note").textContent = invited
          ? "Your invitation is confirmed. Choose a password, then sign in with it."
          : "Your reset link is verified. Set a new password to continue.";
        layer.querySelector(".account-tabs").hidden = true;
        panels.forEach((panel) => { panel.hidden = true; });
        layer.querySelector("#account-panel-reset").hidden = false;
        layer.querySelector("#account-password-new")?.focus();
      } else if (authUser && returningFromAuthLink && !recovering && !settingsPage) {
        window.location.replace(settingsUrl);
      } else if (authUser && !layer.hidden && (!menuPanel || menuPanel.hidden) && (!logoPanel || logoPanel.hidden) && (!subPanel || subPanel.hidden) && !recovering && (event === "SIGNED_IN" || event === "INITIAL_SESSION")) {
        close();
      } else if (event === "SIGNED_OUT") {
        recovering = false;
        resetProfile();
      } else if (event === "INITIAL_SESSION" && welcomePrompt && !authUser && !returningFromAuthLink && !authError && layer.hidden) {
        open("create", true);
      }
    });
    window.addEventListener("focus", () => { syncRemoteUser(); if (authUser?.id) loadPreferences(authUser.id); });
    document.addEventListener("visibilitychange", () => { if (!document.hidden) { syncRemoteUser(); if (authUser?.id) loadPreferences(authUser.id); } });
    setInterval(() => { if (!document.hidden && authUser) syncRemoteUser(); }, 20000);
    function reconcileWebsiteSession() {
      supabaseClient.auth.getSession().then(({ data }) => {
        const nextUser = data?.session?.user || null;
        if (!nextUser && authUser) {
          authUser = null;
          updateTriggers();
          notifyAttendanceSession();
          syncAccountPreferences(null);
          resetProfile();
          return;
        }
        if (nextUser && userProfileSignature(nextUser) !== userProfileSignature(authUser)) {
          authUser = nextUser;
          updateTriggers();
          notifyAttendanceSession();
          syncAccountPreferences(authUser);
        }
        if (nextUser) syncRemoteUser(true);
      }).catch(() => {});
    }
    window.addEventListener("pageshow", event => { if (event.persisted) reconcileWebsiteSession(); });
    window.addEventListener("storage", event => {
      if (event.key === "donut-auth" || event.key === null) reconcileWebsiteSession();
      if (event.key === "donut-web-signout" && authUser) {
        try {
          const notice = JSON.parse(event.newValue);
          if (notice?.admin && notice.userId === authUser.id) void signOut({ fromTab: true, redirect: false });
        } catch {}
      }
    });
    if (authNotice) {
      open();
      layer.querySelector(".account-preview-note").textContent = authNotice;
    }
    if (authError) {
      open("signin");
      const message = layer.querySelector("#account-panel-signin .account-message");
      message.textContent = "This account link could not be verified. Please try again.";
      message.dataset.kind = "error";
    }
  } else if (welcomePrompt) open("create", true);

  const themeControls = [...document.querySelectorAll(".hub-theme-toggle, .theme-toggle, #theme")];
  const updateThemeLabels = () => {
    const isDark = document.body.classList.contains("dark-mode") || document.documentElement.getAttribute("data-theme") === "dark";
    themeControls.forEach((button) => {
      const nextTheme = isDark ? "light" : "dark";
      button.innerHTML = nextTheme === "dark"
        ? '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M20.985 12.486a9 9 0 1 1-9.473-9.472c.405-.022.617.46.402.804a6.5 6.5 0 0 0 8.268 8.268c.344-.215.826-.003.803.4Z"/></svg>'
        : '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.93 4.93l1.42 1.42m11.3 11.3 1.42 1.42M2 12h2m16 0h2M4.93 19.07l1.42-1.42m11.3-11.3 1.42-1.42"/></svg>';
      button.setAttribute("aria-label", `Switch to ${nextTheme} mode`);
      button.title = `Switch to ${nextTheme} mode`;
    });
  };
  updateThemeLabels();
  window.addEventListener("donut-theme-change", updateThemeLabels);
  document.addEventListener("click", (event) => {
    if (event.target.closest(".hub-theme-toggle, .theme-toggle, #theme")) window.setTimeout(updateThemeLabels, 0);
  });
  window.addEventListener("hashchange", updateTriggers);
  updateTriggers();
})();
