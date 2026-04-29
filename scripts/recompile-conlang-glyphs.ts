// One-shot backfill: re-render every saved symbol's svgPath from its
// stored `strokes` using the new compileMark (slash/cross/chevron flicks
// instead of curve/arc blobs). Touches data/conlang-studio.json and
// every data/conlang-snapshots/*.json. Idempotent — safe to re-run.
import * as fs from 'fs';
import * as path from 'path';
import { fileURLToPath } from 'url';
import { compileSvgPath } from '../server/conlang-engine';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');
const STUDIO_FILE = path.join(ROOT, 'data', 'conlang-studio.json');
const SNAP_DIR = path.join(ROOT, 'data', 'conlang-snapshots');

function recompileSymbols(symbols: any[]): number {
  let n = 0;
  for (const s of symbols) {
    if (Array.isArray(s.strokes) && s.strokes.length) {
      const fresh = compileSvgPath(s.strokes);
      if (fresh && fresh !== s.svgPath) {
        s.svgPath = fresh;
        n++;
      }
    }
  }
  return n;
}

function processFile(file: string) {
  const raw = fs.readFileSync(file, 'utf-8');
  const data = JSON.parse(raw);
  const syms = data.symbols || [];
  const updated = recompileSymbols(syms);
  if (updated > 0) {
    fs.writeFileSync(file, JSON.stringify(data, null, 2), 'utf-8');
  }
  console.log(`  ${path.basename(file)}: ${updated}/${syms.length} symbols updated`);
}

console.log('Recompiling live studio...');
if (fs.existsSync(STUDIO_FILE)) {
  processFile(STUDIO_FILE);
} else {
  console.log('  (no live studio file)');
}

console.log('Recompiling snapshots...');
if (fs.existsSync(SNAP_DIR)) {
  for (const f of fs.readdirSync(SNAP_DIR)) {
    if (f.endsWith('.json')) processFile(path.join(SNAP_DIR, f));
  }
} else {
  console.log('  (no snapshots dir)');
}

console.log('Done.');
