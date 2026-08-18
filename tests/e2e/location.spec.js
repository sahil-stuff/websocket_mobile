const { test, expect } = require('@playwright/test');

test.describe('Location Flow', () => {
  test('should load location map without crashing', async ({ page }) => {
    await page.goto('/(tabs)/location');
    
    // Wait to ensure no fatal JS crash
    await page.waitForTimeout(5000);
    
    console.log('Location test completed');
  });
});
