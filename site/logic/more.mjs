// A long list shows its first few, and the rest at one press. Without scripts all of it stands on the page.
/** How many of a list to show. One or two left over are not worth a button. */
export const cut = (count, first, isAll) => (isAll || count <= first + 2 ? count : first);

/** Puts one button after the list. Call what comes back with the items that suit, in order. */
export function firstOnes(list, first, say) {
  const button = document.createElement('button');
  button.type = 'button'; button.className = 'btn line more-b';
  list.after(button);
  let isAll = false, items = [];
  const draw = () => {
    const n = cut(items.length, first, isAll);
    items.forEach((item, i) => item.classList.toggle('later', i >= n));
    button.hidden = n === items.length;
    button.textContent = say(items.length);
  };
  button.addEventListener('click', () => {
    const next = items[cut(items.length, first, false)];
    isAll = true; draw();
    next.tabIndex = -1; next.focus({ preventScroll: true });
  });
  return (some) => { items = some; draw(); };
}
