import { useCallback, useRef } from 'react';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { HeroScene } from './hero-scene';
import { useReveal } from './scroll-reveal';
import { useScrollProgress } from './use-scroll-progress';
import './home-landing.css';

const STORIES = [
  { id: 'clone', to: '/clone' },
  { id: 'design', to: '/design' },
  { id: 'dub', to: '/dub' },
] as const;

function Story({ index, id, to }: { index: number; id: (typeof STORIES)[number]['id']; to: string }) {
  const { t } = useTranslation();
  const [ref, visible] = useReveal<HTMLElement>();
  return (
    <section
      ref={ref}
      className={`landing-story${visible ? ' is-visible' : ''}`}
      aria-labelledby={`landing-story-${id}`}
    >
      <span className="landing-story-number" aria-hidden="true">
        {String(index + 1).padStart(2, '0')}
      </span>
      <h2 id={`landing-story-${id}`}>{t(`landing.stories.${id}.title`)}</h2>
      <p>{t(`landing.stories.${id}.body`)}</p>
      <Link to={to} className="landing-story-link">
        {t(`landing.stories.${id}.cta`)}
      </Link>
    </section>
  );
}

/**
 * Landing section at the top of Home: a 3D hero driven by pointer and scroll,
 * then scroll-revealed feature stories. Everything sits inside the app shell,
 * so the sidebar stays available on every screen.
 */
export function HomeLanding() {
  const { t } = useTranslation();
  const heroRef = useRef<HTMLElement>(null);
  const progressRef = useRef(0);
  const onProgress = useCallback((progress: number) => {
    progressRef.current = progress;
    heroRef.current?.style.setProperty('--landing-progress', progress.toFixed(3));
  }, []);
  useScrollProgress(heroRef, onProgress);

  return (
    <div className="landing">
      <header ref={heroRef} className="landing-hero">
        <HeroScene progressRef={progressRef} />
        <div className="landing-hero-copy">
          <p className="landing-eyebrow">{t('landing.eyebrow')}</p>
          <h1>{t('landing.title')}</h1>
          <p className="landing-lede">{t('landing.lede')}</p>
          <div className="landing-ctas">
            <Link to="/clone" className="landing-cta-primary">
              {t('landing.ctaPrimary')}
            </Link>
            <Link to="/design" className="landing-cta-secondary">
              {t('landing.ctaSecondary')}
            </Link>
          </div>
          <ul className="landing-badges" aria-label={t('landing.badgesLabel')}>
            <li>{t('landing.badgeNoKey')}</li>
            <li>{t('landing.badgeLocal')}</li>
            <li>{t('landing.badgeLicence')}</li>
          </ul>
        </div>
        <a className="landing-scroll-hint" href="#landing-stories">
          {t('landing.scrollHint')}
        </a>
      </header>
      <div id="landing-stories" className="landing-stories">
        {STORIES.map((story, index) => (
          <Story key={story.id} index={index} id={story.id} to={story.to} />
        ))}
      </div>
    </div>
  );
}
