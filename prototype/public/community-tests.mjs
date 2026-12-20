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

export function matchCommunityTestForGpu(appid, activeGpu) {
  const list = getCommunityTestsSync(appid);
  if (!list.length || !activeGpu) return null;
  const gpuKey = String(activeGpu).toLowerCase().trim();
  return list.find((item) => item.gpu === gpuKey) || null;
}
