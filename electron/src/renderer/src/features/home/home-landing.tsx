import {
  useCallback,
  useRef,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
  type ReactNode,
} from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { HeroScene } from './hero-scene';
import { useReveal } from './scroll-reveal';
import { useScrollProgress } from './use-scroll-progress';
import {
  AmbientBlobs,
  FloatingGlyphs,
  MagneticLink,
  WaveBars,
  WaveDivider,
  CursorTrail,
  ProgressRing,
  SignalChain,
  WordReveal,
} from './landing-effects';
import './home-landing.css';

type StoryId = 'clone' | 'design' | 'dub';

const STORIES: ReadonlyArray<{ id: StoryId; to: string; accent: 'violet' | 'cyan' | 'amber' }> = [
  { id: 'clone', to: '/clone', accent: 'violet' },
  { id: 'design', to: '/design', accent: 'cyan' },
  { id: 'dub', to: '/dub', accent: 'amber' },
];

/** Existing app strings, so the capability strip needs no new translations. */
const CAPABILITIES = [
  { key: 'nav.clone', to: '/clone' },
  { key: 'nav.design', to: '/design' },
  { key: 'nav.dub', to: '/dub' },
  { key: 'nav.transcribe', to: '/transcriptions' },
  { key: 'nav.stories', to: '/stories' },
] as const;

/**
 * Pointer tilt for a story card: writes --tilt-x / --tilt-y (degrees) so CSS
 * does the 3D transform. Resets on leave; skipped for reduced motion.
 */
