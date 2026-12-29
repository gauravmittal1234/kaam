import { describe, expect, it, vi } from 'vitest';
import { menuPlace, type MenuLink } from './AccountMenu';
import type { NavLink } from './NavTabs';

vi.mock('next/navigation', () => ({ useRouter: () => ({}), usePathname: () => '/' }));

const tabs = [
  { href: '/home', label: 'Home' },
  { href: '/messages', label: 'Messages' },
] as NavLink[];
const menu = [
  [
    { href: '/groups', label: 'Groups', icon: 'people' },
    { href: '/network', label: 'Network', icon: 'link', also: ['/insiders'] },
    { href: '/messages/help', label: 'Help', icon: 'info' },
  ],
] as MenuLink[][];

describe('the page of the menu a person is on', () => {
  it.each([
    ['/groups', 'Groups'],
    ['/groups/12/members', 'Groups'],
    ['/network', 'Network'],
    ['/insiders', 'Network'],
    ['/home', undefined],
    // Under a main section: that one is lit, never both.
    ['/messages/help', undefined],
    ['/somewhere', undefined],
  ])('%s: %s', (path, label) => expect(menuPlace(menu, tabs, path)?.label).toBe(label));
});
