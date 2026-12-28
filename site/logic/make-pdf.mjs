// Makes the PDFs of the sample resumes from resumes.json. Run after `npm ci` in app/: node site/logic/make-pdf.mjs
import { readFileSync } from 'node:fs';
import { chromium } from '../../app/node_modules/@playwright/test/index.mjs';
const resumes = JSON.parse(readFileSync(new URL('resumes.json', import.meta.url), 'utf8'));
const esc = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
const css = `@page{size:A4;margin:16mm 18mm}body{font:10.5pt/1.42 Arial,Helvetica,sans-serif;color:#111;margin:0}h1{font-size:19pt;margin:0 0 2pt}p{margin:0}h2{font-size:11.5pt;margin:13pt 0 5pt;padding-bottom:2pt;border-bottom:.6pt solid #888;break-after:avoid}.e{display:flex;justify-content:space-between;gap:12pt;margin-top:5pt;break-after:avoid}.w{color:#333}ul{margin:2pt 0 0;padding-left:13pt}li{margin:1pt 0}`;
const browser = await chromium.launch(), page = await browser.newPage();
for (const [key, r] of Object.entries(resumes)) {
  const section = (s) => `<h2>${esc(s.title)}</h2>` + (typeof s.items[0] === 'string'
    ? s.items.length > 1 ? `<ul>${s.items.map((i) => `<li>${esc(i)}</li>`).join('')}</ul>` : `<p>${esc(s.items[0])}</p>`
    : s.items.map((i) => `<p class="e"><b>${esc(i.what)}</b><span>${esc(i.when ?? '')}</span></p>${i.where ? `<p class="w">${esc(i.where)}</p>` : ''}${i.lines ? `<ul>${i.lines.map((l) => `<li>${esc(l)}</li>`).join('')}</ul>` : ''}`).join(''));
  await page.setContent(`<!doctype html><html lang="en-IN"><title>Sample resume: ${esc(r.label)}</title><style>${css}</style><h1>${esc(r.name)}</h1><p>${esc(r.contact)}</p>${r.sections.map(section).join('')}</html>`);
  await page.pdf({ path: new URL(`../content/files/${key}.pdf`, import.meta.url).pathname, preferCSSPageSize: true, tagged: true });
}
await browser.close();
