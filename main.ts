// BotArena entry program (Node 22, standard library only).
//
// The app itself is the static site under game/ — plain HTML and ES modules
// that open offline in desktop Chrome with no network request and no build
// step. This program hands the entry in: it copies game/ and screenshots/
// into the output directory and writes dossier.json there with make.fun's
// vendored buildDossier library, unchanged, under the gate's caps.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Local play:   serve game/ with any static server, e.g.
//               npx serve game   (or python3 -m http.server -d game)

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError, type DossierCaps } from "./vendor/makefun-game.ts";

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// The gate's caps: at most 4 screenshots of 256 KiB, game/ within 993
// entries and 48 MiB, no path over 1000 bytes, dossier text capped at
// 160 KiB. Only text_max_bytes shapes the dossier bytes; the rest refuse
// an entry the gate would refuse anyway, here where the error is readable.
const gateCaps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

function copyEntryFiles(): void {
  mkdirSync(outputDir, { recursive: true });
  cpSync(join(repoRoot, "game"), join(outputDir, "game"), { recursive: true });
  mkdirSync(join(outputDir, "screenshots"), { recursive: true });
  const shots = join(repoRoot, "screenshots");
  if (existsSync(shots)) {
    cpSync(shots, join(outputDir, "screenshots"), { recursive: true });
  }
}

function writeDossier(): void {
  try {
    writeFileSync(join(outputDir, "dossier.json"), buildDossier(outputDir, gateCaps));
  } catch (err) {
    if (err instanceof DossierError) {
      console.error("dossier refused:", err.message);
      process.exitCode = 1;
      return;
    }
    throw err;
  }
}

copyEntryFiles();
writeDossier();
if (!process.exitCode) {
  console.log("BotArena handed in: game/, screenshots/ and dossier.json in", outputDir);
}
