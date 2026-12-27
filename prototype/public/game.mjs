import { componentMessage, details } from "./evidence.mjs";
import { artwork, compatibilityReason, componentStatuses, create, hardwareCoverageNote, number, option, priceText, readProfile, reviewLine, saveProfile, tagList, verdictLabel } from "./game-ui.mjs";
import { makeCombobox, modelKey, findReportedModel, hostGraphics, reportedAdapters } from "./hardware-ui.mjs";
import { initAnalytics, trackEvent } from "./analytics.mjs";
import { getCommunityTestsSync, gpuMatches, loadCommunityTests } from "./community-tests.mjs";
import { parseDxDiag } from "./dxdiag.mjs";
import { copyText, formatDiscordGame, wireHardwareExports } from "./exports.mjs";

const status = document.getElementById("game-status");
const container = document.getElementById("game");
const viewer = document.getElementById("image-viewer");
const viewerContent = document.getElementById("image-viewer-content");
const picker = document.getElementById("hardware-picker");
const pickerStatus = document.getElementById("picker-status");
const pickerError = document.getElementById("picker-error");
const cpuInput = document.getElementById("game-cpu");
const gpuInput = document.getElementById("game-gpu");
const memory = document.getElementById("game-ram");
const directx = document.getElementById("game-directx");
let hardwareOptions;
let optionsRequest;
let selectors;
let pending;
let galleryObserver;

function compatibility(game, sample) {
  const section = create("section", null, "game-compatibility");
  section.append(create("h2", sample ? "Example PC" : "Your PC"));
  if (!game.profile) {
    const link = create("button", "Check my PC", "secondary");
    link.type = "button";
    link.addEventListener("click", openPicker);
    section.append(create("p", "Add your PC specs to check this game."), link);
    return section;
  }
  section.append(create("p", verdictLabel(game), `evidence-badge ${game.type}`),
    create("p", `${game.profile.cpu} · ${game.profile.gpu} · ${game.profile.ram} GiB RAM`, "game-specs"));
  section.append(create("p", compatibilityReason(game), "form-note"));
  const parts = componentStatuses(game);
  if (parts.length) {
    const list = create("ul", null, "component-summary");
    list.setAttribute("aria-label", "Component compatibility checks");
    const icons = { meets: "✓", partial: "~", borderline: "~", below: "✕", steam_gap: "?", data_gap: "?" };
    for (const part of parts) {
      const item = create("li");
      item.append(
        create("span", part.label, "component-name"),
        create("span", `${icons[part.status] || "?"} ${part.statusLabel}`, `component-pill ${part.status}`),
      );
      list.append(item);
    }
    section.append(list);
  }
  const coverage = hardwareCoverageNote(game.profile);
  if (coverage) section.append(create("p", coverage, "form-note"));
  const actions = create("div", null, "compatibility-actions");
  const edit = create("button", "Change specs", "text-button");
  edit.type = "button";
  edit.addEventListener("click", openPicker);
  const copy = create("button", "Copy for Discord", "text-button");
  copy.id = "copy-game-discord";
  copy.type = "button";
  const copyStatus = create("span", "", "copy-status");
  copyStatus.setAttribute("role", "status");
  copy.addEventListener("click", async () => {
    const notes = [["cpu", "CPU"], ["gpu", "Graphics"], ["ram", "Memory"]]
      .map(([key, label]) => `${label}: ${componentMessage(game.tier?.components?.[key])}`);
    const copied = await copyText(formatDiscordGame(game, notes));
    copyStatus.textContent = copied ? "Copied for Discord." : "Could not copy automatically.";
  });
  actions.append(edit, copy, copyStatus);
  section.append(actions);
  const evidence = create("details", null, "technical-evidence");
  evidence.append(create("summary", "Technical evidence"), details(game));
  section.append(evidence);
  return section;
}

