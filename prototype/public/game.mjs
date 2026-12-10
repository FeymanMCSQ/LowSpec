import { details } from "./evidence.mjs";
import { artwork, create, hardwareCoverageNote, number, priceText, readProfile, reviewLine, tagList, verdictLabel } from "./game-ui.mjs";

const status = document.getElementById("game-status");
const container = document.getElementById("game");
const viewer = document.getElementById("image-viewer");
const viewerContent = document.getElementById("image-viewer-content");

function compatibility(game, sample) {
  const section = create("section", null, "game-compatibility");
  section.append(create("h2", sample ? "Example PC" : "Your PC"));
  if (!game.profile) {
    const link = create("a", "Choose your hardware");
    link.href = "/#hardware";
    section.append(create("p", "Add your PC specs to check this game."), link);
    return section;
  }
  section.append(create("p", verdictLabel(game), `evidence-badge ${game.type}`),
    create("p", `${game.profile.cpu} · ${game.profile.gpu} · ${game.profile.ram} GiB RAM`, "game-specs"));
  const coverage = hardwareCoverageNote(game.profile);
  if (coverage) section.append(create("p", coverage, "form-note"));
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
    new ResizeObserver(update).observe(strip);
    heading.append(controls);
  }
  section.append(strip);
  return section;
}

function present(game, sample) {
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
  const purchase = create("div", null, "game-purchase");
  purchase.append(create("strong", priceText(game.priceCents)));
  if (game.storeUrl) {
    const steam = create("a", "View on Steam ↗", "primary");
    steam.href = game.storeUrl;
    steam.target = "_blank";
    steam.rel = "noopener noreferrer";
    purchase.append(steam);
  }
  sidebar.append(purchase);
  hero.append(sidebar);
  container.append(hero);
  if (game.gameMetadata) {
    const description = create("section", null, "game-section about-game");
    description.append(create("h2", "About the game"),
      create("p", game.description || "Description unavailable.", game.description ? "game-description" : "metadata-unavailable"));
    hero.append(gallery(game), description);
  }
  container.hidden = false;
  status.hidden = true;
}

async function loadGame() {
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
  let response = await fetch(`/api/game?${query}`);
  if (saved && response.status === 400) response = await fetch(`/api/game?appid=${id}`);
  const game = await response.json();
  if (!response.ok) throw new Error(game.error);
  present(game, saved?.isSample);
}

loadGame().catch((error) => {
  status.textContent = error.message || "Game details are temporarily unavailable.";
});
