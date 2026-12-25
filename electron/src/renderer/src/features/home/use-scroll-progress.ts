import { useEffect, type RefObject } from 'react';

/**
 * 0 while the element's top sits at the viewport top, rising to 1 once the
 * element has scrolled a full height out of view. Pure so it can be tested.
 */
export function progressFromRect(top: number, height: number): number {
  if (!(height > 0)) return 0;
  return Math.min(1, Math.max(0, -top / height));
}

/**
 * Calls `onProgress` with the element's scroll progress on every scroll
 * (captured, so inner scroll containers count) and resize, at most once per
 * animation frame. `onProgress` should be stable (a ref-backed callback).
 */
export function useScrollProgress(
  ref: RefObject<HTMLElement | null>,
  onProgress: (progress: number) => void,
): void {
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = 0;
    const update = () => {
      frame = 0;
      const rect = el.getBoundingClientRect();
      onProgress(progressFromRect(rect.top, rect.height));
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    update();
    window.addEventListener('scroll', schedule, { passive: true, capture: true });
    window.addEventListener('resize', schedule);
    return () => {
      window.removeEventListener('scroll', schedule, { capture: true });
      window.removeEventListener('resize', schedule);
      if (frame) cancelAnimationFrame(frame);
    };
  }, [ref, onProgress]);
}
