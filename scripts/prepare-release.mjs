import { execFileSync, spawnSync } from "node:child_process";
import { constants, existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, rename, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { releaseDirectory } from "../web/release-database.mjs";
import { approvals, bundleFiles, bundleMarker, createManifest, fileSha, frontendDigest, preparationDigest, readJson, root, verifyBundle } from "./release-bundle.mjs";

const workRoot = join(root, ".dist");
const privatePath = join(workRoot, "private-recommendations.sqlite");
const publicSite = "https://lowspec-azure.vercel.app";
const python = process.env.LOWSPEC_PYTHON || "python";
const playwright = join(root, "node_modules/@playwright/test/cli.js");

function run(command, args, env = {}) {
  const result = spawnSync(command, args, { cwd: root, env: { ...process.env, ...env }, stdio: "inherit", windowsHide: true });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`${command} ${args.join(" ")} failed with status ${result.status}.`);
}

function browserEnv() {
  if (process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || process.platform !== "win32") return {};
  for (const programFiles of [process.env.ProgramFiles, process.env["ProgramFiles(x86)"]]) {
    if (!programFiles) continue;
    const chrome = join(programFiles, "Google/Chrome/Application/chrome.exe");
    if (existsSync(chrome)) return { PLAYWRIGHT_CHROMIUM_EXECUTABLE: chrome };
  }
  return {};
}

function gitRevision() {
  const revision = process.env.VERCEL_GIT_COMMIT_SHA ||
    execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8", windowsHide: true }).trim();
  if (!/^[a-f0-9]{40}$/.test(revision)) throw new Error("The deployment needs the exact Git commit SHA.");
  return revision;
}

async function releaseInfo(bundle) {
  return { revision: gitRevision(), ...bundle, frontend: await frontendDigest() };
}

function buildPrivate(snapshot, work, compatibilityHash) {
  const source = join(root, "dist", snapshot);
  const discovery = join(root, "data", "discovery", `${snapshot}.sqlite`);
  if (!existsSync(join(source, "steam.sqlite")) || !existsSync(discovery)) {
    throw new Error(`Missing the pinned Steam snapshot or discovery index for ${snapshot}. See docs/deployment.md.`);
  }
  const requirements = join(work, "requirements.sqlite");
  const metadata = join(work, "metadata.sqlite");
  const catalogue = join(work, "private.sqlite");
  // Only the original approved digest uses first-source extraction. All new
  // inputs still require the exact compatibility and media hash checks.
  const legacy = compatibilityHash === "71acf370a1c9281ce9b9ceaf5671566d8e68384d8dc16938be2712222609589e";
  const supplement = join(root, "web/external-requirements-supplement.json");
  const supplementArgs = !legacy && existsSync(supplement) ? ["--external-supplement", supplement] : [];
  run(python, ["-m", "steam_pipeline.reparse_requirements", source, requirements, ...(legacy ? ["--legacy-primary"] : []), ...supplementArgs]);
  run(python, ["-m", "prototype.prepare_metadata", "--snapshot", source,
    "--enrich", discovery, "--output", metadata]);
  run(python, ["-m", "web.export_catalogue", catalogue, "--snapshot", source,
    "--requirements-db", requirements, "--metadata", metadata]);
  return catalogue;
}

async function buildPublic(snapshot, work, privateDatabase, approval) {
  const catalogue = join(work, "cleared.sqlite");
  const directory = join(work, "public");
  run(python, ["-m", "web.export_catalogue", catalogue, "--snapshot", join(root, "dist", snapshot),
    "--metadata", join(root, "data/discovery", `${snapshot}.sqlite`),
    "--approval", approval.compatibilityPath, "--compatibility-catalogue", privateDatabase]);
  run(python, ["-m", "web.export_game_media", directory, "--catalogue", catalogue,
    "--metadata", privateDatabase, "--approval", approval.mediaPath]);
  run(python, ["-m", "web.genre_index", join(directory, "catalogue.sqlite"), "--metadata", privateDatabase]);
  const manifest = await createManifest(snapshot, directory);
  await writeFile(join(directory, bundleMarker), `${JSON.stringify(manifest, null, 2)}\n`);
  return directory;
}

function verifyInputs(directory, privateDatabase, approval) {
  run(python, ["-m", "web.export_game_media", "--verify-inputs",
    "--catalogue", join(directory, "catalogue.sqlite"), "--metadata", privateDatabase, "--approval", approval.mediaPath]);
}

function parity(directory, privateDatabase, extra = {}) {
  run(process.execPath, [playwright, "test", "--config", "playwright.parity.config.mjs"], {
    ...browserEnv(), LOWSPEC_RELEASE_DIR: directory, LOWSPEC_PRIVATE_DB: privateDatabase, ...extra,
  });
}

async function installBundle(directory, work) {
  const from = await readJson(join(directory, bundleMarker));
  const suffix = randomUUID();
  const copies = [];
  const installed = [];
  try {
    for (const name of [...bundleFiles, bundleMarker]) {
      const destination = join(releaseDirectory, name);
      if (name !== bundleMarker && existsSync(destination) && await fileSha(destination) === from.files[name]) continue;
      const backup = join(work, `backup-${name}`);
      const incoming = join(releaseDirectory, `.${name}.${suffix}`);
      const existed = existsSync(destination);
      copies.push({ destination, incoming, backup, existed });
      if (existed) await copyFile(destination, backup);
      await copyFile(join(directory, name), incoming, constants.COPYFILE_EXCL);
    }
    for (const copy of copies) {
      await rename(copy.incoming, copy.destination);
      installed.push(copy);
    }
  } catch (error) {
    for (const { backup, destination, existed } of installed.reverse()) {
      if (existed) await rename(backup, destination);
      else await rm(destination);
    }
    throw new Error(`Could not replace the release files. Check for running public preview servers. ${error.message}`);
  } finally {
    for (const { incoming } of copies) await rm(incoming, { force: true });
  }
}

