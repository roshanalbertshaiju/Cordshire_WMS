/**
 * React ref callback for horizontal tab / pill strips.
 *
 * 1. Converts vertical mouse-wheel movement into horizontal scrolling while the
 *    cursor is over an overflowing horizontal container, releasing back to normal
 *    vertical page scroll at either edge or when content fits without overflow.
 * 2. On initial attach, ensures an active child tab ([data-active="true"] or
 *    [aria-selected="true"]) is scrolled into view if it starts off-screen.
 */
export function horizontalScrollRef(node) {
  if (!node || typeof node.addEventListener !== 'function') return undefined;

  const onWheel = (event) => {
    if (node.scrollWidth <= node.clientWidth + 1) return;
    if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || event.deltaY === 0) return;

    const atStart = node.scrollLeft <= 0 && event.deltaY < 0;
    const atEnd = node.scrollLeft + node.clientWidth >= node.scrollWidth - 1 && event.deltaY > 0;
    if (atStart || atEnd) return;

    event.preventDefault();
    node.scrollLeft += event.deltaY;
  };

  node.addEventListener('wheel', onWheel, { passive: false });

  if (typeof window !== 'undefined' && typeof window.requestAnimationFrame === 'function') {
    window.requestAnimationFrame(() => {
      const activeEl = node.querySelector('[data-active="true"], [aria-selected="true"]');
      if (activeEl && typeof activeEl.scrollIntoView === 'function') {
        activeEl.scrollIntoView({ block: 'nearest', inline: 'nearest' });
      }
    });
  }

  return () => {
    node.removeEventListener('wheel', onWheel);
  };
}
