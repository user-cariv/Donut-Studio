(() => {
  "use strict";

  const CACHE_KEY = "donut_currency_v1";
  const COUNTRY_URL = "https://get.geojs.io/v1/ip/country.json";
  const FX_URL = "https://open.er-api.com/v6/latest/INR";

  const COUNTRY_TO_CURRENCY = {
    IN: "INR", US: "USD", PR: "USD", GU: "USD", VI: "USD", AS: "USD", MP: "USD", EC: "USD", SV: "USD", PA: "USD",
    GB: "GBP", IM: "GBP", JE: "GBP", GG: "GBP",
    CA: "CAD", AU: "AUD", NZ: "NZD", SG: "SGD", HK: "HKD", TW: "TWD", MO: "MOP",
    JP: "JPY", KR: "KRW", CN: "CNY",
    AE: "AED", SA: "SAR", QA: "QAR", KW: "KWD", BH: "BHD", OM: "OMR", JO: "JOD", IL: "ILS", TR: "TRY",
    PK: "PKR", BD: "BDT", LK: "LKR", NP: "NPR", MV: "MVR", BT: "BTN", AF: "AFN",
    TH: "THB", MY: "MYR", ID: "IDR", PH: "PHP", VN: "VND", KH: "KHR", MM: "MMK",
    CH: "CHF", LI: "CHF", NO: "NOK", SE: "SEK", DK: "DKK", IS: "ISK",
    PL: "PLN", CZ: "CZK", HU: "HUF", RO: "RON", BG: "BGN", UA: "UAH", RU: "RUB", RS: "RSD",
    BR: "BRL", MX: "MXN", AR: "ARS", CL: "CLP", CO: "COP", PE: "PEN", UY: "UYU", CR: "CRC", GT: "GTQ", DO: "DOP",
    ZA: "ZAR", NG: "NGN", KE: "KES", EG: "EGP", MA: "MAD", GH: "GHS", TZ: "TZS", UG: "UGX", ET: "ETB",
    DE: "EUR", FR: "EUR", ES: "EUR", IT: "EUR", NL: "EUR", BE: "EUR", PT: "EUR", AT: "EUR", IE: "EUR",
    FI: "EUR", GR: "EUR", LU: "EUR", SK: "EUR", SI: "EUR", EE: "EUR", LV: "EUR", LT: "EUR", MT: "EUR",
    CY: "EUR", HR: "EUR", MC: "EUR", SM: "EUR", VA: "EUR", AD: "EUR", ME: "EUR", XK: "EUR"
  };

  const ZERO_DECIMAL = new Set(["JPY", "KRW", "VND", "IDR", "CLP", "ISK", "HUF", "TWD", "PKR"]);
  const CURRENCY_LABELS = {
    INR: "INR (₹)", USD: "USD ($)", EUR: "EUR (€)", GBP: "GBP (£)", CAD: "CAD (C$)",
    AUD: "AUD (A$)", NZD: "NZD (NZ$)", JPY: "JPY (¥)", KRW: "KRW (₩)", CNY: "CNY (¥)",
    SGD: "SGD (S$)", HKD: "HKD (HK$)", AED: "AED", SAR: "SAR", CHF: "CHF", BRL: "BRL (R$)",
    MXN: "MXN", ZAR: "ZAR", THB: "THB (฿)", MYR: "MYR", IDR: "IDR", PHP: "PHP (₱)",
    VND: "VND (₫)", PKR: "PKR", BDT: "BDT", LKR: "LKR", NPR: "NPR", TRY: "TRY (₺)"
  };

  const CURRENCY_TO_COUNTRY = {
    INR: "IN", USD: "US", GBP: "GB", EUR: "DE", CAD: "CA", AUD: "AU", NZD: "NZ",
    JPY: "JP", KRW: "KR", CNY: "CN", SGD: "SG", HKD: "HK", AED: "AE", SAR: "SA",
    CHF: "CH", BRL: "BR", MXN: "MX", ZAR: "ZA", THB: "TH", MYR: "MY", IDR: "ID",
    PHP: "PH", VND: "VN", PKR: "PK", BDT: "BD", LKR: "LK", NPR: "NP", TRY: "TR"
  };

  function todayKey() {
    const d = new Date();
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}-${String(d.getUTCDate()).padStart(2, "0")}`;
  }

  function guessCountryFromBrowser() {
    try {
      const tz = Intl.DateTimeFormat().resolvedOptions().timeZone || "";
      if (/^Asia\/(Kolkata|Calcutta)$/i.test(tz)) return "IN";
      if (/^America\/(New_York|Detroit|Chicago|Denver|Phoenix|Los_Angeles|Anchorage|Honolulu|Indiana\/)/i.test(tz)) return "US";
      if (/^America\/(Toronto|Vancouver|Edmonton|Winnipeg|Halifax|St_Johns)/i.test(tz)) return "CA";
      if (/^America\/Sao_Paulo|^America\/Rio/i.test(tz)) return "BR";
      if (/^America\/Mexico_City/i.test(tz)) return "MX";
      if (/^Europe\/London/i.test(tz)) return "GB";
      if (/^Europe\/(Berlin|Paris|Madrid|Rome|Amsterdam|Brussels|Lisbon|Vienna|Dublin|Helsinki|Athens|Warsaw)/i.test(tz)) return tz.includes("Warsaw") ? "PL" : "DE";
      if (/^Europe\/Zurich/i.test(tz)) return "CH";
      if (/^Australia\//i.test(tz)) return "AU";
      if (/^Pacific\/Auckland/i.test(tz)) return "NZ";
      if (/^Asia\/Tokyo/i.test(tz)) return "JP";
      if (/^Asia\/Seoul/i.test(tz)) return "KR";
      if (/^Asia\/Shanghai|^Asia\/Chongqing/i.test(tz)) return "CN";
      if (/^Asia\/Singapore/i.test(tz)) return "SG";
      if (/^Asia\/Hong_Kong/i.test(tz)) return "HK";
      if (/^Asia\/Dubai/i.test(tz)) return "AE";
      if (/^Asia\/Riyadh/i.test(tz)) return "SA";
      if (/^Asia\/Karachi/i.test(tz)) return "PK";
      if (/^Asia\/Dhaka/i.test(tz)) return "BD";
      if (/^Asia\/Colombo/i.test(tz)) return "LK";
      if (/^Asia\/Kathmandu/i.test(tz)) return "NP";
      if (/^Asia\/Bangkok/i.test(tz)) return "TH";
      if (/^Asia\/Kuala_Lumpur/i.test(tz)) return "MY";
      if (/^Asia\/Jakarta/i.test(tz)) return "ID";
      if (/^Asia\/Manila/i.test(tz)) return "PH";
    } catch {}
    const langs = Array.isArray(navigator.languages) ? navigator.languages : [navigator.language || "en-IN"];
    for (const l of langs) {
      const m = String(l || "").match(/[-_]([A-Z]{2})(?:$|[-_])/i);
      if (m && COUNTRY_TO_CURRENCY[m[1].toUpperCase()]) return m[1].toUpperCase();
    }
    return "IN";
  }

  function queryOverrides() {
    const qs = new URLSearchParams(location.search);
    const c = (qs.get("country") || "").trim().toUpperCase();
    const cur = (qs.get("currency") || "").trim().toUpperCase();
    return {
      country: /^[A-Z]{2}$/.test(c) ? c : "",
      currency: /^[A-Z]{3}$/.test(cur) ? cur : ""
    };
  }

  const ov = queryOverrides();
  const state = {
    country: ov.country || (ov.currency && CURRENCY_TO_COUNTRY[ov.currency]) || "IN",
    countryName: "",
    currency: ov.currency || COUNTRY_TO_CURRENCY[ov.country] || "INR",
    rate: 1,
    date: todayKey(),
    live: false
  };

  function convert(inrAmount) {
    const n = Number(inrAmount) || 0;
    if (state.currency === "INR" || !state.rate) return n;
    return n * state.rate;
  }

  function decimalsFor(cur, val) {
    if (cur === "INR") return Number.isInteger(Math.round(val * 100) / 100) ? 0 : 2;
    if (ZERO_DECIMAL.has(cur)) return 0;
    return 2;
  }

  function format(inrAmount, opts = {}) {
    const cur = state.currency || "INR";
    const val = convert(inrAmount);
    const dec = opts.forceDecimals !== undefined ? opts.forceDecimals : decimalsFor(cur, val);
    try {
      return new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: cur,
        minimumFractionDigits: dec,
        maximumFractionDigits: dec
      }).format(val);
    } catch {
      return `${cur} ${val.toFixed(dec)}`;
    }
  }

  function formatParts(inrAmount) {
    const cur = state.currency || "INR";
    const val = convert(inrAmount);
    const dec = decimalsFor(cur, val);
    try {
      const nf = new Intl.NumberFormat(undefined, {
        style: "currency",
        currency: cur,
        minimumFractionDigits: dec,
        maximumFractionDigits: dec
      });
      const parts = nf.formatToParts(val);
      const sym = parts.filter(p => p.type === "currency").map(p => p.value).join("") || cur;
      const amt = parts.filter(p => p.type !== "currency" && p.type !== "literal").map(p => p.value).join("").trim() || val.toFixed(dec);
      return { symbol: sym, amount: amt, formatted: nf.format(val) };
    } catch {
      const amt = val.toFixed(dec);
      return { symbol: cur, amount: amt, formatted: `${cur} ${amt}` };
    }
  }

  function currencyLabel() {
    const cur = state.currency || "INR";
    if (CURRENCY_LABELS[cur]) return CURRENCY_LABELS[cur];
    try {
      const sym = new Intl.NumberFormat(undefined, { style: "currency", currency: cur, maximumFractionDigits: 0 })
        .formatToParts(0).find(p => p.type === "currency")?.value || "";
      return sym && sym !== cur ? `${cur} (${sym})` : cur;
    } catch {
      return cur;
    }
  }

  function emit() {
    window.dispatchEvent(new CustomEvent("donut-currency-change", { detail: get() }));
  }

  function get() {
    return {
      country: state.country,
      countryName: state.countryName,
      currency: state.currency,
      rate: state.rate,
      date: state.date,
      live: state.live,
      isINR: state.currency === "INR",
      convert,
      format,
      formatParts,
      label: currencyLabel
    };
  }

  function readCache() {
    try {
      const raw = JSON.parse(localStorage.getItem(CACHE_KEY) || "null");
      if (!raw || raw.date !== todayKey() || !raw.rates) return null;
      return raw;
    } catch {
      return null;
    }
  }

  function applyState(country, countryName, currency, rate, date, live) {
    state.country = country || "IN";
    state.countryName = countryName || "";
    state.currency = currency || "INR";
    state.rate = (currency === "INR" || !Number.isFinite(rate) || rate <= 0) ? 1 : rate;
    state.date = date || todayKey();
    state.live = Boolean(live);
    emit();
  }

  async function init() {
    const today = todayKey();
    const cached = readCache();
    if (cached && !ov.country && !ov.currency) {
      const cur = COUNTRY_TO_CURRENCY[cached.country] || "USD";
      const rate = cur === "INR" ? 1 : Number(cached.rates[cur] || 0);
      if (cur === "INR" || rate > 0) {
        applyState(cached.country, cached.countryName || "", cur, rate, today, true);
        return;
      }
    }

    // Fast browser-side fallback while live requests resolve
    const guessCountry = ov.country || guessCountryFromBrowser();
    const guessCur = ov.currency || COUNTRY_TO_CURRENCY[guessCountry] || "USD";
    if (cached && cached.rates && (guessCur === "INR" || Number(cached.rates[guessCur]) > 0)) {
      applyState(guessCountry, "", guessCur, guessCur === "INR" ? 1 : Number(cached.rates[guessCur]), today, true);
      return;
    }

    const fetchJson = async (url, ms = 6000) => {
      const ctrl = typeof AbortController !== "undefined" ? new AbortController() : null;
      const tm = ctrl ? setTimeout(() => ctrl.abort(), ms) : 0;
      try {
        const res = await fetch(url, { cache: "no-store", signal: ctrl ? ctrl.signal : undefined });
        if (!res.ok) return null;
        return await res.json();
      } catch {
        return null;
      } finally {
        if (tm) clearTimeout(tm);
      }
    };

    const [geo, fx] = await Promise.all([
      ov.country ? Promise.resolve({ country: ov.country, name: "" }) : fetchJson(COUNTRY_URL, 5500),
      fetchJson(FX_URL, 6500)
    ]);

    const country = (geo?.country && /^[A-Z]{2}$/i.test(geo.country))
      ? geo.country.toUpperCase()
      : guessCountry;
    const countryName = String(geo?.name || "");
    const targetCur = ov.currency || COUNTRY_TO_CURRENCY[country] || (country === "IN" ? "INR" : "USD");
    const rates = (fx && fx.result === "success" && fx.rates && typeof fx.rates === "object") ? fx.rates : null;

    if (rates && !ov.country && !ov.currency) {
      try {
        localStorage.setItem(CACHE_KEY, JSON.stringify({ date: today, country, countryName, rates }));
      } catch {}
    }

    if (targetCur === "INR") {
      applyState("IN", countryName || "India", "INR", 1, today, Boolean(rates || geo));
    } else if (rates && Number(rates[targetCur]) > 0) {
      applyState(country, countryName, targetCur, Number(rates[targetCur]), today, true);
    } else if (rates && Number(rates.USD) > 0) {
      applyState(country, countryName, "USD", Number(rates.USD), today, true);
    } else {
      applyState("IN", "India", "INR", 1, today, false);
    }
  }

  window.DonutCurrency = { get, format, formatParts, convert, label: currencyLabel };
  void init();
})();
