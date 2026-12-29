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

export function gpuMatches(selectedGpu, runGpu) {
  const a = String(selectedGpu || "").toLowerCase().trim();
  const b = String(runGpu || "").toLowerCase().trim();
  if (!a || !b) return false;
  if (a === b) return true;
  if ((a === "nvidia gtx 1050" && b === "nvidia gtx 1050 2gb") || (a === "nvidia gtx 1050 2gb" && b === "nvidia gtx 1050")) {
    return true;
  }
  if ((a === "nvidia gt 1030" && b === "nvidia gt 1030 gddr5") || (a === "nvidia gt 1030 gddr5" && b === "nvidia gt 1030")) {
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
