import assert from 'node:assert/strict';

export async function checkAppearance(browser, url) {
  for (const blocked of [false, true]) {
    const page = await browser.newPage({
      colorScheme: 'light',
      viewport: { width: 320, height: 780 },
    });
    if (blocked)
      await page.addInitScript(() =>
        Object.defineProperty(window, 'localStorage', {
          get() {
            throw new DOMException('Unavailable', 'SecurityError');
          },
        }),
      );
    const check = async (theme, choice = 'system') => {
      await page.waitForFunction(
        (t) => document.documentElement.dataset.riTheme === t,
        theme,
        { timeout: 4000 },
      );
      assert.equal(await page.inputValue('#theme'), choice);
      assert.equal(
        await page.evaluate(
          () => getComputedStyle(document.documentElement).colorScheme,
        ),
        theme === 'daylight' ? 'light' : 'dark',
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    };
    await page.goto(url);
    await check('daylight');
    await page.emulateMedia({ colorScheme: 'dark' });
    await check('midnight');
    await page.selectOption('#theme', 'harbor');
    await page.emulateMedia({ colorScheme: 'light' });
    await check('harbor', 'harbor');
    await page.goto(url);
    await page.reload();
    if (blocked) await check('daylight');
    else {
      await check('harbor', 'harbor');
      await page.selectOption('#theme', 'system');
      await check('daylight');
      assert.equal(
        await page.evaluate(() => localStorage.getItem('ri-theme')),
        null,
      );
      await page.evaluate(() => localStorage.setItem('ri-theme', 'obsolete'));
      await page.reload();
      await check('daylight');
    }
    await page.close();
  }
}
