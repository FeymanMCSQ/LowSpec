const SITE_ORIGIN = "https://lowspecgames.com";
const GA4_MEASUREMENT_ID = "G-H0CN3KZSPQ";

// 43-byte transparent 1x1 GIF
const PIXEL_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64"
);

export const HARDWARE_PRESETS = {
  uhd620: { cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: "8" },
  "uhd620-i3": { cpu: "intel core i3-8130u", gpu: "intel uhd graphics 620", ram: "8" },
  irisxe: { cpu: "intel core i5-1240p", gpu: "intel iris xe 80 eu", ram: "16" },
  "irisxe-1235u": { cpu: "intel core i5-1235u", gpu: "intel iris xe 80 eu", ram: "16" },
  vega8: { cpu: "amd ryzen 5 3500u", gpu: "amd radeon vega 8", ram: "8" },
  hd620: { cpu: "intel core i5-7200u", gpu: "intel hd graphics 620", ram: "8" },
  hd4000: { cpu: "intel core i5-3317u", gpu: "intel hd graphics 4000", ram: "4" },
  "4gb": { cpu: "intel core i5-3317u", gpu: "intel hd graphics 4000", ram: "4" },
  "8gb": { cpu: "intel core i5-8250u", gpu: "intel uhd graphics 620", ram: "8" },
};

const ALLOWED_GUIDES = new Set([
  "games-for/intel-uhd-620",
  "games-for/intel-iris-xe",
  "games-for/intel-hd-4000",
  "games-for/intel-hd-graphics",
  "games-for/amd-radeon-vega-8",
  "games-for/4gb-ram-laptop",
  "games-for/8gb-ram-laptop",
  "games-for/low-end-pc",
  "games-for/free-multiplayer-low-end-pc",
  "guides/how-to-check-pc-specs",
  "guides/is-can-you-run-it-safe",
  "alternatives/can-you-run-it",
]);

function sanitizeSlug(raw, fallback = "unknown") {
  const cleaned = String(raw || "")
    .replace(/\.gif$/i, "")
    .replace(/[^a-zA-Z0-9_-]/g, "")
    .slice(0, 48)
    .toLowerCase();
  return cleaned || fallback;
}

function classifyClient(userAgent) {
  const ua = String(userAgent || "");
  if (/GoogleImageProxy/i.test(ua)) return "gmail_proxy";
  if (/YahooMailProxy/i.test(ua)) return "yahoo_proxy";
  if (/AppleWebKit.*CFNetwork|Mozilla\/5\.0 \(Macintosh.*\) AppleWebKit/i.test(ua) && !/Chrome|Firefox|Safari/i.test(ua)) {
    return "apple_mpp";
  }
  if (/bot|crawler|spider|preview|facebookexternalhit|slackbot|discordbot/i.test(ua)) {
    return "bot_preview";
  }
  return "direct";
}

function parseTrackParams(url) {
  const pathname = url.pathname;
  const sp = url.searchParams;

  let kind = sp.get("kind");
  let campaign = sp.get("campaign");
  let creator = sp.get("creator");

  const openMatch = pathname.match(/^\/t\/([^/]+)(?:\/([^/]+))?$/i);
  const clickMatch = pathname.match(/^\/r\/([^/]+)(?:\/([^/]+))?$/i);

  if (openMatch) {
    kind = "open";
    if (openMatch[2]) {
      campaign = openMatch[1];
      creator = openMatch[2];
    } else {
      campaign = "direct";
      creator = openMatch[1];
    }
  } else if (clickMatch) {
    kind = "click";
    if (clickMatch[2]) {
      campaign = clickMatch[1];
      creator = clickMatch[2];
    } else {
      campaign = "direct";
      creator = clickMatch[1];
    }
  }

  return {
    kind: kind === "open" ? "open" : "click",
    campaign: sanitizeSlug(campaign, "direct"),
    creator: sanitizeSlug(creator, "unknown"),
    preset: sanitizeSlug(sp.get("p"), ""),
    guide: sp.get("g") || "",
    source: sanitizeSlug(sp.get("src"), "yt_outreach"),
  };
}

