import {
  useCallback,
  useEffect,
  useRef,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

/* Extra landing effects. Each one is decorative, pointer- or scroll-driven, and
   switched off under prefers-reduced-motion. None adds copy: labels come from
   existing app strings. */

const reduceMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;
const finePointer = () => window.matchMedia?.('(pointer: fine)').matches ?? false;

/**
 * Magnetic element: the element is pulled a fraction of the way toward the
 * pointer (--mx / --my), and springs back on leave. CSS applies the transform.
 */
export function useMagnetic<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const onMove = useCallback((event: ReactPointerEvent<T>) => {
    const el = ref.current;
    if (!el || reduceMotion() || !finePointer()) return;
    const rect = el.getBoundingClientRect();
    const dx = event.clientX - (rect.left + rect.width / 2);
    const dy = event.clientY - (rect.top + rect.height / 2);
    el.style.setProperty('--mx', `${(dx * 0.28).toFixed(1)}px`);
    el.style.setProperty('--my', `${(dy * 0.35).toFixed(1)}px`);
  }, []);
  const onLeave = useCallback(() => {
    ref.current?.style.setProperty('--mx', '0px');
    ref.current?.style.setProperty('--my', '0px');
  }, []);
  return { ref, onMove, onLeave };
}

export function MagneticLink({
  to,
  className,
  children,
}: {
  to: string;
  className: string;
  children: ReactNode;
}) {
  const magnetic = useMagnetic<HTMLAnchorElement>();
  return (
    <Link
      ref={magnetic.ref}
      to={to}
      className={className}
      onPointerMove={magnetic.onMove}
      onPointerLeave={magnetic.onLeave}
    >
      {children}
    </Link>
  );
}

const TRAIL_DOTS = 9;

/**
 * Cursor trail: a short chain of dots that follows the pointer with easing.
 * The loop runs only while the pointer is moving and stops once the dots
 * settle, so an idle page does no work. Fine pointers only.
 */
export function CursorTrail({ rootRef }: { rootRef: { current: HTMLElement | null } }) {
  const dotRefs = useRef<(HTMLSpanElement | null)[]>([]);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || reduceMotion() || !finePointer()) return;
    const pos = Array.from({ length: TRAIL_DOTS }, () => ({ x: 0, y: 0 }));
    let target = { x: 0, y: 0 };
    let raf = 0;
    let fade = 0;

    const step = () => {
      raf = 0;
      let leadX = target.x;
      let leadY = target.y;
      let moving = 0;
      pos.forEach((p, i) => {
        const dx = (leadX - p.x) * 0.36;
        const dy = (leadY - p.y) * 0.36;
        p.x += dx;
        p.y += dy;
        moving += Math.abs(dx) + Math.abs(dy);
        leadX = p.x;
        leadY = p.y;
        const el = dotRefs.current[i];
        if (el) {
          el.style.transform = `translate3d(${p.x}px, ${p.y}px, 0) scale(${(1 - (i / TRAIL_DOTS) * 0.75).toFixed(3)})`;
          el.style.opacity = String(Math.max(0, 0.75 - (i / TRAIL_DOTS) * 0.7) * fade);
        }
      });
      // Keep easing while the dots are still converging or the pointer is shown.
      if (moving > 0.05 || fade > 0) raf = requestAnimationFrame(step);
    };

    const onMove = (event: PointerEvent) => {
      const rect = root.getBoundingClientRect();
      target = { x: event.clientX - rect.left, y: event.clientY - rect.top };
      fade = 1;
      if (!raf) raf = requestAnimationFrame(step);
    };
    const onLeave = () => {
      fade = 0;
      if (!raf) raf = requestAnimationFrame(step);
    };
    root.addEventListener('pointermove', onMove, { passive: true });
    root.addEventListener('pointerleave', onLeave);
    return () => {
      root.removeEventListener('pointermove', onMove);
      root.removeEventListener('pointerleave', onLeave);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [rootRef]);

  return (
    <div className="landing-trail" aria-hidden="true">
      {Array.from({ length: TRAIL_DOTS }, (_, i) => (
        <span
          key={i}
          ref={(node) => {
            dotRefs.current[i] = node;
          }}
          className="landing-trail-dot"
        />
      ))}
    </div>
  );
}

