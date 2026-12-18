import { useCallback, useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { horizontalScrollRef } from '../../utils/horizontalScroll';

/**
 * Horizontally scrollable tab/filter strip without a visible native scrollbar.
 * Supports mouse-wheel horizontal scroll, touch/trackpad swipe, and subtle
 * left/right chevron buttons that appear only when tabs overflow in that direction.
 */
export default function ScrollableTabs({
  children,
  className = '',
  style,
  wrapperStyle,
  inline = false,
  role,
  'aria-label': ariaLabel,
  scrollStep = 240,
  activeKey,
  watchKey
}) {
  const scrollerRef = useRef(null);
  const [scrollState, setScrollState] = useState({ left: false, right: false });

  const updateScrollState = useCallback(() => {
    const el = scrollerRef.current;
    if (!el) return;
    const canLeft = el.scrollLeft > 2;
    const canRight = el.scrollLeft + el.clientWidth < el.scrollWidth - 2;
    setScrollState((prev) =>
      prev.left === canLeft && prev.right === canRight
        ? prev
        : { left: canLeft, right: canRight }
    );
  }, []);

  useEffect(() => {
    const el = scrollerRef.current;
    if (!el) return undefined;
    const wheelCleanup = horizontalScrollRef(el);
    updateScrollState();
    el.addEventListener('scroll', updateScrollState, { passive: true });
    window.addEventListener('resize', updateScrollState);

    let ro;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(updateScrollState);
      ro.observe(el);
    }

    return () => {
      wheelCleanup?.();
      el.removeEventListener('scroll', updateScrollState);
      window.removeEventListener('resize', updateScrollState);
      ro?.disconnect();
    };
  }, [updateScrollState, watchKey]);

  useEffect(() => {
    if (activeKey === undefined) return;
    const activeEl = scrollerRef.current?.querySelector('[data-active="true"], [aria-selected="true"]');
    activeEl?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [activeKey]);

  const scrollBy = (delta) => {
    const el = scrollerRef.current;
    if (!el) return;
    el.scrollBy({ left: delta, behavior: 'smooth' });
  };

  // Lift outer vertical margins onto the shell so chevron buttons stay vertically
  // centered on the tab strip itself rather than offset by top/bottom margins.
  const { marginTop, marginBottom, margin, ...innerStyle } = style || {};
  const isInline = inline || innerStyle.display === 'inline-flex';
  const shellStyle = {
    ...(margin !== undefined ? { margin } : {}),
    ...(marginTop !== undefined ? { marginTop } : {}),
    ...(marginBottom !== undefined ? { marginBottom } : {}),
    ...(isInline ? { display: 'inline-flex', width: 'auto' } : {}),
    ...wrapperStyle
  };
  const mergedClassName = ['tab-scroll-row', className].filter(Boolean).join(' ');

  return (
    <div className="tab-scroll-shell" style={shellStyle}>
      {scrollState.left && (
        <button
          type="button"
          className="tab-scroll-chevron tab-scroll-chevron-left no-print"
          aria-label="Scroll tabs left"
          onClick={() => scrollBy(-scrollStep)}
        >
          <ChevronLeft size={14} />
        </button>
      )}
      <div
        ref={scrollerRef}
        className={mergedClassName}
        style={innerStyle}
        role={role}
        aria-label={ariaLabel}
      >
        {children}
      </div>
      {scrollState.right && (
        <button
          type="button"
          className="tab-scroll-chevron tab-scroll-chevron-right no-print"
          aria-label="Scroll tabs right"
          onClick={() => scrollBy(scrollStep)}
        >
          <ChevronRight size={14} />
        </button>
      )}
    </div>
  );
}