function gallery(game) {
  const section = create("section", null, "game-section");
  const heading = create("div", null, "section-heading");
  heading.append(create("h2", "Gameplay screenshots"));
  section.append(heading);
  if (!game.screenshots?.length) {
    section.append(create("p", "Screenshots unavailable.", "metadata-unavailable"));
    return section;
  }
  const strip = create("div", null, "gallery");
  strip.setAttribute("role", "region");
  strip.setAttribute("aria-label", "Gameplay screenshots");
  for (const [index, url] of game.screenshots.entries()) {
    const label = `${game.name} gameplay screenshot ${index + 1}`;
    const thumbnail = create("button", null, "screenshot-button");
    thumbnail.type = "button";
    thumbnail.setAttribute("aria-label", `Enlarge ${label}`);
    thumbnail.append(artwork(url, label, { screenshot: true }));
    thumbnail.addEventListener("click", () => {
      viewerContent.replaceChildren(artwork(url, label, { screenshot: true, eager: true }));
      viewer.showModal();
    });
    strip.append(thumbnail);
  }
  const controls = create("div", null, "gallery-controls");
  const buttons = [];
  for (const [direction, label] of [[-1, "Previous screenshots"], [1, "Next screenshots"]]) {
    const button = create("button", null, direction < 0 ? "secondary gallery-prev" : "secondary gallery-next");
    button.type = "button";
    button.setAttribute("aria-label", label);
    button.addEventListener("click", () => {
      const reduceMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
      strip.scrollBy({ left: direction * strip.clientWidth, behavior: reduceMotion ? "instant" : "smooth" });
    });
    buttons.push(button);
    controls.append(button);
  }
  if (game.screenshots.length > 1) {
    const update = () => {
      const end = strip.scrollWidth - strip.clientWidth;
      controls.hidden = end <= 1;
      buttons[0].disabled = strip.scrollLeft <= 1;
      buttons[1].disabled = strip.scrollLeft >= end - 1;
    };
    strip.addEventListener("scroll", update, { passive: true });
    galleryObserver = new ResizeObserver(update);
    galleryObserver.observe(strip);
    heading.append(controls);
  }
  section.append(strip);
  return section;
}

function present(game, sample) {
  galleryObserver?.disconnect();
  document.title = `${game.name} | LowSpec`;
  const hero = create("div", null, game.gameMetadata ? "detail-hero" : "detail-hero compact-detail");
  const sidebar = create("section", null, "game-overview");
  sidebar.append(create("h1", game.name), tagList(game));
  if (game.gameMetadata) {
    hero.append(artwork(game.headerImage, game.name, { eager: true }));
    const rating = create("div", null, "detail-rating");
    rating.append(reviewLine(game.reviews, true));
    if (game.reviews?.total) rating.append(create("span",
      `${number.format(game.reviews.total)} Steam reviews`, "review-caption"));
    sidebar.append(rating);
    const facts = create("dl", null, "game-facts");
    for (const [label, value] of [["Developer", game.developers], ["Publisher", game.publishers], ["Release date", game.releaseDate]]) {
      const row = create("div");
      row.append(create("dt", label), create("dd", value || "Unavailable"));
      facts.append(row);
    }
    sidebar.append(facts);
  }
  sidebar.append(compatibility(game, sample));
  const communityRuns = getCommunityTestsSync(game.appid);
  if (communityRuns.length) {
    const box = create("section", null, "community-tests");
    box.append(create("h3", "Real-world video tests"));
    const selectedGpu = String(game.profile?.gpu || "").toLowerCase();
    const orderedRuns = [...communityRuns].sort((a, b) => {
      const aMatch = gpuMatches(selectedGpu, a.gpu) ? 1 : 0;
      const bMatch = gpuMatches(selectedGpu, b.gpu) ? 1 : 0;
      return bMatch - aMatch;
    });
    const renderRunItem = (run) => {
      const item = create("div", null, "community-test-item");
      const isPlayable = run.outcome === "playable";
      const badgeRow = create("div", null, "community-test-badges");
      badgeRow.append(
        create(
          "span",
          isPlayable ? `Video proof: Ran on ${run.gpuLabel}` : `Video proof: Failed on ${run.gpuLabel}`,
          `community-outcome ${isPlayable ? "playable" : "failed"}`
        )
      );
      if (gpuMatches(selectedGpu, run.gpu)) {
        badgeRow.append(create("span", "Matches your GPU", "community-match"));
      }
      item.append(badgeRow);
      item.append(create("p", `${run.cpuLabel} · ${run.gpuLabel} · ${run.ramNote}`, "community-rig"));
      const links = create("div", null, "community-links");
      const watch = create("a", "Watch gameplay video ↗", "community-watch");
      watch.href = run.videoUrl;
      watch.target = "_blank";
      watch.rel = "noopener noreferrer";
      watch.addEventListener("click", () => {
        trackEvent("community_video_clicked", {
          appid: game.appid,
          gpu: run.gpu,
          outcome: run.outcome,
          creator: run.creatorId,
        });
      });
      const credit = create("a", run.creator, "community-credit");
      credit.href = run.channelUrl;
      credit.target = "_blank";
      credit.rel = "noopener noreferrer";
      links.append(watch, create("span", "by ", "community-by"), credit);
      item.append(links);
      return item;
    };
    const VISIBLE_LIMIT = 3;
    for (const run of orderedRuns.slice(0, VISIBLE_LIMIT)) {
      box.append(renderRunItem(run));
    }
    if (orderedRuns.length > VISIBLE_LIMIT) {
      const rest = orderedRuns.slice(VISIBLE_LIMIT);
      const more = create("details", null, "community-more");
      more.append(
        create(
          "summary",
          `Show ${rest.length} more hardware video ${rest.length === 1 ? "test" : "tests"}`
        )
      );
      for (const run of rest) more.append(renderRunItem(run));
      box.append(more);
    }
    box.append(
      create(
        "p",
        "Independent creator footage — watch the video to judge FPS, resolution, and tweaks yourself. Steam's published specs are checked separately above.",
        "community-note"
      )
    );
    sidebar.append(box);
  }
  const purchase = create("div", null, "game-purchase");
  purchase.append(create("strong", priceText(game.priceCents)));
  if (game.storeUrl) {
    const steam = create("a", "View on Steam", "primary");
    steam.href = game.storeUrl;
    steam.target = "_blank";
    steam.rel = "noopener noreferrer";
    steam.addEventListener("click", () => {
      trackEvent("steam_clicked", { appid: game.appid, verdict: game.type || "unassessed" });
    });
    purchase.append(steam);
  }
  sidebar.append(purchase);
  hero.append(sidebar);
  container.replaceChildren(hero);
  if (game.gameMetadata) {
    const description = create("section", null, "game-section about-game");
    description.append(create("h2", "About the game"),
      create("p", game.description || "Description unavailable.", game.description ? "game-description" : "metadata-unavailable"));
    hero.append(gallery(game), description);
  }
  container.hidden = false;
  status.hidden = true;
  document.getElementById("retry-game").hidden = true;
}

