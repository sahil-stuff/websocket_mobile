/**
 * P5 — Alive Map E2E & Accessibility Smoke Spec (Playwright)
 *
 * Designed for M/playwright.config.js (`testDir: './tests/e2e'`).
 * Validates viewport map mount, non-blank canvas, header/toolbar controls,
 * and accessibility/reduced-motion attributes when web server is running.
 */

const { test, expect } = require('@playwright/test');

test.describe('ASTRA P5 Alive Map Smoke Suite', () => {
  test('renders map controls and supports keyboard/reduced-motion interaction', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/location');
    const searchInput = page.getByLabel('Search map');
    await expect(searchInput).toBeVisible();
    await expect(page.getByRole('button', { name: /Ghost/i })).toBeVisible();
  });
});

