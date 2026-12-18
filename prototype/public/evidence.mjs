import { create, number, option, post } from "./game-ui.mjs";

const sourceLabels = {
  demo: "Example requirements",
  "steam-full-market": "Steam Full Market snapshot",
  "pc-game-benchmarks": "PCGameBenchmarks requirements snapshot",
  "nik-davis": "Nik Davis Steam requirements snapshot",
};

const submittedFeedback = new Set();

export function componentMessage(check) {
  if (!check) return "No published value in this snapshot.";
  if (check.checks) return check.checks.map(componentMessage).join(" ");
  const comparisons = {
    cores: [check.required, "physical CPU cores"],
    threads: [check.required, "CPU threads"],
    base_mhz: [check.required, "MHz base clock"],
    clock_mhz: [check.required, "MHz clock"],
    clock_threshold: [check.required, "MHz clock"],
    video_memory: [number.format(check.required / 1024), "GiB video memory"],
    directx_feature_level: [
      check.required ? String(check.required).replace(/(\d)$/, "_$1") : "",
      "Direct3D feature level",
    ],
  };
  const threshold = comparisons[check.evidence.replace(/^(?:listed|insufficient)_/, "")];
  if (threshold && check.required != null) {
    const description = `${threshold[0]} ${threshold[1]}`;
    return check.state === "below" ? `Falls below the stated ${description} minimum.` : `Meets the stated ${description} minimum.`;
  }
  const descriptions = {
    listed_model: `Matches the listed ${check.model} model.`,
    listed_ram: `${number.format(check.required_mib * check.ratio / 1024)} GiB selected · ${number.format(check.required_mib / 1024)} GiB minimum.`,
    listed_hardware_thresholds: "The stated hardware check is satisfied.",
    listed_cpu_family: "Matches the listed processor family, without a model-level performance comparison.",
    listed_instruction_set: `Supports the required ${check.required} processor instruction set.`,
    unsupported_instruction_set: `Does not support the required ${check.required} processor instruction set.`,
    unassessed_instruction_set: "Required processor instruction set support could not be verified.",
    listed_gpu_directx_api: `Supports the listed DirectX ${check.required} graphics API.`,
    listed_directx_runtime: `Windows DirectX ${check.required} runtime is enabled.`,
    inferred_legacy_directx_runtime: `DirectX ${check.required} is a legacy runtime; Windows 10/11 compatibility may require extra setup.`,
    integrated_graphics_listed: "The publisher allows integrated graphics.",
    listed_opengl_support: `Supports the listed OpenGL ${check.required} requirement.`,
    insufficient_opengl: `Falls below the required OpenGL ${check.required} graphics API.`,
    unassessed_opengl: "OpenGL support could not be verified for this graphics card.",
    listed_vulkan_support: check.required === true ? "Supports the required Vulkan graphics API." : `Supports the listed Vulkan ${check.required} requirement.`,
    unsupported_vulkan: "Does not support the required Vulkan graphics API on Windows.",
    unassessed_vulkan: "Vulkan support could not be verified for this graphics card.",
    insufficient_shader_model: `Falls below the stated Shader Model ${check.required} minimum.`,
    unassessed_shader_model: "The required Shader Model could not be verified.",
    legacy_cpu_clock_estimate: "Estimated CPU throughput using older desktop processors as a reference. Laptop clocks may vary.",
    cpu_family_estimate: "Estimated against documented processors in the listed family.",
    shared_graphics_memory_estimate: "Graphics memory is estimated from shared system RAM. Driver limits and memory use can affect availability.",
    requires_dedicated_video_memory: "The publisher explicitly requires dedicated graphics memory.",
    inferred_shader_model: `The graphics feature level supports Shader Model ${check.required}.`,
    inferred_gpu_api: `The graphics feature level supports DirectX ${check.required} hardware features.`,
    legacy_graphics_capability: "The GPU has newer graphics features. Support for the legacy runtime still depends on Windows and the driver.",
    hardware_estimate: check.comparison
      ? (check.comparison.ratio
          ? `Estimated capability is ${number.format(check.comparison.ratio.lower)}–${number.format(check.comparison.ratio.upper)}× the listed part. ${check.comparison.sharedMemoryAssumption ? "Your memory configuration affects this range." : check.comparison.laptopPowerAssumption ?? ""}`
          : `${check.comparison.actual} compares favorably with ${check.comparison.required} within ${check.comparison.group}.`)
      : "Supported by a conservative hardware estimate.",
    missing_or_unrecognized_hardware: "Hardware identity is unresolved.",
    missing_or_unsupported_requirement: "This requirement is missing or cannot be evaluated.",
    missing_or_conditional_ram_requirement: "No unconditional memory requirement is available.",
    missing_profile_ram: "System memory was not provided.",
    unparsed_cpu_clause: "Additional processor wording could not be verified automatically.",
    unparsed_graphics_clause: "Additional graphics wording could not be verified automatically.",
    unresolved_alternative: "No documented alternative can be confirmed.",
    unassessed_video_memory: "The video memory requirement needs more evidence.",
    unassessed_directx_runtime: "The required DirectX runtime is unverified for this setup.",
    unassessed_directx_feature_level: "The required Direct3D feature level could not be verified.",
    unassessed_gpu_directx_api: "Graphics API support could not be verified.",
    unassessed_clock_threshold: "The stated processor clock could not be verified.",
    unbounded_cpu_family: "The processor family spans models with different capabilities.",
    no_shared_gaming_benchmark: "This part differs from the listed model and lacks a comparable gaming result.",
    rendering_benchmark_only: "Only a comparable Blender rendering result is available.",
  };
  return descriptions[check.evidence] || (check.state === "below"
    ? "Falls below a stated hardware threshold."
    : check.state === "meets" ? "Meets the stated hardware threshold." : "The available evidence is incomplete.");
}

