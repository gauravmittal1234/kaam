// A small way to build a piece of a page from a script. Words always go in as text, never as HTML.
export function el(tag, more = {}, ...children) {
  const node = document.createElement(tag);
  for (const [name, value] of Object.entries(more)) {
    if (value === undefined || value === false) continue;
    if (name.startsWith('on')) node.addEventListener(name.slice(2), value);
    else node.setAttribute(name, value === true ? '' : value);
  }
  node.append(...children.flat().filter((c) => c !== null && c !== undefined && c !== false));
  return node;
}
/** Copies words and says so on the button for a moment. */
export const copyWords = async (button, words) => {
  const label = button.dataset.label ??= button.textContent;
  try { await navigator.clipboard.writeText(words); button.textContent = 'Copied'; } catch { button.textContent = 'Could not copy'; }
  setTimeout(() => { button.textContent = label; }, 2500);
};
/** On a phone the answer is under the form. Brings it into view when it is out of sight. */
export function reveal(box) {
  const { top } = box.getBoundingClientRect();
  if (top > innerHeight * 0.55 || top < 0) box.scrollIntoView({ block: 'start', behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
}
