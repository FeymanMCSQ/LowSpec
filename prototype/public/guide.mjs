import { initAnalytics, trackEvent } from "./analytics.mjs";

initAnalytics();

const slug = document.body.dataset.guideSlug || location.pathname;
for (const link of document.querySelectorAll("[data-cta]")) {
  link.addEventListener("click", () => {
    trackEvent("landing_cta_clicked", {
      slug,
      cta: link.dataset.cta || "primary",
      preset_gpu: link.dataset.presetGpu || "",
    });
  });
}
