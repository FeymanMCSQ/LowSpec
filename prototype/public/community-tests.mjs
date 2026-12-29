let cache = { contributors: [], games: {} };
let pending = null;

export function loadCommunityTests() {
  if (pending) return pending;
  pending = fetch("/data/community-tests.json")
    .then(async (res) => {
      if (!res.ok) return cache;
      const data = await res.json();
      if (data && typeof data === "object" && data.games) {
        cache = data;
      }
      return cache;
    })
    .catch(() => cache);
  return pending;
}

export function getCommunityTestsSync(appid) {
  const list = cache.games?.[String(appid)];
  return Array.isArray(list) ? list : [];
}

function normGpuKey(raw) {
  return String(raw || "")
    .toLowerCase()
    .replace(/[·•\-_/]+/g, " ")
    .replace(/\b(nvidia|geforce|desktop)\b/g, "")
    .replace(/\brx\s+(vega\b)/g, "$1")
    .replace(/(\d+)\s+(eu|gb)\b/g, "$1$2")
    .replace(/\s+/g, " ")
    .trim();
}

export function gpuMatches(selectedGpu, runGpu) {
  const a = normGpuKey(selectedGpu);
  const b = normGpuKey(runGpu);
  if (!a || !b) return false;
  if (a === b) return true;
  if ((a === "gtx 1050" && b === "gtx 1050 2gb") || (a === "gtx 1050 2gb" && b === "gtx 1050")) {
    return true;
  }
  if ((a === "gt 1030" && b === "gt 1030 gddr5") || (a === "gt 1030 gddr5" && b === "gt 1030")) {
    return true;
  }
  if ((a === "intel iris xe" || a === "intel iris xe graphics") && b.startsWith("intel iris xe")) {
    return true;
  }
  return false;
}

export function matchCommunityTestsForGpu(appid, activeGpu) {
  const list = getCommunityTestsSync(appid);
  if (!list.length || !activeGpu) return [];
  return list.filter((item) => gpuMatches(activeGpu, item.gpu));
}

export function matchCommunityTestForGpu(appid, activeGpu) {
  return matchCommunityTestsForGpu(appid, activeGpu)[0] || null;
}