export function buildRedirectTarget({ campaign, creator, preset, guide, source }) {
  const path = ALLOWED_GUIDES.has(guide) ? `/${guide}/` : "/";
  const dest = new URL(path, SITE_ORIGIN);
  const hw = HARDWARE_PRESETS[preset];
  if (hw && path === "/") {
    dest.searchParams.set("cpu", hw.cpu);
    dest.searchParams.set("gpu", hw.gpu);
    dest.searchParams.set("ram", hw.ram);
  }
  dest.searchParams.set("utm_source", source || "yt_outreach");
  dest.searchParams.set("utm_medium", "email");
  dest.searchParams.set("utm_campaign", campaign);
  dest.searchParams.set("utm_content", creator);
  return dest.toString();
}

function deterministicClientId(campaign, creator) {
  // Stable numeric pair format expected by GA4 Measurement Protocol (e.g. "1234567890.9876543210")
  let h1 = 2166136261;
  let h2 = 33554467;
  const seed = `${campaign}:${creator}`;
  for (let i = 0; i < seed.length; i++) {
    const ch = seed.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 16777619) >>> 0;
    h2 = Math.imul(h2 ^ (ch + i), 2246822519) >>> 0;
  }
  return `${h1}.${h2}`;
}

export async function sendGa4Event({ eventName, campaign, creator, source, clientHint, preset, apiSecret, fetchImpl = fetch }) {
  if (!apiSecret) return { sent: false, reason: "no_secret" };
  const endpoint = `https://www.google-analytics.com/mp/collect?measurement_id=${encodeURIComponent(
    GA4_MEASUREMENT_ID
  )}&api_secret=${encodeURIComponent(apiSecret)}`;

  const payload = {
    client_id: deterministicClientId(campaign, creator),
    events: [
      {
        name: eventName,
        params: {
          campaign,
          creator,
          source,
          client_hint: clientHint,
          ...(preset ? { preset } : {}),
          session_id: String(Math.floor(Date.now() / 1000)),
          engagement_time_msec: 100,
        },
      },
    ],
  };

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 2500);
    const res = await fetchImpl(endpoint, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });
    clearTimeout(timer);
    return { sent: res.ok, status: res.status };
  } catch (err) {
    return { sent: false, reason: err?.name || "fetch_error" };
  }
}

export function createTrackHandler({ apiSecret = process.env.GA4_MP_API_SECRET, fetchImpl = fetch } = {}) {
  return {
    async fetch(request) {
      const url = new URL(request.url);
      const parsed = parseTrackParams(url);
      const clientHint = classifyClient(request.headers.get("user-agent"));

      const baseHeaders = {
        "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
        "X-Robots-Tag": "noindex, nofollow",
      };

      if (parsed.kind === "open") {
        // Ignore obvious automated social/link preview bots
        if (clientHint !== "bot_preview") {
          console.log(
            JSON.stringify({
              event: "outreach_open",
              campaign: parsed.campaign,
              creator: parsed.creator,
              source: parsed.source,
              client_hint: clientHint,
              ts: new Date().toISOString(),
            })
          );
          await sendGa4Event({
            eventName: "email_opened",
            campaign: parsed.campaign,
            creator: parsed.creator,
            source: parsed.source,
            clientHint,
            apiSecret,
            fetchImpl,
          });
        }
        return new Response(PIXEL_GIF, {
          status: 200,
          headers: {
            ...baseHeaders,
            "Content-Type": "image/gif",
            "Content-Length": String(PIXEL_GIF.length),
          },
        });
      }

      const location = buildRedirectTarget(parsed);
      console.log(
        JSON.stringify({
          event: "outreach_click",
          campaign: parsed.campaign,
          creator: parsed.creator,
          source: parsed.source,
          preset: parsed.preset || null,
          client_hint: clientHint,
          ts: new Date().toISOString(),
        })
      );
      if (clientHint !== "bot_preview") {
        await sendGa4Event({
          eventName: "outreach_link_clicked",
          campaign: parsed.campaign,
          creator: parsed.creator,
          source: parsed.source,
          clientHint,
          preset: parsed.preset,
          apiSecret,
          fetchImpl,
        });
      }
      return new Response(null, {
        status: 302,
        headers: {
          ...baseHeaders,
          Location: location,
        },
      });
    },
  };
}
