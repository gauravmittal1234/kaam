import { test as base, type Page } from '@playwright/test';

export * from '@playwright/test';

/**
 * A page arrives in parts. Each late part waits in `<div hidden id="S:0">` until React puts it in its
 * place, and for a moment the page can hold two copies of the same words. Nobody sees or hears the
 * waiting one, but a locator counts both, more often on a busy machine. So opening a page, in any
 * window of any test, also waits until nothing is left waiting.
 */
async function settled(page: Page): Promise<void> {
  await page
    .locator('[hidden][id^="S:"]')
    .first()
    .waitFor({ state: 'detached', timeout: 5_000 })
    // Without scripts a part stays where it is. The test itself says whether the page is right.
    .catch(() => undefined);
}

export const test = base.extend<object, { opensWhole: void }>({
  opensWhole: [
    async ({ browser }, use) => {
      const context = await browser.newContext();
      const page = await context.newPage();
      const shared = Object.getPrototypeOf(page) as Page;
      const { goto, reload } = shared;
      shared.goto = async function (this: Page, ...args) {
        const response = await goto.apply(this, args);
        await settled(this);
        return response;
      };
      shared.reload = async function (this: Page, ...args) {
        const response = await reload.apply(this, args);
        await settled(this);
        return response;
      };
      await context.close();
      await use();
      Object.assign(shared, { goto, reload });
    },
    { scope: 'worker', auto: true },
  ],
});
