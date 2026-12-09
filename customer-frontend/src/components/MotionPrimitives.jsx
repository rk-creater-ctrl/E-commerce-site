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
