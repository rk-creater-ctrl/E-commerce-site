import React, { useEffect, useRef, useState } from 'react';

export function useAdminGlidingIndicator(containerRef, activeSelector = '.active', deps = []) {
  const [indicator, setIndicator] = useState({ left: 0, top: 0, width: 0, height: 0, visible: false });

  useEffect(() => {
    const update = () => {
      const container = containerRef?.current;
      if (!container) return;
      const activeEl = container.querySelector(activeSelector);
      if (!activeEl) {
        setIndicator((prev) => (prev.visible ? { ...prev, visible: false } : prev));
        return;
      }
      const next = {
        left: activeEl.offsetLeft,
        top: activeEl.offsetTop,
        width: activeEl.offsetWidth,
        height: activeEl.offsetHeight,
        visible: activeEl.offsetWidth > 0,
      };
      setIndicator((prev) =>
        prev.left === next.left &&
        prev.top === next.top &&
        prev.width === next.width &&
        prev.height === next.height &&
        prev.visible === next.visible
          ? prev
          : next
      );
    };
    const raf = requestAnimationFrame(update);
    window.addEventListener('resize', update);
    return () => {
      cancelAnimationFrame(raf);
      window.removeEventListener('resize', update);
    };
  }, deps);

  return {
    transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
    width: `${indicator.width}px`,
    height: `${indicator.height}px`,
    opacity: indicator.visible ? 1 : 0,
  };
}

export function AdminHoldToConfirmButton({
  onConfirm,
  durationMs = 900,
  idleContent,
  holdingText = 'Hold...',
  className = '',
  title = 'Hold to delete',
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const rafRef = useRef(0);
  const startRef = useRef(0);

  const cancelHold = () => {
    cancelAnimationFrame(rafRef.current);
    setHolding(false);
    setProgress(0);
  };

  const beginHold = (e) => {
    if (e?.button !== undefined && e.button !== 0) return;
    e?.preventDefault?.();
    setHolding(true);
    startRef.current = performance.now();
    const step = (now) => {
      const pct = Math.min(100, ((now - startRef.current) / durationMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        cancelHold();
        onConfirm?.();
        return;
      }
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  };

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  return (
    <button
      type="button"
      title={title}
      className={`admin-hold-btn ${holding ? 'is-holding' : ''} ${className}`.trim()}
      onPointerDown={beginHold}
      onPointerUp={cancelHold}
      onPointerLeave={cancelHold}
      onPointerCancel={cancelHold}
      onKeyDown={(e) => {
        if ((e.key === ' ' || e.key === 'Enter') && !holding && !e.repeat) {
          beginHold(e);
        }
      }}
      onKeyUp={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          cancelHold();
        }
      }}
    >
      <span
        className="admin-hold-fill"
        aria-hidden="true"
        style={{ transform: `scaleX(${(progress / 100).toFixed(3)})` }}
      />
      <span className="admin-hold-label">{holding ? holdingText : idleContent}</span>
    </button>
  );
}
