import React, { useEffect, useRef, useState } from 'react';

function prefersReducedMotion() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/**
 * Scroll-triggered multi-line typewriter heading with zero layout shift.
 * Each line renders an invisible layout spacer and an overlaid animated output.
 */
export function TypewriterText({
  lines = [],
  delayPerChar = 52,
  lineGap = 180,
  className = '',
  as: Tag = 'h2',
  ariaLabel,
  startOnMount = false,
  ...rest
}) {
  const normalizedLines = lines.map((line) =>
    typeof line === 'string' ? { text: line, className: '' } : line
  );

  const rootRef = useRef(null);
  const [started, setStarted] = useState(startOnMount);
  const [typedLines, setTypedLines] = useState(() =>
    prefersReducedMotion() ? normalizedLines.map((l) => l.text) : normalizedLines.map(() => '')
  );
  const [activeLineIdx, setActiveLineIdx] = useState(-1);

  const linesKey = normalizedLines.map((l) => `${l.text}:${l.className || ''}`).join('|');

  useEffect(() => {
    if (prefersReducedMotion()) {
      setTypedLines(normalizedLines.map((l) => l.text));
      setActiveLineIdx(-1);
      setStarted(true);
      return undefined;
    }

    if (started) return undefined;

    const el = rootRef.current;
    if (!el) return undefined;

    const checkVisible = () => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92 && rect.bottom > 0) {
        setStarted(true);
        return true;
      }
      return false;
    };

    if (checkVisible()) return undefined;

    let observer;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            setStarted(true);
            observer.disconnect();
          }
        },
        { threshold: 0.12 }
      );
      observer.observe(el);
    }

    window.addEventListener('scroll', checkVisible, { passive: true });
    const safetyTimer = setTimeout(checkVisible, 350);

    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', checkVisible);
      clearTimeout(safetyTimer);
    };
  }, [started, linesKey]);

  useEffect(() => {
    if (!started || prefersReducedMotion()) return undefined;

    let cancelled = false;
    setTypedLines(normalizedLines.map(() => ''));

    const runTyping = async () => {
      for (let idx = 0; idx < normalizedLines.length; idx += 1) {
        if (cancelled) return;
        setActiveLineIdx(idx);
        const chars = Array.from(normalizedLines[idx].text);
        let built = '';

        for (let c = 0; c < chars.length; c += 1) {
          if (cancelled) return;
          built += chars[c];
          const snapshot = built;
          setTypedLines((prev) => {
            const next = [...prev];
            next[idx] = snapshot;
            return next;
          });
          await new Promise((r) => setTimeout(r, delayPerChar));
        }

        if (idx < normalizedLines.length - 1) {
          setActiveLineIdx(-1);
          await new Promise((r) => setTimeout(r, lineGap));
        }
      }
      if (!cancelled) {
        setActiveLineIdx(-1);
      }
    };

    runTyping();

    return () => {
      cancelled = true;
    };
  }, [started, linesKey, delayPerChar, lineGap]);

  const computedAria = ariaLabel || normalizedLines.map((l) => l.text).join(' ');

  return (
    <Tag ref={rootRef} className={className} aria-label={computedAria} {...rest}>
      {normalizedLines.map((line, idx) => (
        <span key={`${idx}-${line.text}`} className={`sw-typing-wrap ${line.className || ''}`.trim()}>
          <span className="sw-typing-spacer" aria-hidden="true">
            {line.text}
          </span>
          <span
            className={`sw-typing-output ${activeLineIdx === idx ? 'sw-typing-active' : ''}`.trim()}
            aria-hidden="true"
          >
            {typedLines[idx] || ''}
          </span>
        </span>
      ))}
    </Tag>
  );
}

/**
 * Eased integer count-up stat triggered when entering the viewport.
 */
