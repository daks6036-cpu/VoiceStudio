import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';

vi.mock('@tanstack/react-router', () => ({
  Link: ({ to, children, ...props }: { to: string; children: ReactNode }) => (
    <a href={to} {...props}>
      {children}
    </a>
  ),
}));
vi.mock('react-i18next', () => ({
  useTranslation: () => ({ t: (key: string) => key, i18n: { language: 'en' } }),
}));

import { HomeLanding } from './home-landing';
import { progressFromRect } from './use-scroll-progress';
import { wave } from './hero-scene';

afterEach(() => cleanup());

it('renders the hero, three feature stories and the closing call to action', () => {
  render(<HomeLanding />);
  expect(screen.getByRole('heading', { level: 1, name: 'landing.title' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'landing.stories.clone.title' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'landing.stories.design.title' })).toBeInTheDocument();
  expect(screen.getByRole('heading', { name: 'landing.stories.dub.title' })).toBeInTheDocument();
  expect(screen.getByRole('region', { name: 'landing.title' })).toBeInTheDocument();
});

it('links the stories and CTAs to their workspaces', () => {
  const { container } = render(<HomeLanding />);
  const hrefs = Array.from(container.querySelectorAll('a[href]')).map((a) =>
    a.getAttribute('href'),
  );
  expect(hrefs).toContain('/clone');
  expect(hrefs).toContain('/design');
  expect(hrefs).toContain('/dub');
});

it('keeps the capability strip out of the accessibility tree', () => {
  const { container } = render(<HomeLanding />);
  const strip = container.querySelector('.landing-capabilities');
  expect(strip).toHaveAttribute('aria-hidden', 'true');
  // Duplicated for a seamless loop, so each chip appears twice.
  expect(strip?.querySelectorAll('.landing-chip')).toHaveLength(10);
  expect(
    Array.from(strip?.querySelectorAll('.landing-chip') ?? []).every(
      (c) => c.getAttribute('tabindex') === '-1',
    ),
  ).toBe(true);
});

it('tilts a story card toward the pointer and resets on leave', () => {
  const { container } = render(<HomeLanding />);
  const card = container.querySelector('.landing-story') as HTMLElement;
  fireEvent.pointerMove(card, { clientX: 10_000, clientY: 10_000 });
  expect(card.style.getPropertyValue('--tilt-y')).not.toBe('0deg');
  fireEvent.pointerLeave(card);
  expect(card.style.getPropertyValue('--tilt-x')).toBe('0deg');
  expect(card.style.getPropertyValue('--tilt-y')).toBe('0deg');
});

it('clamps scroll progress to 0..1', () => {
  expect(progressFromRect(0, 500)).toBe(0);
  expect(progressFromRect(-250, 500)).toBe(0.5);
  expect(progressFromRect(-9_000, 500)).toBe(1);
  expect(progressFromRect(100, 500)).toBe(0);
  expect(progressFromRect(-10, 0)).toBe(0);
});

it('keeps the shell displacement bounded so the core never explodes', () => {
  for (let i = 0; i < 200; i++) {
    const v = wave(Math.sin(i) * 2, Math.cos(i) * 2, Math.sin(i * 0.3) * 2, i * 0.05);
    expect(Math.abs(v)).toBeLessThanOrEqual(1);
  }
});

it('renders four feature cards, each with a decorative 3D object hidden from assistive tech', () => {
  const { container } = render(<HomeLanding />);
  const cards = container.querySelectorAll('.landing-features .landing-feature');
  expect(cards).toHaveLength(4);
  cards.forEach((card) => {
    expect(card.getAttribute('href')).toMatch(/^\//);
    expect(card.querySelector('.landing-obj')).toHaveAttribute('aria-hidden', 'true');
  });
  const shapes = Array.from(container.querySelectorAll('.landing-obj')).map((el) =>
    Array.from(el.classList).find((c) => c.startsWith('landing-obj--')),
  );
  expect(new Set(shapes).size).toBe(4);
});

it('moves the cursor spotlight with the pointer', () => {
  const { container } = render(<HomeLanding />);
  const root = container.querySelector('.landing') as HTMLElement;
  fireEvent.pointerMove(root, { clientX: 120, clientY: 80 });
  expect(root.style.getPropertyValue('--spot-x')).toMatch(/px$/);
  expect(root.style.getPropertyValue('--spot-y')).toMatch(/px$/);
});

it('adds the signal chain, progress ring, trail and ambient layers', () => {
  const { container } = render(<HomeLanding />);
  const nodes = container.querySelectorAll('.landing-chain .landing-node');
  expect(nodes).toHaveLength(4);
  expect(container.querySelectorAll('.landing-connector')).toHaveLength(3);
  expect(container.querySelector('.landing-ring')).toHaveAttribute('aria-hidden', 'true');
  expect(container.querySelectorAll('.landing-trail-dot')).toHaveLength(9);
  expect(container.querySelectorAll('.landing-blob')).toHaveLength(3);
});

it('reveals the lede word by word without losing any word', () => {
  const { container } = render(<HomeLanding />);
  const lede = container.querySelector('.landing-lede') as HTMLElement;
  // The test mock returns translation keys, so the lede is one word here.
  expect(lede.querySelectorAll('.landing-word')).toHaveLength(1);
  expect(lede.textContent?.trim()).toBe('landing.lede');
});

it('keeps the magnetic CTAs as real links', () => {
  const { container } = render(<HomeLanding />);
  const ctas = container.querySelectorAll('.landing-cta-primary, .landing-cta-secondary');
  expect(ctas.length).toBe(4);
  ctas.forEach((cta) => expect(cta.getAttribute('href')).toMatch(/^\//));
});
