export const number = new Intl.NumberFormat("en-US");
const dollars = new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" });

const MISSING_SPEC_EVIDENCE = new Set([
  "no_requirements",
  "missing_or_unsupported_requirement",
  "missing_or_conditional_ram_requirement",
  "native_platform_not_listed",
]);

const UNPARSED_SPEC_EVIDENCE = new Set([
  "unresolved_alternative",
  "unparsed_cpu_clause",
  "unparsed_graphics_clause",
  "unbounded_cpu_family",
  "unassessed_clock_threshold",
]);

const COMPONENT_DEFS = [
  ["cpu", "CPU", "CPU", "processor"],
  ["gpu", "Graphics", "GPU", "graphics"],
  ["ram", "Memory", "RAM", "memory"],
];

function leafChecks(check) {
  if (!check) return [];
  if (Array.isArray(check.checks) && check.checks.length) return check.checks.flatMap(leafChecks);
  return [check];
}

function joinList(items) {
  if (items.length <= 1) return items[0] || "";
  if (items.length === 2) return `${items[0]} & ${items[1]}`;
  return `${items.slice(0, -1).join(", ")} & ${items[items.length - 1]}`;
}

function joinProse(items) {
  if (items.length <= 1) return items[0] || "";
  if (items.length === 2) return `${items[0]} and ${items[1]}`;
  return `${items.slice(0, -1).join(", ")}, and ${items[items.length - 1]}`;
}

export function componentStatuses(game) {
  const components = game?.tier?.components;
  if (!components) {
    if (game?.type !== "unknown") return [];
    return COMPONENT_DEFS.map(([key, label, shortLabel, prose]) => ({
      key, label, shortLabel, prose, status: "steam_gap", cause: "missing", missingSpec: true,
      statusLabel: "Not published on Steam",
    }));
  }
  return COMPONENT_DEFS.map(([key, label, shortLabel, prose]) => {
    const check = components[key];
    if (!check) {
      return {
        key, label, shortLabel, prose, status: "steam_gap", cause: "missing", missingSpec: true,
        statusLabel: "Not listed on Steam",
      };
    }
    if (check.state === "below" || check.state === "estimated_below") {
      return {
        key, label, shortLabel, prose, status: "below", cause: "below",
        statusLabel: check.state === "below" ? "Below minimum" : "Below estimate",
      };
    }
    if (check.state === "borderline") {
      return {
        key, label, shortLabel, prose, status: "borderline", cause: "borderline",
        statusLabel: "Near minimum",
      };
    }
    if (check.state === "meets" && !check.incomplete && !check.capabilityOnly) {
      return {
        key, label, shortLabel, prose, status: "meets", cause: "meets",
        statusLabel: "Meets minimum",
      };
    }
    const leaves = leafChecks(check);
    const unresolvedLeaves = leaves.filter((leaf) => leaf.state === "unknown");
    const inspect = unresolvedLeaves.length ? unresolvedLeaves : leaves;
    const isMissingSpec = inspect.length > 0 && inspect.every((leaf) => MISSING_SPEC_EVIDENCE.has(leaf.evidence));
    const isUnparsedSpec = !isMissingSpec && inspect.length > 0 && inspect.every((leaf) => UNPARSED_SPEC_EVIDENCE.has(leaf.evidence) || MISSING_SPEC_EVIDENCE.has(leaf.evidence));
    const isUnrecognised = inspect.some((leaf) => leaf.evidence === "missing_or_unrecognized_hardware");
    const isBenchmarkGap = inspect.some((leaf) => leaf.evidence === "no_shared_gaming_benchmark" || leaf.evidence === "rendering_benchmark_only");

    if (check.state === "meets" && (check.incomplete || check.capabilityOnly)) {
      return {
        key, label, shortLabel, prose, status: "partial",
        cause: isMissingSpec ? "missing" : isUnparsedSpec ? "unparsed" : "data",
        missingSpec: isMissingSpec,
        statusLabel: isUnparsedSpec ? "Partial · spec not recognised" : "Partial · needs verification",
      };
    }
    if (isMissingSpec) {
      return {
        key, label, shortLabel, prose, status: "steam_gap", cause: "missing", missingSpec: true,
        statusLabel: "Not listed on Steam",
      };
    }
    if (isUnparsedSpec) {
      return {
        key, label, shortLabel, prose, status: "steam_gap", cause: "unparsed", missingSpec: false,
        statusLabel: "Spec not recognised",
      };
    }
    return {
      key, label, shortLabel, prose, status: "data_gap", cause: "data",
      unrecognised: isUnrecognised,
      benchmarkGap: isBenchmarkGap,
      statusLabel: isUnrecognised ? "Part unrecognised"
        : isBenchmarkGap ? "No gaming benchmark"
          : "Needs verification",
    };
  });
}