export function CountUpNumber({
  target,
  suffix = '',
  prefix = '',
  locale = 'en-IN',
  duration = 1400,
  className = '',
}) {
  const numRef = useRef(null);
  const [display, setDisplay] = useState(() =>
    prefersReducedMotion() ? `${prefix}${Number(target).toLocaleString(locale)}${suffix}` : `${prefix}0`
  );
  const startedRef = useRef(false);

  useEffect(() => {
    const end = Number(target) || 0;
    if (prefersReducedMotion()) {
      setDisplay(`${prefix}${end.toLocaleString(locale)}${suffix}`);
      startedRef.current = true;
      return undefined;
    }

    const startCount = () => {
      if (startedRef.current) return;
      startedRef.current = true;
      let startTime = 0;
      let rafId = 0;

      const tick = (now) => {
        if (!startTime) startTime = now;
        const progress = Math.min((now - startTime) / duration, 1);
        const eased = 1 - Math.pow(1 - progress, 3);
        const value = Math.floor(end * eased);
        setDisplay(`${prefix}${value.toLocaleString(locale)}${suffix}`);
        if (progress < 1) {
          rafId = requestAnimationFrame(tick);
        }
      };

      rafId = requestAnimationFrame(tick);
      return () => cancelAnimationFrame(rafId);
    };

    const el = numRef.current;
    if (!el) return undefined;

    const checkInView = () => {
      const rect = el.getBoundingClientRect();
      if (rect.top < window.innerHeight * 0.92 && rect.bottom > 0) {
        startCount();
        return true;
      }
      return false;
    };

    if (checkInView()) return undefined;

    let observer;
    if ('IntersectionObserver' in window) {
      observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting)) {
            startCount();
            observer.disconnect();
          }
        },
        { threshold: 0.1 }
      );
      observer.observe(el);
    }

    window.addEventListener('scroll', checkInView, { passive: true });
    const timer = setTimeout(checkInView, 300);

    return () => {
      observer?.disconnect();
      window.removeEventListener('scroll', checkInView);
      clearTimeout(timer);
    };
  }, [target, suffix, prefix, locale, duration]);

  return (
    <span ref={numRef} className={className}>
      {display}
    </span>
  );
}

/**
 * Observes `.sw-reveal` descendants inside containerRef and applies `.visible` on scroll.
 */
export function useScrollReveal(containerRef, deps = []) {
  useEffect(() => {
    const root = containerRef?.current || document;
    const nodes = Array.from(root.querySelectorAll('.sw-reveal'));
    if (!nodes.length) return undefined;

    if (prefersReducedMotion() || !('IntersectionObserver' in window)) {
      nodes.forEach((node) => node.classList.add('visible'));
      return undefined;
    }

    const revealVisibleInViewport = () => {
      nodes.forEach((node) => {
        if (node.classList.contains('visible')) return;
        const rect = node.getBoundingClientRect();
        if (rect.top < window.innerHeight * 0.96 && rect.bottom >= -40) {
          node.classList.add('visible');
        }
      });
    };

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add('visible');
            observer.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.08, rootMargin: '0px 0px -24px 0px' }
    );

    nodes.forEach((node) => {
      if (!node.classList.contains('visible')) {
        observer.observe(node);
      }
    });

    revealVisibleInViewport();
    const sweep1 = setTimeout(revealVisibleInViewport, 220);
    const sweep2 = setTimeout(() => {
      // Fallback: ensure already scrolled past or compact content is never stuck hidden
      nodes.forEach((node) => {
        const rect = node.getBoundingClientRect();
        if (rect.top < window.innerHeight + 120) {
          node.classList.add('visible');
        }
      });
    }, 650);

    return () => {
      observer.disconnect();
      clearTimeout(sweep1);
      clearTimeout(sweep2);
    };
  }, deps);
}

/**
 * 3. Tab pill glide: tracks the active child tab and returns positioned indicator style.
 */
export function useGlidingIndicator(containerRef, activeSelector = '.active', deps = []) {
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

    const rafId = requestAnimationFrame(update);
    window.addEventListener('resize', update);

    let ro;
    if (typeof ResizeObserver !== 'undefined' && containerRef?.current) {
      ro = new ResizeObserver(update);
      ro.observe(containerRef.current);
    }

    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('resize', update);
      ro?.disconnect();
    };
  }, deps);

  return {
    transform: `translate3d(${indicator.left}px, ${indicator.top}px, 0)`,
    width: `${indicator.width}px`,
    height: `${indicator.height}px`,
    opacity: indicator.visible ? 1 : 0,
  };
}

/**
 * 5. Origin-aware menu helper: computes click origin coordinates for scale transitions.
 */
export function getClickOriginStyle(event, fallbackOrigin = '92% 28px') {
  if (!event || typeof window === 'undefined') {
    return { '--origin-x': fallbackOrigin, transformOrigin: fallbackOrigin };
  }
  const rect = event.currentTarget?.getBoundingClientRect?.();
  const x = rect ? Math.round(rect.left + rect.width / 2) : Math.round(event.clientX || window.innerWidth - 36);
  const y = rect ? Math.round(rect.top + rect.height / 2) : Math.round(event.clientY || 32);
  const origin = `${x}px ${y}px`;
  return {
    '--menu-origin-x': `${x}px`,
    '--menu-origin-y': `${y}px`,
    transformOrigin: origin,
  };
}

