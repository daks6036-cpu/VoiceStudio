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
