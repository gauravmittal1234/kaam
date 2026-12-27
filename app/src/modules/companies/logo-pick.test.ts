import { describe, expect, it } from 'vitest';
import type { SiteIcon } from '@/ports/web-research';
import { iconsToTry, MAX_ICONS_TRIED } from './logo-pick';

const HOME = 'https://www.lantern.example/in/';
const at = (path: string) => `https://www.lantern.example${path}`;
const icon = (path: string, more: Partial<SiteIcon> = {}): SiteIcon => ({
  url: at(path),
  isApple: false,
  type: null,
  sizes: null,
  ...more,
});
const paths = (icons: SiteIcon[]) =>
  iconsToTry(icons, HOME).map(({ url }) => url.replace('https://www.lantern.example', ''));

describe('which icons to try', () => {
  it('Apple ones first, then PNG and WebP, each largest first, then the usual places', () => {
    expect(
      paths([
        icon('/i-96.png', { sizes: '96x96' }),
        icon('/i-512.webp', { sizes: '512x512' }),
        icon('/a-120.png', { isApple: true, sizes: '120x120' }),
        icon('/a-180.png', { isApple: true, sizes: '180x180' }),
      ]),
    ).toEqual([
      '/a-180.png',
      '/a-120.png',
      '/i-512.webp',
      '/i-96.png',
      '/apple-touch-icon.png',
      '/favicon.ico',
    ]);
  });

  it('leaves out SVG, other kinds, and ones that say they are small or not square', () => {
    expect(
      paths([
        icon('/i.svg', { sizes: 'any' }),
        icon('/apple', { isApple: true, type: 'image/svg+xml' }),
        icon('/named.ico'),
        icon('/i.gif', { type: 'image/gif' }),
        icon('/i-32.png', { sizes: '32x32' }),
        icon('/wide.png', { sizes: '300x100' }),
      ]),
    ).toEqual(['/apple-touch-icon.png', '/favicon.ico']);
  });

  it('tries one that does not state its size after those that do, and each address once', () => {
    expect(
      paths([
        icon('/unstated.png'),
        icon('/i-64.png', { sizes: '16x16 64x64' }),
        icon('/apple-touch-icon.png', { isApple: true }),
      ]),
    ).toEqual(['/apple-touch-icon.png', '/i-64.png', '/unstated.png', '/favicon.ico']);
  });

  it('asks less of the old favicon only, and never tries many', () => {
    const many = Array.from({ length: 30 }, (_, n) => icon(`/${n}.png`));
    const tried = iconsToTry(many, HOME);
    expect(tried).toHaveLength(MAX_ICONS_TRIED);
    expect(tried.map(({ minSide }) => minSide)).toEqual([48, 48, 48, 48, 48, 32]);
  });
});