function canUseFinePointer() {
  if (typeof window === 'undefined' || !window.matchMedia) return false;
  if (prefersReducedMotion()) return false;
  return window.matchMedia('(hover: hover) and (pointer: fine)').matches;
}

/**
 * 6. Magnetic button: smoothly pulls CTA toward pointer on desktop hover.
 */
export function MagneticButton({
  children,
  strength = 0.26,
  maxOffset = 8,
  className = '',
  style,
  as: Tag = 'button',
  ...rest
}) {
  const btnRef = useRef(null);

  const handleMouseMove = (e) => {
    if (!canUseFinePointer() || rest.disabled) return;
    const el = btnRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const relX = e.clientX - (rect.left + rect.width / 2);
    const relY = e.clientY - (rect.top + rect.height / 2);
    const dx = Math.max(-maxOffset, Math.min(maxOffset, relX * strength));
    const dy = Math.max(-maxOffset * 0.75, Math.min(maxOffset * 0.75, relY * strength));
    el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0)`;
  };

  const handleMouseLeave = () => {
    const el = btnRef.current;
    if (!el) return;
    el.style.transform = 'translate3d(0px, 0px, 0)';
  };

  return (
    <Tag
      ref={btnRef}
      className={`sw-magnetic-btn ${className}`.trim()}
      style={style}
      onMouseMove={handleMouseMove}
      onMouseLeave={handleMouseLeave}
      {...rest}
    >
      {children}
    </Tag>
  );
}

/**
 * 7. Button to progress: morphs cleanly into a glowing progress bar pill while async work runs.
 */
export function ProgressActionButton({
  loading = false,
  success = false,
  loadingText = 'Processing...',
  successText = 'Confirmed!',
  children,
  className = '',
  disabled = false,
  type = 'button',
  ...rest
}) {
  const stateClass = success ? 'is-success' : loading ? 'is-loading' : 'is-idle';
  return (
    <button
      type={type}
      disabled={disabled || loading}
      className={`sw-progress-btn ${stateClass} ${className}`.trim()}
      {...rest}
    >
      <span className="sw-progress-btn-track" aria-hidden="true" />
      <span className="sw-progress-btn-content">
        {loading && <span className="sw-progress-spinner" aria-hidden="true" />}
        {loading ? loadingText : success ? `✓ ${successText}` : children}
      </span>
    </button>
  );
}

/**
 * 8. Velocity tilt: applies smooth pointer-velocity + position 3D tilt without React re-renders.
 */
export function useVelocityTilt({ maxDeg = 6, scale = 1.012, baseTransform = '' } = {}) {
  const cardRef = useRef(null);
  const lastRef = useRef({ x: 0, y: 0, t: 0 });
  const rafRef = useRef(0);

  const onMouseMove = (e) => {
    if (!canUseFinePointer()) return;
    const el = cardRef.current;
    if (!el) return;

    const clientX = e.clientX;
    const clientY = e.clientY;
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(() => {
      const target = cardRef.current;
      if (!target) return;
      const rect = target.getBoundingClientRect();
      const now = performance.now();
      const nx = ((clientX - rect.left) / Math.max(1, rect.width) - 0.5) * 2;
      const ny = ((clientY - rect.top) / Math.max(1, rect.height) - 0.5) * 2;

      const dt = Math.max(12, now - (lastRef.current.t || now));
      const vx = lastRef.current.t ? (clientX - lastRef.current.x) / dt : 0;
      const vy = lastRef.current.t ? (clientY - lastRef.current.y) / dt : 0;
      lastRef.current = { x: clientX, y: clientY, t: now };

      const rotY = Math.max(-maxDeg, Math.min(maxDeg, nx * (maxDeg * 0.6) + vx * 1.8));
      const rotX = Math.max(-maxDeg, Math.min(maxDeg, -ny * (maxDeg * 0.6) - vy * 1.8));

      target.style.transition = 'transform 70ms linear, box-shadow 0.25s ease';
      target.style.transform = `${baseTransform ? `${baseTransform} ` : ''}perspective(900px) rotateX(${rotX.toFixed(2)}deg) rotateY(${rotY.toFixed(2)}deg) scale3d(${scale}, ${scale}, 1)`;
      target.style.setProperty('--tilt-glare-x', `${Math.round((nx * 0.5 + 0.5) * 100)}%`);
      target.style.setProperty('--tilt-glare-y', `${Math.round((ny * 0.5 + 0.5) * 100)}%`);
    });
  };

  const onMouseLeave = () => {
    cancelAnimationFrame(rafRef.current);
    lastRef.current = { x: 0, y: 0, t: 0 };
    if (cardRef.current) {
      cardRef.current.style.transition = '';
      cardRef.current.style.transform = '';
    }
  };

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  return { ref: cardRef, onMouseMove, onMouseLeave };
}

/**
 * 9. Hold to confirm: press & hold for durationMs to trigger critical/destructive actions safely.
 */
export function HoldToConfirmButton({
  onConfirm,
  durationMs = 950,
  idleText = 'Hold to Clear',
  holdingText = 'Keep Holding...',
  doneText = 'Done!',
  className = '',
  disabled = false,
  title = 'Press and hold to confirm',
}) {
  const [progress, setProgress] = useState(0);
  const [holding, setHolding] = useState(false);
  const [done, setDone] = useState(false);
  const rafRef = useRef(0);
  const startRef = useRef(0);

  const cancelHold = () => {
    cancelAnimationFrame(rafRef.current);
    setHolding(false);
    setProgress(0);
  };

  const beginHold = (e) => {
    if (disabled || done) return;
    if (e?.button !== undefined && e.button !== 0) return;
    e?.preventDefault?.();
    setHolding(true);
    startRef.current = performance.now();

    const step = (now) => {
      const pct = Math.min(100, ((now - startRef.current) / durationMs) * 100);
      setProgress(pct);
      if (pct >= 100) {
        setHolding(false);
        setDone(true);
        if (typeof navigator !== 'undefined' && navigator.vibrate) {
          navigator.vibrate(14);
        }
        onConfirm?.();
        setTimeout(() => {
          setDone(false);
          setProgress(0);
        }, 700);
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
      disabled={disabled}
      className={`sw-hold-btn ${holding ? 'is-holding' : ''} ${done ? 'is-done' : ''} ${className}`.trim()}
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
        className="sw-hold-fill"
        aria-hidden="true"
        style={{ transform: `scaleX(${(progress / 100).toFixed(3)})` }}
      />
      <span className="sw-hold-label">
        {done ? doneText : holding ? holdingText : idleText}
      </span>
    </button>
  );
}

/**
 * 10. Liquid heart: interactive SVG heart with rising wave fill + particle burst.
 */
let heartUidCounter = 0;

export function LiquidHeartButton({
  liked = false,
  onToggle,
  size = 20,
  className = '',
  ariaLabel = 'Save to favourites',
  title = 'Save to favourites',
}) {
  const [clipId] = useState(() => {
    heartUidCounter += 1;
    return `sw-heart-clip-${heartUidCounter}`;
  });
  const [bursting, setBursting] = useState(false);

  const handleClick = (e) => {
    e.stopPropagation();
    const nextLiked = !liked;
    if (nextLiked) {
      setBursting(true);
      setTimeout(() => setBursting(false), 620);
    }
    onToggle?.(nextLiked, e);
  };

  return (
    <button
      type="button"
      aria-label={ariaLabel}
      aria-pressed={liked}
      title={title}
      onClick={handleClick}
      className={`sw-liquid-heart-btn ${liked ? 'is-liked' : ''} ${bursting ? 'is-bursting' : ''} ${className}`.trim()}
    >
      <span className="sw-heart-burst" aria-hidden="true">
        <i /><i /><i /><i /><i /><i />
      </span>
      <svg
        width={size}
        height={size}
        viewBox="0 0 24 24"
        className="sw-liquid-heart-svg"
        aria-hidden="true"
      >
        <defs>
          <clipPath id={clipId}>
            <path d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z" />
          </clipPath>
        </defs>
        <g clipPath={`url(#${clipId})`}>
          <path
            className="sw-heart-liquid-wave"
            d="M -24 6 Q -18 3 -12 6 T 0 6 T 12 6 T 24 6 T 36 6 V 28 H -24 Z"
          />
        </g>
        <path
          className="sw-heart-outline"
          d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
        />
      </svg>
    </button>
  );
}