async function prepare(rebuild, genresOnly = false) {
  const { snapshot, files, preparation } = await readJson(join(releaseDirectory, bundleMarker));
  const approval = await approvals(snapshot);
  if (!rebuild && !genresOnly) {
    try { await verifyBundle(); }
    catch (error) {
      console.log(`Rebuilding the approved bundle because verification failed. ${error.message}`);
      rebuild = true;
    }
  }
  await mkdir(workRoot, { recursive: true });
  const work = await mkdtemp(join(workRoot, "prepare-release-"));
  try {
    const missingPrivate = !existsSync(privatePath);
    const privateDatabase = rebuild || missingPrivate
      ? buildPrivate(snapshot, work, approval.compatibility.compatibility_sha256) : privatePath;
    run(python, ["-m", "web.genre_index", privateDatabase]);
    if (rebuild && !missingPrivate) run(python, ["-m", "web.genre_index", privatePath]);
    let directory = rebuild ? await buildPublic(snapshot, work, privateDatabase, approval) : releaseDirectory;
    if (genresOnly) {
      if (await preparationDigest() !== preparation) throw new Error("Base catalogue preparation changed. Use --rebuild.");
      verifyInputs(releaseDirectory, privateDatabase, approval);
      directory = join(work, "public");
      await mkdir(directory);
      for (const name of bundleFiles) {
        const source = join(releaseDirectory, name);
        if (await fileSha(source) !== files[name]) throw new Error(`Release file changed: ${name}`);
        await copyFile(source, join(directory, name), constants.COPYFILE_EXCL);
      }
      run(python, ["-m", "web.genre_index", join(directory, "catalogue.sqlite"), "--metadata", privateDatabase]);
      const manifest = await createManifest(snapshot, directory);
      await writeFile(join(directory, bundleMarker), `${JSON.stringify(manifest, null, 2)}\n`);
    }
    const bundle = await verifyBundle(directory);
    verifyInputs(directory, privateDatabase, approval);
    if (rebuild && !missingPrivate) verifyInputs(directory, privatePath, approval);
    run(python, ["-m", "unittest", "discover", "-s", "tests"], { PYTHONUTF8: "1" });
    run(process.execPath, [...process.execArgv, "--test", "tests/*.test.mjs"], { LOWSPEC_RELEASE_DIR: directory });
    run(process.execPath, [...process.execArgv, "scripts/reliability/quality-gate.mjs", "--quick"], { LOWSPEC_RELEASE_DIR: directory });
    run(process.execPath, [playwright, "test"], browserEnv());
    parity(directory, privateDatabase);

    if (rebuild || genresOnly) await installBundle(directory, work);
    if (missingPrivate) await copyFile(privateDatabase, privatePath, constants.COPYFILE_EXCL);
    console.log(`Release prepared for ${bundle.games.toLocaleString("en-US")} games (${bundle.snapshot}).`);
    if (dirname(work) === workRoot) await rm(work, { recursive: true, force: true });
  } catch (error) {
    throw new Error(`${error.message}\nStaged files are in ${work}`);
  }
}

async function verifyLive() {
  const expected = await releaseInfo(await verifyBundle());
  for (let attempt = 0; attempt < 15; attempt++) {
    try {
      const response = await fetch(`${publicSite}/release.json?revision=${expected.revision}-${attempt}`, {
        cache: "no-store", signal: AbortSignal.timeout(10000),
      });
      if (response.ok && JSON.stringify(await response.json()) === JSON.stringify(expected)) {
        parity(releaseDirectory, privatePath, {
          LOWSPEC_PARITY_PUBLIC_URL: publicSite,
          LOWSPEC_PARITY_SCREENSHOTS: join(workRoot, "production-release", expected.revision.slice(0, 12)),
        });
        console.log(`Verified live revision ${expected.revision} with bundle ${expected.bundle}.`);
        return;
      }
    } catch (error) {
      if (!(error instanceof TypeError || error.name === "TimeoutError")) throw error;
    }
    if (attempt < 14) await delay(10000);
  }
  throw new Error(`Vercel has not served the expected revision ${expected.revision} and catalogue bundle. Check the deployment for this commit.`);
}

async function main() {
  const args = process.argv.slice(2);
  const flag = args[0];
  if (args.length > 1 || (flag && !["--rebuild", "--genres", "--build", "--live"].includes(flag))) {
    throw new Error("Usage: npm run prepare:release [-- --rebuild|--genres|--live]");
  }
  if (flag === "--build") {
    const info = await releaseInfo(await verifyBundle());
    await writeFile(join(root, "prototype/public/release.json"), `${JSON.stringify(info)}\n`);
    console.log(`Verified deployment bundle for ${info.revision}.`);
  } else if (flag === "--live") {
    await verifyLive();
  } else {
    await prepare(flag === "--rebuild", flag === "--genres");
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