async function loadGame() {
  pending?.abort();
  const request = pending = new AbortController();
  const id = location.pathname.match(/^\/game\/([1-9]\d*)$/)?.[1];
  if (!id) throw new Error("Game not found in this catalogue.");
  const query = new URLSearchParams({ appid: id });
  const saved = readProfile();
  if (saved) {
    const { cpu, gpu, ram, modernDirectX } = saved.hardware;
    for (const [key, value] of Object.entries({ cpu, gpu, ram, modernDirectX: modernDirectX ? "1" : "0" })) {
      query.set(key, value);
    }
  }
  const [response] = await Promise.all([
    fetch(`/api/game?${query}`, { signal: request.signal }),
    loadCommunityTests(),
  ]);
  let finalResponse = response;
  if (saved && finalResponse.status === 400) finalResponse = await fetch(`/api/game?appid=${id}`, { signal: request.signal });
  const game = await finalResponse.json();
  if (!finalResponse.ok) throw new Error(game.error);
  if (pending !== request) return;
  present(game, saved?.isSample);
  initAnalytics();
  trackEvent("game_opened", { appid: game.appid, verdict: game.type || "unassessed" });
}

function showFailure(error) {
  if (error.name === "AbortError") return;
  status.textContent = error.message || "Game details are temporarily unavailable.";
  status.hidden = false;
  document.getElementById("retry-game").hidden = false;
}

async function openPicker() {
  picker.showModal();
  pickerError.hidden = true;
  document.getElementById("picker-gpus").hidden = true;
  try {
    if (!selectors) {
      pickerStatus.textContent = "Loading hardware options…";
      optionsRequest ??= fetch("/api/options").then(async (response) => {
        const data = await response.json();
        if (!response.ok) throw new Error(data.error);
        return data;
      }).catch((error) => { optionsRequest = null; throw error; });
      hardwareOptions = await optionsRequest;
      wireHardwareExports(picker, hardwareOptions);
      selectors = {
        cpu: makeCombobox(cpuInput, document.getElementById("game-cpu-list"), hardwareOptions.cpus),
        gpu: makeCombobox(gpuInput, document.getElementById("game-gpu-list"), hardwareOptions.gpus),
      };
      option(memory, "", "Choose RAM");
      for (const ram of hardwareOptions.ram) option(memory, String(ram), `${ram} GiB`);
      for (const id of ["game-cpu", "game-gpu", "game-ram", "game-dxdiag", "check-game"]) document.getElementById(id).disabled = false;
    }
    const saved = readProfile()?.hardware;
    if (saved) {
      selectors.cpu.set(saved.cpu);
      selectors.gpu.set(saved.gpu);
      setMemory(saved.ram);
      directx.checked = saved.modernDirectX;
    }
    pickerStatus.textContent = "";
    if (picker.open) cpuInput.focus();
  } catch (error) {
    pickerStatus.textContent = "Hardware options could not load. Close and try again.";
  }
}

function setMemory(ram) {
  if (![...memory.options].some(({ value }) => value === String(ram))) option(memory, String(ram), `${ram} GiB`);
  memory.value = String(ram);
}

