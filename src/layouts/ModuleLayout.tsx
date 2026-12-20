import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { NavLink, Outlet, useLocation } from 'react-router-dom';
import { ChevronLeft, ChevronRight, Lock } from 'lucide-react';
import { APP_MODULES, computeModuleBadges } from '../config/modules';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useAssetHub } from '../store/assetHubStore';
import { PageFallback } from '../components/common/PageFallback';

interface ModuleLayoutProps {
  moduleId: string;
  hideTabs?: boolean;
}

export const ModuleLayout: React.FC<ModuleLayoutProps> = ({ moduleId, hideTabs = false }) => {
  const { t, isRtl } = useLanguage();
  const { canAccessSubmodule } = useAuth();
  const { data } = useAssetHub();
  const location = useLocation();
  const scrollRef = useRef<HTMLDivElement>(null);
  const [canScrollLeft, setCanScrollLeft] = useState(false);
  const [canScrollRight, setCanScrollRight] = useState(false);

  const moduleDef = useMemo(() => APP_MODULES.find((m) => m.id === moduleId), [moduleId]);
  const badges = useMemo(() => computeModuleBadges(data), [data]);

  const updateScrollButtons = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    const maxScroll = el.scrollWidth - el.clientWidth;
    if (maxScroll <= 4) {
      setCanScrollLeft(false);
      setCanScrollRight(false);
      return;
    }
    const left = Math.abs(el.scrollLeft);
    setCanScrollLeft(left > 4);
    setCanScrollRight(left < maxScroll - 4);
  }, []);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    updateScrollButtons();
    window.addEventListener('resize', updateScrollButtons);

    const onWheel = (e: WheelEvent) => {
      if (Math.abs(e.deltaY) > Math.abs(e.deltaX) && el.scrollWidth > el.clientWidth) {
        el.scrollLeft += e.deltaY;
        e.preventDefault();
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });

    let ro: ResizeObserver | undefined;
    if (typeof ResizeObserver === 'function') {
      ro = new ResizeObserver(updateScrollButtons);
      ro.observe(el);
    }

    return () => {
      window.removeEventListener('resize', updateScrollButtons);
      el.removeEventListener('wheel', onWheel);
      ro?.disconnect();
    };
  }, [moduleId, updateScrollButtons]);

  useEffect(() => {
    const activeEl = scrollRef.current?.querySelector('[data-active="true"]');
    activeEl?.scrollIntoView?.({ block: 'nearest', inline: 'nearest', behavior: 'smooth' });
  }, [location.pathname]);

  const scrollTabs = (dir: 'prev' | 'next') => {
    const el = scrollRef.current;
    if (!el) return;
    const delta = dir === 'next' ? 240 : -240;
    el.scrollBy({ left: isRtl ? -delta : delta, behavior: 'smooth' });
  };

  const isWarehouseWorkspace =
    moduleId === 'stores' && /^\/stores\/warehouses\/[^/]+/.test(location.pathname);

  if (hideTabs || isWarehouseWorkspace || !moduleDef || moduleDef.submodules.length === 0) {
    return (
      <Suspense fallback={<PageFallback />}>
        <Outlet />
      </Suspense>
    );
  }

  return (
    <div className="space-y-4 sm:space-y-5 min-w-0 max-w-full">
      {/* SSC ERP ScrollableTabs Horizontal Underline Bar */}
      <div className="tab-scroll-shell mb-1 no-print">
        {canScrollLeft && (
          <button
            type="button"
            onClick={() => scrollTabs('prev')}
            aria-label="Scroll tabs left"
            className="tab-scroll-chevron tab-scroll-chevron-start"
          >
            {isRtl ? <ChevronRight size={14} /> : <ChevronLeft size={14} />}
          </button>
        )}

        <div ref={scrollRef} onScroll={updateScrollButtons} className="tab-scroll-row">
          {moduleDef.submodules.map((sub) => {
            const SubIcon = sub.icon;
            const count = sub.badgeKey ? badges[sub.badgeKey] : undefined;
            const isNeutralCount = count !== undefined && sub.badgeTone === 'neutral';
            const isActionBadge = count !== undefined && sub.badgeTone !== 'neutral' && count > 0;
            const isSubActive = location.pathname === sub.path || location.pathname.startsWith(`${sub.path}/`);
            const isSubLocked = !canAccessSubmodule(moduleId, sub.id);

            return (
              <NavLink
                key={sub.id}
                to={sub.path}
                data-active={isSubActive ? 'true' : undefined}
                title={isSubLocked ? 'Restricted to Executive Director / System Admin' : undefined}
                className={`inline-flex items-center gap-1.5 px-3 sm:px-5 py-2 sm:py-2.5 text-[12px] sm:text-[13px] tracking-[0.03em] sm:tracking-[0.04em] border-b-2 -mb-px transition-colors duration-200 ${
                  isSubActive
                    ? 'border-[var(--accent-orange)] text-[var(--text-primary)] font-bold'
                    : isSubLocked
                    ? 'border-transparent text-[var(--text-muted)] opacity-55 font-medium hover:opacity-80'
                    : 'border-transparent text-[var(--text-muted)] font-medium hover:text-[var(--text-primary)]'
                }`}
              >
                {SubIcon && <SubIcon size={15} className="shrink-0" />}
                <span>
                  {t(sub.labelKey)}
                  {isNeutralCount ? ` (${count})` : ''}
                </span>
                {isSubLocked && <Lock size={12} className="text-amber-500 shrink-0" />}
                {!isSubLocked && isActionBadge && (
                  <span
                    className={`ms-1.5 px-1.5 py-0.5 rounded-[10px] text-[9px] font-extrabold leading-none text-white ${
                      sub.badgeTone === 'rose' ? 'bg-[#ef4444]' : 'bg-[var(--accent-orange)]'
                    }`}
                  >
                    {count}
                  </span>
                )}
              </NavLink>
            );
          })}
        </div>

        {canScrollRight && (
          <button
            type="button"
            onClick={() => scrollTabs('next')}
            aria-label="Scroll tabs right"
            className="tab-scroll-chevron tab-scroll-chevron-end"
          >
            {isRtl ? <ChevronLeft size={14} /> : <ChevronRight size={14} />}
          </button>
        )}
      </div>

      <Suspense fallback={<PageFallback />}>
        <Outlet />
      </Suspense>
    </div>
  );
};

export default ModuleLayout;
