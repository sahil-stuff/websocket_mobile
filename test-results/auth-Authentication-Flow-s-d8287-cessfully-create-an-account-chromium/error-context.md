# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: auth.spec.js >> Authentication Flow >> should navigate to login, switch to register, and successfully create an account
- Location: tests/e2e/auth.spec.js:4:3

# Error details

```
Error: expect(locator).not.toBeVisible() failed

Locator:  getByText('Create Account')
Expected: not visible
Received: visible
Timeout:  5000ms

Call log:
  - Expect "not toBeVisible" with timeout 5000ms
  - waiting for getByText('Create Account')
    14 × locator resolved to <div dir="auto" class="css-text-146c3p1 r-color-jwli3a r-fontSize-1x35g6 r-fontWeight-vw2c0b">Create Account</div>
       - unexpected value "visible"

```

```yaml
- text: Create Account
```

# Test source

```ts
  1  | const { test, expect } = require('@playwright/test');
  2  | 
  3  | test.describe('Authentication Flow', () => {
  4  |   test('should navigate to login, switch to register, and successfully create an account', async ({ page }) => {
  5  |     // Log browser errors
  6  |     page.on('console', msg => console.log('BROWSER CONSOLE:', msg.text()));
  7  |     page.on('pageerror', err => console.log('BROWSER ERROR:', err.message));
  8  | 
  9  |     // 1. Load the app
  10 |     await page.goto('/');
  11 |     
  12 |     // 2. Wait for the Login screen (or the automatic redirect)
  13 |     try {
  14 |       await expect(page.getByText('Log in to your account to continue.')).toBeVisible({ timeout: 15000 });
  15 |     } catch (err) {
  16 |       console.log(await page.content());
  17 |       throw err;
  18 |     }
  19 | 
  20 |     // 3. Click the "Sign Up" link in the footer
  21 |     await page.getByText('Sign Up').click();
  22 | 
  23 |     // 4. Verify we are on the Register screen
  24 |     await expect(page.getByText('Create Account')).toBeVisible();
  25 | 
  26 |     // 5. Fill out the registration form
  27 |     // Note: React Native Web wraps inputs in divs, but they act as standard inputs.
  28 |     // We target placeholders.
  29 |     const uniqueEmail = `playwright${Date.now()}@example.com`;
  30 |     const uniqueHandle = `pw_tester${Date.now()}`;
  31 | 
  32 |     await page.getByPlaceholder('John Doe').last().fill('Playwright Tester');
  33 |     await page.getByPlaceholder('username').last().fill(uniqueHandle);
  34 |     await page.getByPlaceholder('name@domain.com').last().fill(uniqueEmail);
  35 |     await page.getByPlaceholder('YYYY-MM-DD').last().fill('1990-05-15');
  36 |     
  37 |     // Select Gender (Dropdown)
  38 |     await page.getByText('Select option').nth(0).click({ force: true });
  39 |     await page.getByText('Male', { exact: true }).click({ force: true });
  40 | 
  41 |     await page.getByPlaceholder('Create strong password').last().fill('SecurePassword123!');
  42 |     await page.getByPlaceholder('Re-enter password').last().fill('SecurePassword123!');
  43 | 
  44 |     // Select Security Q1
  45 |     await page.getByText('Select option').nth(0).click({ force: true }); // It's nth(0) now because the first 'Select option' became 'Male'!
  46 |     await page.getByText('Childhood nickname').click({ force: true });
  47 |     await page.getByPlaceholder('Your answer').first().fill('Robot');
  48 | 
  49 |     // Select Security Q2
  50 |     await page.getByText('Select option').nth(0).click({ force: true }); // It's nth(0) because previous ones are filled
  51 |     await page.getByText('Favorite book').click({ force: true });
  52 |     await page.getByPlaceholder('Your answer').last().fill('Code');
  53 | 
  54 |     // Agree to terms (checkbox is a view, we'll try to click the label)
  55 |     await page.getByText('I agree to the Terms of Service & Privacy Policy').last().click();
  56 | 
  57 |     // 6. Submit Registration
  58 |     await page.getByText('Register').last().click();
  59 | 
  60 |     // 7. Verify navigation success. We should redirect to OTP verify or Home.
  61 |     // The codebase says it pushes to `/(auth)/otp-verify`
  62 |     await expect(page.getByText('OTP')).toBeVisible({ timeout: 10000 }).catch(() => null);
  63 |     
  64 |     // Alternatively, it might auto-login and go to Discover/Feed.
  65 |     // So we just check that "Create Account" disappears and we land somewhere authenticated.
> 66 |     await expect(page.getByText('Create Account')).not.toBeVisible();
     |                                                        ^ Error: expect(locator).not.toBeVisible() failed
  67 |   });
  68 | });
  69 | 
```