function useTilt() {
  const ref = useRef<HTMLElement>(null);
  const onMove = useCallback((event: ReactPointerEvent<HTMLElement>) => {
    const el = ref.current;
    if (!el || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    const rect = el.getBoundingClientRect();
    const px = (event.clientX - rect.left) / Math.max(1, rect.width) - 0.5;
    const py = (event.clientY - rect.top) / Math.max(1, rect.height) - 0.5;
    el.style.setProperty('--tilt-x', `${(-py * 10).toFixed(2)}deg`);
    el.style.setProperty('--tilt-y', `${(px * 12).toFixed(2)}deg`);
    el.style.setProperty('--glow-x', `${event.clientX - rect.left}px`);
    el.style.setProperty('--glow-y', `${event.clientY - rect.top}px`);
  }, []);
  const onLeave = useCallback(() => {
    const el = ref.current;
    el?.style.setProperty('--tilt-x', '0deg');
    el?.style.setProperty('--tilt-y', '0deg');
  }, []);
  return { ref, onMove, onLeave };
}

function Story({
  index,
  id,
  to,
  accent,
}: {
  index: number;
  id: StoryId;
  to: string;
  accent: string;
}) {
  const { t } = useTranslation();
  const [revealRef, visible] = useReveal<HTMLElement>();
  const tilt = useTilt();
  const setRef = useCallback(
    (node: HTMLElement | null) => {
      (revealRef as { current: HTMLElement | null }).current = node;
      (tilt.ref as { current: HTMLElement | null }).current = node;
    },
    [revealRef, tilt.ref],
  );
  return (
    <section
      ref={setRef}
      className={`landing-story landing-story--${accent}${visible ? ' is-visible' : ''}`}
      style={{ '--stagger': index } as CSSProperties}
      onPointerMove={tilt.onMove}
      onPointerLeave={tilt.onLeave}
      aria-labelledby={`landing-story-${id}`}
    >
      <div className="landing-story-orb" aria-hidden="true" />
      <span className="landing-story-number" aria-hidden="true">
        {String(index + 1).padStart(2, '0')}
      </span>
      <h2 id={`landing-story-${id}`}>{t(`landing.stories.${id}.title`)}</h2>
      <p>{t(`landing.stories.${id}.body`)}</p>
      <MagneticLink to={to} className="landing-story-link">
        {t(`landing.stories.${id}.cta`)}
      </MagneticLink>
    </section>
  );
}

/** Feature grid: existing nav strings, each with its own CSS 3D object. */
const FEATURES = [
  { key: 'nav.gallery', to: '/gallery', shape: 'cube', accent: 'violet' },
  { key: 'nav.batch_dub', to: '/batch', shape: 'orbit', accent: 'cyan' },
  { key: 'nav.persona', to: '/personas', shape: 'sphere', accent: 'amber' },
  { key: 'nav.api_activity', to: '/api-activity', shape: 'stack', accent: 'rose' },
] as const;

function Feature({
  index,
  label,
  to,
  shape,
  accent,
}: {
  index: number;
  label: string;
  to: string;
  shape: string;
  accent: string;
}) {
  const [revealRef, visible] = useReveal<HTMLAnchorElement>();
  const tilt = useTilt();
  const setRef = useCallback(
    (node: HTMLAnchorElement | null) => {
      (revealRef as { current: HTMLElement | null }).current = node;
      (tilt.ref as { current: HTMLElement | null }).current = node;
    },
    [revealRef, tilt.ref],
  );
  return (
    <Link
      ref={setRef}
      to={to}
      className={`landing-feature landing-story--${accent}${visible ? ' is-visible' : ''}`}
      style={{ '--stagger': index } as CSSProperties}
      onPointerMove={tilt.onMove}
      onPointerLeave={tilt.onLeave}
    >
      <span className={`landing-obj landing-obj--${shape}`} aria-hidden="true">
        {shape === 'cube' ? (
          <>
            <i />
            <i />
            <i />
            <i />
            <i />
            <i />
          </>
        ) : shape === 'stack' ? (
          <>
            <i />
            <i />
            <i />
            <i />
          </>
        ) : shape === 'orbit' ? (
          <>
            <i />
            <i />
            <i />
          </>
        ) : null}
      </span>
      <span className="landing-feature-label">{label}</span>
    </Link>
  );
}

/** Closing band: fades and scales in once it is on screen. */
function FinaleReveal({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  const [ref, visible] = useReveal<HTMLElement>();
  return (
    <section
      ref={ref}
      className={`landing-finale${visible ? ' is-visible' : ''}`}
      aria-label={t('landing.title')}
    >
      {children}
    </section>
  );
}

/**
 * Landing section at the top of Home: a 3D hero driven by pointer and scroll,
 * a reading-progress bar, tilt-on-hover feature stories, a capability strip
 * that slides with the stories, and a closing call to action. Everything sits
 * inside the app shell, so the sidebar stays available on every screen.
 */
export function HomeLanding() {
  const { t } = useTranslation();
  const rootRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const storiesRef = useRef<HTMLDivElement>(null);
  const progressRef = useRef(0);

  const onHeroProgress = useCallback((progress: number) => {
    progressRef.current = progress;
    heroRef.current?.style.setProperty('--landing-progress', progress.toFixed(3));
  }, []);
  const onSpotlight = useCallback((event: ReactPointerEvent<HTMLDivElement>) => {
    const el = rootRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    el.style.setProperty('--spot-x', `${event.clientX - rect.left}px`);
    el.style.setProperty('--spot-y', `${event.clientY - rect.top}px`);
    el.style.setProperty(
      '--pointer-x',
      ((event.clientX - rect.left) / Math.max(1, rect.width) - 0.5).toFixed(3),
    );
    el.style.setProperty(
      '--pointer-y',
      ((event.clientY - rect.top) / Math.max(1, rect.height) - 0.5).toFixed(3),
    );
  }, []);
  const onStoriesProgress = useCallback((progress: number) => {
    rootRef.current?.style.setProperty('--stories-progress', progress.toFixed(3));
  }, []);
  useScrollProgress(heroRef, onHeroProgress);
  useScrollProgress(storiesRef, onStoriesProgress);

  return (
    <div ref={rootRef} className="landing" onPointerMove={onSpotlight}>
      <div className="landing-spotlight" aria-hidden="true" />
      <div className="landing-reading-progress" aria-hidden="true" />
      <AmbientBlobs />
      <FloatingGlyphs />
      <CursorTrail rootRef={rootRef} />
      <ProgressRing />
      <header ref={heroRef} className="landing-hero">
        <HeroScene progressRef={progressRef} />
        <div className="landing-hero-copy">
          <p className="landing-eyebrow">{t('landing.eyebrow')}</p>
          <h1>{t('landing.title')}</h1>
          <WordReveal text={t('landing.lede')} className="landing-lede" />
          <WaveBars />
          <div className="landing-ctas">
            <MagneticLink to="/clone" className="landing-cta-primary">
              {t('landing.ctaPrimary')}
            </MagneticLink>
            <MagneticLink to="/design" className="landing-cta-secondary">
              {t('landing.ctaSecondary')}
            </MagneticLink>
          </div>
          <ul className="landing-badges" aria-label={t('landing.badgesLabel')}>
            <li>{t('landing.badgeNoKey')}</li>
            <li>{t('landing.badgeLocal')}</li>
            <li>{t('landing.badgeLicence')}</li>
          </ul>
        </div>
        <a
          className="landing-scroll-hint"
          href="#landing-stories"
          onClick={(event) => {
            const target = document.getElementById('landing-stories');
            if (!target || window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
            event.preventDefault();
            target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }}
        >
          {t('landing.scrollHint')}
        </a>
      </header>

      <WaveDivider />

      <div className="landing-capabilities" aria-hidden="true">
        <div className="landing-capabilities-track">
          {[...CAPABILITIES, ...CAPABILITIES].map((item, i) => (
            <Link key={`${item.to}-${i}`} to={item.to} tabIndex={-1} className="landing-chip">
              {t(item.key)}
            </Link>
          ))}
        </div>
      </div>

      <section className="landing-features">
        {FEATURES.map((feature, index) => (
          <Feature
            key={feature.to}
            index={index}
            label={t(feature.key)}
            to={feature.to}
            shape={feature.shape}
            accent={feature.accent}
          />
        ))}
      </section>

      <SignalChain />

      <div id="landing-stories" ref={storiesRef} className="landing-stories">
        {STORIES.map((story, index) => (
          <Story key={story.id} index={index} id={story.id} to={story.to} accent={story.accent} />
        ))}
      </div>

      <FinaleReveal>
        <h2>{t('landing.title')}</h2>
        <div className="landing-ctas">
          <MagneticLink to="/clone" className="landing-cta-primary">
            {t('landing.ctaPrimary')}
          </MagneticLink>
          <MagneticLink to="/design" className="landing-cta-secondary">
            {t('landing.ctaSecondary')}
          </MagneticLink>
        </div>
      </FinaleReveal>
    </div>
  );
}
