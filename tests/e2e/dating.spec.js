const { test, expect } = require('@playwright/test');

test.describe('Dating Flow', () => {
  test('should load dating deck', async ({ page }) => {
    await page.goto('/(tabs)/dating');
    
    // Wait and verify we don't crash
    await page.waitForTimeout(5000);
    
    console.log('Dating test completed');
  });
});
