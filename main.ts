// VOID CARTOGRAPHER hand-in program.
// Copies game/ and screenshots/ into the output directory and writes
// dossier.json with the kit library, byte-identical on every run.

import { chmodSync, copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? "/output");

if (outputDir === repoRoot || repoRoot.startsWith(outputDir + "/")) {
  throw new Error("output directory must not contain the repository");
}

// Caps from the bounty rules: dossier text, screenshot count and size,
// and the game tree limits the gate enforces.
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function copyTree(sourceDir: string, targetDir: string): void {
  mkdirSync(targetDir, { recursive: true });
  chmodSync(targetDir, 0o755);
  const entries = readdirSync(sourceDir, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0));
  for (const entry of entries) {
    const source = join(sourceDir, entry.name);
    const target = join(targetDir, entry.name);
    if (entry.isDirectory()) {
      copyTree(source, target);
    } else if (entry.isFile()) {
      copyFileSync(source, target);
      chmodSync(target, 0o644);
    } else {
      throw new Error("only plain files and directories may be handed in: " + source);
    }
  }
}

function countFiles(dir: string): number {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) total += countFiles(join(dir, entry.name));
    else if (entry.isFile()) total += 1;
  }
  return total;
}

function main(): void {
  for (const name of ["game", "screenshots"]) {
    const source = join(repoRoot, name);
    if (!existsSync(source) || !statSync(source).isDirectory()) {
      throw new Error("missing " + name + "/ directory beside main.ts");
    }
  }
  const entryPage = join(repoRoot, "game", "index.html");
  if (!existsSync(entryPage) || !statSync(entryPage).isFile()) {
    throw new Error("game/index.html is the entry page and must exist");
  }
  const gameFiles = countFiles(join(repoRoot, "game"));
  const shotFiles = countFiles(join(repoRoot, "screenshots"));
  if (shotFiles < 3 || shotFiles > 4) {
    throw new Error("screenshots/ must hold 3 or 4 images, found " + shotFiles);
  }

  // Start from an empty output so two runs write the same bytes.
  if (existsSync(outputDir)) {
    for (const entry of readdirSync(outputDir)) {
      rmSync(join(outputDir, entry), { recursive: true, force: true });
    }
  }
  mkdirSync(outputDir, { recursive: true });
  // The grader's /output is a mount point owned by root: chmod on it
  // fails with EPERM, and it is already world-writable there. Only the
  // entries inside it need their modes set, which copyTree does.
  try {
    chmodSync(outputDir, 0o755);
  } catch {
    // Leave the output root's mode as the grader set it.
  }

  copyTree(join(repoRoot, "game"), join(outputDir, "game"));
  copyTree(join(repoRoot, "screenshots"), join(outputDir, "screenshots"));

  const dossier = buildDossier(outputDir, CAPS);
  const dossierPath = join(outputDir, "dossier.json");
  writeFileSync(dossierPath, dossier);
  chmodSync(dossierPath, 0o644);

  console.log(
    "VOID CARTOGRAPHER handed in: " + gameFiles + " game files, " + shotFiles +
    " screenshots and dossier.json (" + dossier.length + " bytes) in " + outputDir,
  );
}

main();
