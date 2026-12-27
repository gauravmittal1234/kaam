import { getConfig } from '@/lib/config';

/**
 * What stands at an address without a resume: the look of "not available" under /p, as one plain
 * document, since the addresses here answer with documents and not with pages of the app.
 */
const CSS = `
*{box-sizing:border-box}
body{margin:0;background:#ffb020;color:#12142b;font:400 18px/1.5 Inter,system-ui,-apple-system,'Segoe UI',Roboto,'Noto Sans',sans-serif;-webkit-text-size-adjust:100%}
main{display:grid;align-content:center;min-height:100vh;min-height:100svh;max-width:1120px;margin:0 auto;padding:40px clamp(20px,5vw,64px) 56px}
svg{display:block;width:min(320px,72vw);margin-left:-12px}
.sheet{fill:none;stroke:#12142b;stroke-width:2.5;stroke-dasharray:7 8;stroke-linecap:round;stroke-linejoin:round}
.bird{fill:#12142b}
circle{fill:#ffb020}
h1{max-width:13em;margin:28px 0 20px;font-size:clamp(38px,6vw,76px);font-weight:600;line-height:1;letter-spacing:-.04em;text-wrap:balance}
p{max-width:34em;margin:0}
@media (max-width:640px){p{font-size:17px;line-height:25px}}
a{display:inline-flex;align-items:center;justify-self:start;min-height:48px;margin-top:32px;padding:0 24px;border-radius:10px;background:#12142b;color:#fff;font-size:16px;font-weight:600;text-decoration:none}
a:focus-visible{outline:3px solid #12142b;outline-offset:3px}
`;

const escapeHtml = (text: string) =>
  text.replace(/[&<>"']/g, (character) => `&#${character.charCodeAt(0)};`);

/** The same for a page that is off and one that never was. Nothing from the address is in it. */
export function noPageHtml(nonce: string | null): string {
  const { appName } = getConfig();
  return `<!DOCTYPE html><html lang="en-IN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>This resume is not available</title><style nonce="${escapeHtml(nonce ?? '')}">${CSS}</style></head><body><main>
<svg viewBox="0 0 320 180" aria-hidden="true"><path class="sheet" d="M96 14h100l44 44v108H96zM196 14v44h44M124 86h88M124 108h88M124 130h54"/><path class="bird" d="M262 36c18-16 38-10 42 8l12 6-13 4c-5 20-29 25-47 11l-20 6z"/><circle cx="296" cy="42" r="2.5"/></svg>
<h1>This resume is not available</h1>
<p>Its owner may have taken it down. Check the address, or ask the person who sent it to you.</p>
<a href="/">Go to ${escapeHtml(appName)}</a>
</main></body></html>`;
}