export function details(game) {
  const panel = create("div", null, "card-evidence");
  panel.id = `details-${game.appid}`;
  if (game.observation) {
    for (const point of game.observation.runs ?? [game.observation]) {
      const description = [`${number.format(point.average_fps)} FPS average`, point.scenario, point.resolution,
        point.graphics_preset, point.upscaling, point.graphics_api, point.game_version && `build ${point.game_version}`];
      panel.append(create("p", description.filter(Boolean).join(" · "), "note"));
      const source = create("a", "Measured run →");
      source.href = point.proof_url;
      source.target = "_blank";
      source.rel = "noopener noreferrer";
      panel.append(source);
    }
    const credit = create("p", null, "note");
    const publisher = create("a", "Open GPU Benchmarks");
    publisher.href = "https://opengpubenchmarks.com/";
    const license = create("a", "CC BY 4.0");
    license.href = "https://creativecommons.org/licenses/by/4.0/";
    credit.append(publisher, " · ", license);
    panel.append(credit);
  }
  const estimateSummary = {
    strong_estimated: "Strong estimated hardware match.",
    borderline: "At least one hardware estimate spans both sides of the listed minimum.",
    worth_trying: "Some checks support trying this game, with uncertainty about performance or an unresolved requirement.",
    below_estimated: "Estimated performance falls below the listed hardware.",
  }[game.classification];
  if (estimateSummary) panel.append(create("p", estimateSummary, "note"));
  const components = create("dl");
  for (const [key, label] of [["cpu", "CPU"], ["gpu", "Graphics"], ["ram", "Memory"]]) {
    const check = game.tier.components?.[key];
    const row = create("div");
    const response = create("dd", componentMessage(check));
    if (check?.comparison) {
      (check.comparison.sources ?? []).forEach((url, index) => {
        const link = create("a", ` Specification source ${index + 1} →`);
        link.href = url;
        link.target = "_blank";
        link.rel = "noopener noreferrer";
        response.append(link);
      });
    }
    row.append(create("dt", label), response);
    components.append(row);
  }
  panel.append(components);
  if (game.requirementsSource) {
    panel.append(create("p", sourceLabels[game.requirementsSource] || "Publisher requirements snapshot"));
  }
  if (game.publisherMinimum) {
    const publisher = create("details");
    publisher.append(create("summary", "Publisher minimum requirements"),
      create("p", game.publisherMinimum, "publisher-text"));
    panel.append(publisher);
  }
  if (!game.readOnly) panel.append(feedbackForm(game));
  return panel;
}

function feedbackForm(game) {
  const form = create("form", null, "feedback");
  const label = create("label", "Tried this game?");
  const select = create("select");
  select.id = `feedback-${game.appid}`;
  label.htmlFor = select.id;
  option(select, "", "Choose an outcome");
  option(select, "played", "Played well");
  option(select, "performance_issues", "Played with performance issues");
  option(select, "would_not_launch", "Would not launch");
  select.required = true;
  const button = create("button", "Send feedback", "secondary");
  button.type = "submit";
  const status = create("p", submittedFeedback.has(game.appid) ? "Feedback sent. Thanks!" : "");
  status.setAttribute("role", "status");
  select.disabled = button.disabled = submittedFeedback.has(game.appid);
  form.append(label, select, button, status);
  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    button.disabled = select.disabled = true;
    status.textContent = "Sending…";
    try {
      const response = await post("/api/feedback", { appid: game.appid, outcome: select.value });
      if (!response.ok) throw new Error((await response.json()).error);
      submittedFeedback.add(game.appid);
      status.textContent = "Feedback sent. Thanks!";
    } catch (error) {
      status.textContent = error.message || "Feedback could not be saved. Try again.";
      button.disabled = select.disabled = false;
    }
  });
  return form;
}

