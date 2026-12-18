export const number = new Intl.NumberFormat("en-US");
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

export const evidenceLabels = {
  tested: "Tested on matching hardware",
  minimum: "Meets publisher minimum",
  likely: "Likely compatible",
  borderline: "Near minimum",
  below: "Below stated minimum",
  estimated: "Below estimated requirements",
  unknown: "Compatibility unknown",
};

export function verdictLabel(game) {
  if (!game?.type) return "";
  if (game.type === "unknown" && game.tier?.confidence?.level === "unassessed") return "Compatibility unassessed";
  return (game.tier?.confidence && {
    minimum: "Strong match", likely: "Likely playable", borderline: "Worth trying",
    below: "Known incompatibility", estimated: "Below estimated requirements", unknown: "Compatibility uncertain",
  }[game.type]) || evidenceLabels[game.type] || "";
}

export function priceText(cents) {
  return cents == null ? "Price unavailable" : cents === 0 ? "Free to play" : dollars.format(cents / 100);
}

export function compatibilityReason(game) {
  if (game.type === "tested" && game.observation) {
    const { runs, average_fps } = game.observation;
    if (!runs) return `One saved run averaged ${number.format(average_fps)} FPS. Other results are unavailable. Check its settings before deciding.`;
    const passing = runs.filter((run) => run.average_fps >= 30).length;
    return `${passing} of ${runs.length} recorded runs averaged at least 30 FPS. Check the settings for each run.`;
  }
  const components = game.tier?.components;
  if (!components) return "The catalogue has no usable PC requirements for this game.";
  if (components.ram?.state === "below") {
    return `The listed minimum needs ${number.format(components.ram.required_mib / 1024)} GiB of system memory.`;
  }
  const graphics = components.gpu?.checks ?? [components.gpu];
  if (graphics.some((check) => check?.evidence === "requires_dedicated_video_memory")) {
    return "The listed minimum explicitly requires dedicated graphics memory.";
  }
  if (game.type === "below") {
    const cpuChecks = components.cpu?.checks ?? [components.cpu];
    const failedInstruction = cpuChecks.find((check) => check?.evidence === "unsupported_instruction_set");
    if (failedInstruction?.required) {
      return `Your processor does not support the required ${failedInstruction.required} instruction set.`;
    }
    const failedParts = [["cpu", "processor"], ["gpu", "graphics"], ["ram", "memory"]]
      .filter(([key]) => components[key]?.state === "below").map(([, name]) => name);
    if (failedParts.length) {
      return `A documented ${failedParts.join(" and ")} requirement falls below the listed minimum. Open Technical evidence for details.`;
    }
    return "A required hardware capability falls below the listed minimum. Open Technical evidence for the affected component.";
  }
  if (game.type === "estimated") {
    return "The hardware estimate falls below the listed minimum. Actual playability at lower settings is unknown.";
  }
  if (game.type === "unknown") {
    if (game.tier?.confidence?.level === "unassessed") {
      return "The catalogue does not have enough usable requirement or hardware evidence to estimate compatibility.";
    }
    const missing = [["cpu", "processor"], ["gpu", "graphics"], ["ram", "memory"]]
      .filter(([key]) => components[key]?.state === "unknown").map(([, name]) => name);
    return missing.length ? `The listed ${missing.join(" and ")} requirement could not be assessed for this setup.`
      : "Some requirements are only partially specified. The available checks are shown in Technical evidence.";
  }
  if (game.tier?.sharedGraphicsRisk) {
    return "Graphics compute looks sufficient, but shared memory may limit performance. Try low settings first.";
  }
  if (game.type === "borderline") {
    return "The available checks support trying this game. An estimate range or a partially specified requirement lowers confidence.";
  }
  if (game.type === "likely") {
    return "Published requirements and hardware estimates point to a good match. Performance still varies with settings and drivers.";
  }
  return "Your selected hardware passes the available requirement checks.";
}