document.getElementById("edit-hardware").addEventListener("click", openPicker);
document.getElementById("close-picker").addEventListener("click", () => picker.close());
document.getElementById("game-profile-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  if (selectors.gpu.needsVariant()) {
    pickerError.textContent = "Choose your graphics card variant from the list.";
    pickerError.hidden = false;
    gpuInput.focus();
    return;
  }
  const cpu = selectors.cpu.value() ?? cpuInput.value.trim();
  const gpu = selectors.gpu.value() ?? hostGraphics(gpuInput.value, hardwareOptions.cpus.find(({ id }) => id === cpu)) ?? gpuInput.value.trim();
  const hardware = { cpu, gpu, ram: Number(memory.value), modernDirectX: directx.checked };
  if (!cpu || !gpu || !Number.isInteger(hardware.ram) || hardware.ram < 1) {
    pickerError.textContent = "Enter a processor, graphics card, and system memory.";
    pickerError.hidden = false;
    (!cpu ? cpuInput : !gpu ? gpuInput : memory).focus();
    return;
  }
  saveProfile(hardware, false);
  const submit = document.getElementById("check-game");
  submit.disabled = true;
  submit.textContent = "Checking…";
  pickerError.hidden = true;
  try {
    await loadGame();
    picker.close();
    document.getElementById("retry-game").hidden = true;
    const result = container.querySelector(".game-compatibility");
    result.tabIndex = -1;
    result.focus();
  } catch (error) {
    pickerError.textContent = error.message || "The check failed. Please try again.";
    pickerError.hidden = false;
  } finally {
    submit.disabled = false;
    submit.textContent = "Check compatibility";
  }
});
document.getElementById("game-dxdiag").addEventListener("change", async (event) => {
  const file = event.target.files[0];
  event.target.value = "";
  if (!file) return;
  pickerError.hidden = true;
  const choices = document.getElementById("picker-gpus");
  choices.hidden = true;
  choices.replaceChildren();
  try {
    if (file.size > 5 * 1024 * 1024) throw new Error("Choose a DxDiag text report under 5 MB.");
    const report = parseDxDiag(await file.arrayBuffer());
    if (!report) throw new Error("Choose an English DxDiag text report or enter your specs.");
    const cpu = findReportedModel(report.cpu, hardwareOptions.cpus);
    selectors.cpu.prefill(cpu ? "" : report.cpu);
    if (cpu) selectors.cpu.set(cpu.id);
    const gpus = reportedAdapters(report.gpus, cpu, hardwareOptions.gpus);
    const irisXeReported = report.gpus.some((name) => modelKey(name) === "intelirisxe");
    const select = ({ name, model }) => model ? selectors.gpu.set(model.id) : selectors.gpu.prefill(name);
    if (gpus.length === 1) {
      select(gpus[0]);
    } else {
      selectors.gpu.prefill("");
      if (gpus.length > 1) {
        for (const gpu of gpus) {
          const button = create("button", gpu.model?.label ?? gpu.name, "secondary");
          button.type = "button";
          button.addEventListener("click", () => {
            select(gpu);
            (gpu.model ? document.getElementById("check-game") : gpuInput).focus();
          });
          choices.append(button);
        }
        choices.hidden = false;
      }
    }
    const memoryKnown = Number.isInteger(report.ram) && report.ram >= 1 && report.ram <= 1024;
    if (memoryKnown) setMemory(report.ram);
    else memory.value = "";
    const missing = [
      !cpu && "processor",
      !gpus.some(({ model }) => model) && "graphics card",
      !memoryKnown && "system memory",
    ].filter(Boolean);
    const reportedGraphics = report.gpus.length > 1 ? ` Your report lists ${report.gpus.join(" and ")}.` : "";
    const variantHint = irisXeReported && !hostGraphics("Intel Iris Xe Graphics", cpu)
      ? " Windows reported Iris Xe without the variant. Search for Iris Xe to see the 80 EU and 96 EU choices."
      : "";
    pickerStatus.textContent = missing.length
      ? `LowSpec couldn’t match the reported ${missing.join(", ")}. Check the fields before checking compatibility.${reportedGraphics}${variantHint}`
      : report.gpus.length > 1
        ? `Choose the graphics card used for games.${reportedGraphics}`
        : "Review your specs, then select Check compatibility.";
  } catch (error) {
    pickerError.textContent = error.message;
    pickerError.hidden = false;
  }
});
document.getElementById("retry-game").addEventListener("click", () => loadGame().catch(showFailure));
window.addEventListener("storage", (event) => {
  if (event.key === "lowspec-selected-profile") loadGame().catch(showFailure);
});
loadGame().catch(showFailure);
