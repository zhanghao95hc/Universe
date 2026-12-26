// Keep focus in the search field. The absolute cursor survives changes in
// page size, and arrows stay available to the IME while it is composing.
export function directoryMove(event, cursor, pageSize, count) {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !count)
    return null;
  const delta = { ArrowDown: 1, ArrowUp: -1, PageDown: pageSize, PageUp: -pageSize }[event.key];
  if (!Number.isFinite(delta)) return null;
  event.preventDefault();
  return Math.max(0, Math.min(cursor + delta, count - 1));
}

export function showOptions(input, list, start, cursor, total) {
  input.removeAttribute('aria-activedescendant');
  input.setAttribute('aria-expanded', String(total > 0));
  if (!total) {
    list.removeAttribute('role');
    return;
  }
  list.setAttribute('role', 'listbox');
  for (const [offset, button] of Array.from(list.children).entries()) {
    const index = start + offset;
    button.id = list.id + '-' + index;
    button.setAttribute('role', 'option');
    button.setAttribute('aria-selected', String(index === cursor));
    button.setAttribute('aria-posinset', String(index + 1));
    button.setAttribute('aria-setsize', String(total));
    button.tabIndex = -1;
    if (index === cursor) input.setAttribute('aria-activedescendant', button.id);
  }
}