export function unknownCardParts(game) {
  if (game?.type !== "unknown") return null;
  if (!game.tier?.components) {
    return { passed: [], gapText: "No PC specs published on Steam", text: "No PC specs published on Steam" };
  }
  const parts = componentStatuses(game);
  const passed = parts.filter((part) => part.status === "meets");
  const unresolved = parts.filter((part) => part.status !== "meets" && part.status !== "borderline");
  if (!unresolved.length) {
    const gapText = "Partial check — see Technical evidence";
    return { passed: passed.map((p) => p.shortLabel), gapText, text: gapText };
  }
  const allMissing = unresolved.every((part) => part.cause === "missing");
  const allUnparsed = unresolved.every((part) => part.cause === "unparsed");
  const allSpecGaps = unresolved.every((part) => part.cause === "missing" || part.cause === "unparsed");
  const allData = unresolved.every((part) => part.cause === "data");
  const allUnrecognised = allData && unresolved.every((part) => part.unrecognised);
  const allBenchmark = allData && unresolved.every((part) => part.benchmarkGap);

  if (!passed.length && unresolved.length === 3) {
    const text = allMissing ? "No usable Steam specs listed"
      : allUnparsed ? "Listed specs not recognised"
        : allSpecGaps ? "Specs incomplete or not recognised"
          : allUnrecognised ? "Entered hardware not recognised"
            : "Specs couldn't be verified";
    return { passed: [], gapText: text, text };
  }

  const reason = allMissing ? "not listed on Steam"
    : allUnparsed ? "spec not recognised"
      : allSpecGaps ? "not listed or not recognised"
        : allUnrecognised ? "unrecognised"
          : allBenchmark ? "no benchmark yet"
            : allData ? "needs verification"
              : "not fully verified";
  const gapText = `? ${joinList(unresolved.map((p) => p.shortLabel))} ${reason}`;
  const passedLabels = passed.map((p) => p.shortLabel);
  const text = passedLabels.length
    ? `${passedLabels.map((label) => `✓ ${label}`).join(" · ")} · ${gapText}`
    : gapText;
  return { passed: passedLabels, gapText, text };
}