const CHAIN = [
  { key: 'nav.clone', to: '/clone' },
  { key: 'nav.design', to: '/design' },
  { key: 'nav.dub', to: '/dub' },
  { key: 'nav.transcribe', to: '/transcriptions' },
] as const;

/**
 * Signal chain (decorative: the same destinations are already linked above, so
 * it is hidden from assistive tech and the tab order): four connected nodes with a light pulse travelling along each
 * connector. The pulses are staggered CSS animations, so there is no JS cost.
 */
export function SignalChain() {
  const { t } = useTranslation();
  return (
    <div className="landing-chain" aria-hidden="true">
      {CHAIN.map((node, i) => (
        <div key={node.to} className="landing-chain-step">
          <Link
            to={node.to}
            tabIndex={-1}
            className="landing-node"
            style={{ '--i': i } as CSSProperties}
          >
            <span className="landing-node-dot" aria-hidden="true" />
            <span>{t(node.key)}</span>
          </Link>
          {i < CHAIN.length - 1 && (
            <span
              className="landing-connector"
              aria-hidden="true"
              style={{ '--i': i } as CSSProperties}
            >
              <i />
            </span>
          )}
        </div>
      ))}
    </div>
  );
}

/**
 * Circular reading-progress ring, fed by the stories' scroll progress through a
 * CSS variable. pathLength=1 makes the dash math independent of the radius.
 */
export function ProgressRing() {
  return (
    <svg className="landing-ring" viewBox="0 0 48 48" aria-hidden="true">
      <circle className="landing-ring-track" cx="24" cy="24" r="20" pathLength="1" />
      <circle className="landing-ring-fill" cx="24" cy="24" r="20" pathLength="1" />
    </svg>
  );
}

/** Splits text into words that fade in one after another. */
export function WordReveal({ text, className }: { text: string; className?: string }) {
  return (
    <p className={className}>
      {text.split(' ').map((word, i) => (
        <span key={`${i}-${word}`}>
          <span className="landing-word" style={{ '--w': i } as CSSProperties}>
            {word}
          </span>{' '}
        </span>
      ))}
    </p>
  );
}

/** Background blobs that drift slowly behind the content. */
export function AmbientBlobs() {
  return (
    <div className="landing-blobs" aria-hidden="true">
      <span className="landing-blob landing-blob--a" />
      <span className="landing-blob landing-blob--b" />
      <span className="landing-blob landing-blob--c" />
    </div>
  );
}

/** Equaliser bars under the lede: decorative, animated in CSS with staggered delays. */
export function WaveBars({ count = 24 }: { count?: number }) {
  return (
    <div className="landing-wavebars" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} style={{ '--i': i } as CSSProperties} />
      ))}
    </div>
  );
}

/** Small shapes that drift at different depths as the stories scroll past. */
export function FloatingGlyphs() {
  return (
    <div className="landing-glyphs" aria-hidden="true">
      {Array.from({ length: 8 }, (_, i) => (
        <span
          key={i}
          className={`landing-glyph landing-glyph--${i % 4}`}
          style={{ '--i': i, '--depth': (i % 4) + 1 } as CSSProperties}
        />
      ))}
    </div>
  );
}

/** Wave divider between the hero and the content, looping sideways. */
export function WaveDivider() {
  return (
    <svg
      className="landing-wave"
      viewBox="0 0 1440 80"
      preserveAspectRatio="none"
      aria-hidden="true"
    >
      <path d="M0 40 C 180 0, 360 80, 540 40 S 900 0, 1080 40 S 1350 80, 1440 40 L1440 80 L0 80 Z" />
      <path
        className="landing-wave-2"
        d="M0 50 C 200 90, 380 10, 600 50 S 960 90, 1200 50 S 1380 20, 1440 50 L1440 80 L0 80 Z"
      />
    </svg>
  );
}
