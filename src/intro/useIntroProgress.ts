import { useEffect, useRef, useState, type RefObject } from 'react';
import { clamp01 } from './geo';

interface IntroProgressOptions {
  /** Disabled for reduced motion — the intro then renders statically. */
  enabled: boolean;
  /** Publish React state at ~11 fps; the WebGL scene reads the ref every frame. */
  publishMs?: number;
}

interface IntroProgress {
  progressRef: React.MutableRefObject<number>;
  displayProgress: number;
}

/**
 * Maps native scroll position through a tall section (Section 1) onto 0–1 and
 * damps the value. Native scrolling is never intercepted — this only reads it.
 */
export function useIntroProgress(
  sectionRef: RefObject<HTMLElement | null>,
  { enabled, publishMs = 90 }: IntroProgressOptions,
): IntroProgress {
  const progressRef = useRef(0);
  const [displayProgress, setDisplayProgress] = useState(0);

  useEffect(() => {
    if (!enabled) {
      progressRef.current = 0;
      setDisplayProgress(0);
      return;
    }

    let frame = 0;
    let target = 0;
    let smoothed = 0;
    let last = performance.now();
    let lastPublish = 0;

    const measure = () => {
      const element = sectionRef.current;
      if (!element) return;
      const rect = element.getBoundingClientRect();
      const scrollable = element.offsetHeight - window.innerHeight;
      if (scrollable <= 8) {
        target = 0;
        return;
      }
      target = clamp01(-rect.top / scrollable);
    };

    const loop = (now: number) => {
      frame = requestAnimationFrame(loop);
      const delta = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;

      // Frame-rate independent damping: 1 - e^(-k·dt)
      const factor = 1 - Math.exp(-9 * delta);
      smoothed += (target - smoothed) * factor;
      if (Math.abs(target - smoothed) < 0.0004) smoothed = target;

      progressRef.current = smoothed;

      if (now - lastPublish > publishMs) {
        lastPublish = now;
        setDisplayProgress(smoothed);
      }
    };

    measure();
    smoothed = target;
    progressRef.current = smoothed;
    setDisplayProgress(smoothed);

    window.addEventListener('scroll', measure, { passive: true });
    window.addEventListener('resize', measure);
    frame = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('scroll', measure);
      window.removeEventListener('resize', measure);
    };
  }, [enabled, sectionRef, publishMs]);

  return { progressRef, displayProgress };
}

/** IntersectionObserver helper used for the topic reveals and the dim backdrop. */
export function useInView<T extends HTMLElement>(
  ref: RefObject<T | null>,
  { threshold = 0.25, once = true }: { threshold?: number; once?: boolean } = {},
): boolean {
  const [inView, setInView] = useState(false);

  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (typeof IntersectionObserver === 'undefined') {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            setInView(true);
            if (once) observer.unobserve(entry.target);
          } else if (!once) {
            setInView(false);
          }
        });
      },
      { threshold, rootMargin: '0px 0px -10% 0px' },
    );

    observer.observe(element);
    return () => observer.disconnect();
  }, [ref, threshold, once]);

  return inView;
}

export function usePrefersReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    const listener = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener?.('change', listener);
    return () => query.removeEventListener?.('change', listener);
  }, []);

  return reduced;
}