export function unknownCardSummary(game) {
  return unknownCardParts(game)?.text ?? "";
}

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
    minimum: "Strong match", likely: "Likely playable", borderline: "Playable with tweaks",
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
  if (!components) return "Steam does not publish usable PC requirements for this game in this snapshot.";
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
    const parts = componentStatuses(game);
    const passed = parts.filter((part) => part.status === "meets");
    const belowParts = parts.filter((part) => part.status === "below");
    if (belowParts.length) {
      const belowNames = joinProse(belowParts.map((part) => part.prose));
      const belowVerb = belowParts.length === 1 ? "falls" : "fall";
      if (passed.length) {
        const passedNames = joinProse(passed.map((part) => part.prose));
        const passVerb = passed.length === 1 ? "meets" : "meet";
        return `Your ${passedNames} ${passVerb} the minimum, but ${belowNames} ${belowVerb} below the estimated requirement. Expect heavy compromises or 720p Low with upscaling.`;
      }
      return `Your ${belowNames} ${belowVerb} below the estimated minimum. Actual playability at lower settings is unknown.`;
    }
    return "The hardware estimate falls below the listed minimum. Actual playability at lower settings is unknown.";
  }
  if (game.type === "unknown") {
    const parts = componentStatuses(game);
    const passed = parts.filter((part) => part.status === "meets");
    const unresolved = parts.filter((part) => part.status !== "meets" && part.status !== "borderline");
    if (unresolved.length) {
      const missingParts = unresolved.filter((part) => part.cause === "missing");
      const unparsedParts = unresolved.filter((part) => part.cause === "unparsed");
      const dataParts = unresolved.filter((part) => part.cause === "data");
      const unresolvedNames = joinProse(unresolved.map((part) => part.prose));
      if (passed.length) {
        const passedNames = joinProse(passed.map((part) => part.prose));
        const verb = passed.length === 1 ? "meets" : "meet";
        if (missingParts.length === unresolved.length) {
          return `Your ${passedNames} ${verb} the listed minimum, but Steam does not list ${unresolvedNames} requirements for this game.`;
        }
        if (unparsedParts.length === unresolved.length) {
          return `Your ${passedNames} ${verb} the listed minimum, but LowSpec couldn't automatically read the ${unresolvedNames} requirement.`;
        }
        if (dataParts.length === unresolved.length) {
          return `Your ${passedNames} ${verb} the listed minimum, but ${unresolvedNames} could not be verified for this setup.`;
        }
        return `Your ${passedNames} ${verb} the listed minimum, but ${unresolvedNames} requirements could not be verified automatically.`;
      }
      if (missingParts.length === unresolved.length) {
        return `Steam does not list usable ${unresolvedNames} requirements for this game.`;
      }
      if (unparsedParts.length === unresolved.length) {
        return `LowSpec couldn't automatically read the listed ${unresolvedNames} wording for this game.`;
      }
      if (unparsedParts.length && missingParts.length && !dataParts.length) {
        return `LowSpec couldn't automatically read the listed ${joinProse(unparsedParts.map((p) => p.prose))} wording, and Steam does not list ${joinProse(missingParts.map((p) => p.prose))} requirements for this game.`;
      }
      return `LowSpec couldn't automatically verify ${unresolvedNames} requirements for this setup.`;
    }
    return "Some requirements are only partially specified. The available checks are shown in Technical evidence.";
  }
  if (game.tier?.sharedGraphicsRisk) {
    return "Graphics compute looks sufficient, but shared memory may limit performance. Start at 720p Low and use dual-channel RAM if possible.";
  }
  const ml = game.tier?.mlEstimate;
  if (ml?.applied && Number.isFinite(ml.probability)) {
    const pct = Math.round(ml.probability * 100);
    if (game.type === "likely") {
      if (ml.demandSource === "gbdt_fallback" || ml.demandSource === "metadata_fallback") {
        return `ML playability estimate: ${pct}% match for your setup (Steam does not name a specific graphics card for this game).`;
      }
      return `ML playability estimate: ${pct}% match based on your hardware headroom and real low-spec playability patterns. Performance still varies by settings.`;
    }
    if (game.type === "borderline") {
      if (ml.demandSource === "gbdt_fallback" || ml.demandSource === "metadata_fallback") {
        return `ML playability estimate: ${pct}% match based on game type and system specs (publisher GPU spec incomplete). Start at 720p Low.`;
      }
      return `ML playability estimate: ${pct}% match. Graphics sits below Steam's 1080p minimum, so start at 720p Low (with upscaling if available).`;
    }
  }
  if (game.type === "borderline") {
    const parts = componentStatuses(game);
    const passed = parts.filter((part) => part.status === "meets");
    const tight = parts.filter((part) => part.status === "borderline");
    const partial = parts.filter((part) => part.status !== "meets" && part.status !== "borderline");
    if (passed.length && tight.length) {
      const passedNames = joinProse(passed.map((part) => part.prose));
      const passVerb = passed.length === 1 ? "meets" : "meet";
      const tightNames = joinProse(tight.map((part) => part.prose));
      const tightVerb = tight.length === 1 ? "sits" : "sit";
      return `Your ${passedNames} ${passVerb} the minimum, while ${tightNames} ${tightVerb} right near the minimum threshold. Start at 720p Low.`;
    }
    if (passed.length && partial.length) {
      const passedNames = joinProse(passed.map((part) => part.prose));
      const passVerb = passed.length === 1 ? "meets" : "meet";
      const partialNames = joinProse(partial.map((part) => part.prose));
      return `Your ${passedNames} ${passVerb} the minimum, while the listed ${partialNames} spec is only partially detailed. Start at 720p Low.`;
    }
    return "Your hardware sits near the listed minimum threshold. Start at 720p Low and check real video tests or community reports below.";
  }
  if (game.type === "likely") {
    return "Published requirements and hardware estimates point to a good match. Performance still varies with settings and drivers.";
  }
  return "Your selected hardware passes the available requirement checks.";
}
