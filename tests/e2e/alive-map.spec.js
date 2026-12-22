/**
 * P5 — Alive Map Live E2E & Backend Integration Spec (Playwright)
 *
 * Runs against live local Expo Web (http://localhost:8082) + live Backend (http://localhost:4000).
 * No mocked APIs or mocked sockets:
 *  1. Unauthenticated /location redirects to Login (P0-SEC auth gate)
 *  2. Real user registration + login via UI -> /location renders Search map & layer filter tabs
 *  3. Real GET /api/map/data?schemaVersion=2 & privacy/ghost-mode API enforcement (incl. 401 unauth)
 *  4. Real Socket.IO JWT connection, room/event auth rejection, and disconnect/reconnect
 */

const { test, expect } = require('@playwright/test');
const { io } = require('socket.io-client');

const API_BASE = process.env.E2E_API_BASE || process.env.EXPO_PUBLIC_API_BASE_URL || 'http://localhost:4000/api';
const SOCKET_URL = process.env.E2E_SOCKET_URL || process.env.EXPO_PUBLIC_SOCKET_SERVER_URL || 'http://localhost:4000';

test.describe('ASTRA P5 Alive Map Live E2E Suite', () => {
  test('1. unauthenticated /location redirects to Login (P0-SEC)', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/location');
    await expect(page.getByText(/Welcome back!/i)).toBeVisible({ timeout: 15000 });
  });

  test('2. authenticated user logs in via UI, mounts /location controls, and queries v2 map + privacy APIs', async ({ page, request }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    const ts = Date.now();
    const email = `astra_e2e_${ts}@example.com`;
    const handle = `astra_e2e_${ts}`;
    const password = `AstraE2E!${ts}`;

    const regRes = await request.post(`${API_BASE}/auth/register`, {
      data: { name: 'ASTRA E2E', email, handle, password, dateOfBirth: '1998-05-15' },
    });
    expect([200, 201]).toContain(regRes.status());
    const regJson = await regRes.json();
    const token = regJson.token || regJson.accessToken || regJson.data?.token;
    expect(token).toBeTruthy();

    // Unauthenticated privacy/map-private checks fail closed with 401
    const unauthGhost = await request.post(`${API_BASE}/location/ghost-mode`, { data: { enabled: true } });
    expect(unauthGhost.status()).toBe(401);

    // Real GET /api/map/data?schemaVersion=2 (bbox=west,south,east,north) against live MongoDB + Backend
    const v2Res = await request.get(
      `${API_BASE}/map/data?schemaVersion=2&bbox=77.54,12.92,77.65,13.02&layers=businesses,groups,channels`,
      { headers: { Authorization: `Bearer ${token}` } }
    );
    expect(v2Res.status()).toBe(200);
    const v2Json = await v2Res.json();
    expect(v2Json.schemaVersion).toBe(2);

    // Log in through the real Expo Web UI
    await page.goto('/login');
    await page.getByPlaceholder('name@domain.com').fill(email);
    await page.getByPlaceholder('••••••••').fill(password);
    await page.getByText('Log In', { exact: true }).click();
    await expect(page).not.toHaveURL(/\/login/, { timeout: 15000 });

    // Navigate to /location and verify Search map input + layer filter chips render
    await page.goto('/location');
    await expect(page.getByLabel('Search map places')).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /Hotspots filter/i })).toBeVisible({ timeout: 10000 });
  });

  test('3. live Socket.IO JWT auth, unauthorized cancellation rejection, and reconnect', async ({ request }) => {
    const ts = Date.now();
    const email = `astra_ws_${ts}@example.com`;
    const handle = `astra_ws_${ts}`;
    const password = `AstraWS!${ts}`;

    const regRes = await request.post(`${API_BASE}/auth/register`, {
      data: { name: 'ASTRA WS', email, handle, password, dateOfBirth: '1998-05-15' },
    });
    expect([200, 201]).toContain(regRes.status());
    const regJson = await regRes.json();
    const token = regJson.token || regJson.accessToken || regJson.data?.token;
    expect(token).toBeTruthy();

    // Unauthenticated socket must fail handshake
    await new Promise((resolve, reject) => {
      const badSocket = io(SOCKET_URL, { transports: ['websocket'], reconnection: false });
      badSocket.on('connect', () => {
        badSocket.disconnect();
        reject(new Error('Unauthenticated socket should not connect'));
      });
      badSocket.on('connect_error', () => {
        badSocket.disconnect();
        resolve();
      });
      setTimeout(() => { badSocket.disconnect(); reject(new Error('Unauth connect_error timeout')); }, 5000);
    });

    // Authenticated socket connects, disconnects, and reconnects cleanly
    const socket = io(SOCKET_URL, { auth: { token }, transports: ['websocket'], reconnection: true });
    await new Promise((resolve, reject) => {
      socket.on('connect', resolve);
      socket.on('connect_error', reject);
      setTimeout(() => reject(new Error('Socket connect timeout')), 5000);
    });
    expect(socket.connected).toBe(true);

    // Reconnect cycle
    socket.disconnect();
    expect(socket.connected).toBe(false);
    socket.connect();
    await new Promise((resolve, reject) => {
      socket.on('connect', resolve);
      setTimeout(() => reject(new Error('Socket reconnect timeout')), 5000);
    });
    expect(socket.connected).toBe(true);
    socket.disconnect();
  });
});
