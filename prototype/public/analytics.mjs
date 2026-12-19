const MEASUREMENT_ID = "G-H0CN3KZSPQ";
const OPT_OUT_KEY = "lowspec-analytics-opt-out";
const LIVE_HOSTS = new Set(["lowspecgames.com", "www.lowspecgames.com", "lowspec-azure.vercel.app"]);

let initialized = false;

export function analyticsAllowed() {
  if (typeof window === "undefined" || !LIVE_HOSTS.has(window.location.hostname)) return false;
  if (navigator.doNotTrack === "1" || navigator.globalPrivacyControl === true) return false;
  try {
    if (localStorage.getItem(OPT_OUT_KEY) === "1") return false;
  } catch {}
  return true;
}

export function initAnalytics() {
  if (initialized || !analyticsAllowed()) return false;
  initialized = true;
  window.dataLayer = window.dataLayer || [];
  window.gtag = window.gtag || function gtag() { window.dataLayer.push(arguments); };
  window.gtag("js", new Date());
  window.gtag("config", MEASUREMENT_ID, {
    allow_google_signals: false,
    allow_ad_personalization_signals: false,
    anonymize_ip: true,
  });
  const script = document.createElement("script");
  script.async = true;
  script.src = `https://www.googletagmanager.com/gtag/js?id=${MEASUREMENT_ID}`;
  document.head.appendChild(script);
  return true;
}

export function trackEvent(name, params = {}) {
  if (!analyticsAllowed()) return;
  if (!initialized) initAnalytics();
  if (typeof window.gtag === "function") {
    window.gtag("event", name, params);
  }
}
