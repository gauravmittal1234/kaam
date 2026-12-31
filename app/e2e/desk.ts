import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { expect, type Browser, type Page } from './test';
import { closeTour, readSignInCode, requestCode } from './helpers';

/** A company of its own for each test, with people in every place this looks at. */
export interface Desk {
  email: string;
  /** Where the second person of the team signs in. */
  colleague: string;
  companyId: number;
  roleId: number;
  applications: [number, number];
  invitationId: number;
}

export function seedDesk(): Desk {
  const word = Array.from({ length: 10 }, () =>
    String.fromCharCode(97 + Math.floor(Math.random() * 26)),
  ).join('');
  const out = execFileSync('npx', ['tsx', 'scripts/e2e-seed-hiring.ts', word], {
    cwd: path.resolve(__dirname, '..'),
    env: {
      ...process.env,
      DATABASE_URL: process.env.TEST_DATABASE_URL ?? 'postgres://localhost/kaam_test',
      LLM_ADAPTER: 'fake',
      FAKE_LLM_FIXTURES: './e2e/fixtures/llm.json',
      LOG_LEVEL: 'error',
    },
    timeout: 60_000,
  });
  return JSON.parse(out.toString().trim().split('\n').at(-1) as string) as Desk;
}

export async function signInTo(desk: Desk, page: Page, browser: Browser, baseURL: string) {
  await requestCode(page, desk.email, 'hiring');
  await page.getByLabel('Code').fill(await readSignInCode(browser, baseURL, desk.email));
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/hiring$/);
  await closeTour(page);
}
