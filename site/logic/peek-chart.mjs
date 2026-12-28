// The small chart on the card of the job search chart, drawn from the same sums as the tool's picture.
// Run: node site/logic/peek-chart.mjs   (writes peek-chart.svg; a test fails when it is out of date)
import { writeFileSync } from 'node:fs';
import { layOut } from './search.mjs';
export function peekChart() {
  const { bars, flows } = layOut({ applied: 60, replied: 14, interviews: 6, offers: 1 }, { size: 300, top: 4, tall: 92, bar: 5, gap: 12, thin: 3, columns: [2, 98, 194, 290] });
  const r = (n) => +n.toFixed(1), kinds = { kept: 'k', lost: 'l', offer: 'o' };
  const flow = (f) => { const m = r((f.x1 + f.x2) / 2); return `<path class="c-${kinds[f.kind]}" d="M${r(f.x1)} ${r(f.y1)}C${m} ${r(f.y1)} ${m} ${r(f.y2)} ${r(f.x2)} ${r(f.y2)}V${r(f.y2 + f.h2)}C${m} ${r(f.y2 + f.h2)} ${m} ${r(f.y1 + f.h1)} ${r(f.x1)} ${r(f.y1 + f.h1)}Z"/>`; };
  const bar = (b) => `<path class="b-${kinds[b.kind]}" d="M${r(b.x)} ${r(b.y)}h5v${r(b.h)}h-5z"/>`;
  return `<svg class="peek-c" viewBox="0 0 297 110" aria-hidden="true">${flows.map(flow).join('')}${bars.map(bar).join('')}</svg>\n`;
}
if (process.argv[1]?.endsWith('peek-chart.mjs')) writeFileSync(new URL('peek-chart.svg', import.meta.url), peekChart());
