import { compileSvgPath } from '../server/conlang-engine';
import fs from 'fs';
const path = 'data/conlang-studio.json';
const data = JSON.parse(fs.readFileSync(path, 'utf-8'));
let n = 0;
for (const s of (data.symbols || [])) {
  if (Array.isArray(s.strokes)) {
    s.svgPath = compileSvgPath(s.strokes);
    n++;
  }
}
data.lastModified = Date.now();
fs.writeFileSync(path, JSON.stringify(data, null, 2));
console.log('rebaked', n, 'symbols');
