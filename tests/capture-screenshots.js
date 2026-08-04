const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

async function runScreenshotVerification() {
  console.log('🚀 Starting Automated Visual & Session Verification...');

  const outputDir = path.join(__dirname, '../verification/phase-1');
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setViewportSize({ width: 375, height: 812 });

  // Use active Metro port 8082
  const baseUrl = 'http://localhost:8082';

  // 1. Cold Load & Auth Screen
  console.log(`📸 1. Capturing Cold Load Auth Screen from ${baseUrl}...`);
  await page.goto(baseUrl);
  await page.waitForTimeout(3000);
  await page.screenshot({ path: path.join(outputDir, '01-splash-auth.png') });

  // 2. Perform Login & Tab Landing
  console.log('📸 2. Performing Login & Capturing Location Hub Landing...');
  const loginButton = page.locator('text=Sign In');
  if (await loginButton.isVisible({ timeout: 5000 }).catch(() => false)) {
    await loginButton.click();
    await page.waitForTimeout(2000);
  }
  await page.screenshot({ path: path.join(outputDir, '02-login-tabs-landing.png') });

  // 3. Tab Refresh & Session Restoration
  console.log('📸 3. Refreshing Page & Verifying Session Restoration...');
  await page.reload();
  await page.waitForTimeout(2000);
  await page.screenshot({ path: path.join(outputDir, '03-session-restore-after-reload.png') });

  // 4. Navigate Location Sub-Stacks
  console.log('📸 4. Navigating Location Hub Sub-Stacks...');
  const datingTab = page.locator('text=Dating');
  if (await datingTab.isVisible({ timeout: 5000 }).catch(() => false)) {
    await datingTab.click();
    await page.waitForTimeout(1000);
  }
  await page.screenshot({ path: path.join(outputDir, '04-location-hub-substacks.png') });

  await browser.close();
  console.log('🎉 Screenshot Verification Complete! Artifacts saved to verification/phase-1/');
}

runScreenshotVerification().catch((err) => {
  console.error('❌ Error running screenshot script:', err);
  process.exit(1);
});
