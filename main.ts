// Ember Coast GP III — the hand-in program (Node 22, standard library only).
// It copies game/ and screenshots/ from beside this file to /output and writes
// /output/dossier.json with the vendored make.fun library, as the kit asks.
// Outside the grader, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// It never deletes anything: it copies over whatever /output already holds.
import { cpSync, existsSync, mkdirSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier, DossierError, type DossierCaps } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

mkdirSync(out, { recursive: true });
cpSync(join(here, 'game'), join(out, 'game'), { recursive: true });
// A hand-in without screenshots is refused by the scorer, so fail loudly
// here instead of quietly handing in a shot-less dossier.
const shotDir = join(here, 'screenshots');
const shotFiles = existsSync(shotDir) ? readdirSync(shotDir).filter((f) => f.endsWith('.jpg')) : [];
if (shotFiles.length === 0) {
  console.error('main.ts: no screenshots in ' + shotDir + ' — refusing a shot-less hand-in');
  process.exitCode = 1;
} else {
  mkdirSync(join(out, 'screenshots'), { recursive: true });
  cpSync(shotDir, join(out, 'screenshots'), { recursive: true });
  console.log('Ember Coast GP III: copied ' + shotFiles.length + ' screenshots');
}

// The scorer's own caps: only text_max_bytes shapes the bytes; the others
// refuse an entry the scorer would refuse (more than 4 screenshots or one over
// 256 KiB; more than 993 files in game/ or 48 MiB of game files in all).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(join(out, 'dossier.json'), buildDossier(out, caps));
  console.log('Ember Coast GP III: dossier written to ' + join(out, 'dossier.json'));
} catch (err) {
  if (err instanceof DossierError) {
    console.error('main.ts: no dossier.json written: ' + err.message);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
