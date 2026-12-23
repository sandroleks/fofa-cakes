import { cakes, strip, test } from './lab';
test.skip(({ browserName }) => browserName !== 'chromium');
const card = (page: any, name = 'Basque cheesecake') => page.getByRole('main').getByRole('link').filter({ hasText: name });
test('pages after', async ({ her: { page, client }, browser }) => {
  await cakes(client, 8);
  await page.goto('/'); await card(page).waitFor(); await page.waitForTimeout(500);
  await strip(page, browser, 'after-open-cake', () => card(page).tap(), [30, 75, 120, 165, 210, 270], 'Open a cake, after');
  await strip(page, browser, 'after-open-editor', () => page.getByRole('link', { name: 'Edit recipe' }).tap(), [30, 75, 120, 165, 210, 270], 'Open the recipe, after');
  await strip(page, browser, 'after-back-editor', () => page.goBack(), [20, 50, 80, 110, 140, 180], 'Cancel, after');
  await strip(page, browser, 'after-back-cake', () => page.goBack(), [20, 50, 80, 110, 140, 180], 'Back to the list, after');
});
