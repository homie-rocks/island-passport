#!/usr/bin/env node
/**
 * Prove Homie port/camera rules 1–2 for Island Passport:
 * hold one direction for several seconds → travel in a steady line, camera yaw Δ under 10°.
 * Runs desktop (1280×720) and phone portrait (390×844); fails on console errors / 404s.
 */
import puppeteer from 'puppeteer-core';

const BASE = process.env.VERIFY_URL || 'http://127.0.0.1:8788/island-passport/play';
const chromePath = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const HOLD_MS = 5000;
const MAX_YAW_DEG = 10;

async function waitPlayable(page) {
  await page.waitForFunction(() => {
    const port = globalThis.__homiePort;
    if (!port?.rows) return false;
    const rows = port.rows();
    if (!rows.length) return false;
    const last = rows[rows.length - 1];
    return Number.isFinite(last[1]) && Number.isFinite(last[2]);
  }, { timeout: 90000 });
}

async function sample(page) {
  return page.evaluate(() => {
    const port = globalThis.__homiePort;
    const rows = port?.rows?.() ?? [];
    const last = rows[rows.length - 1];
    const info = port?.info?.() ?? {};
    const cam = info.extra?.camera ?? null;
    const yawDeg = cam?.yawDeg ?? (cam?.yaw != null ? (cam.yaw * 180) / Math.PI : 0);
    return {
      yawDeg,
      yaw: cam?.yaw ?? null,
      x: last ? last[1] : null,
      y: last ? last[2] : null,
      errors: info.errors ?? port?.errors ?? [],
    };
  });
}

async function holdKey(page, key, ms) {
  await page.keyboard.down(key);
  await new Promise((r) => setTimeout(r, ms));
  await page.keyboard.up(key);
}

async function runViewport(browser, label, w, h) {
  const errors = [];
  const failed = [];
  const page = await browser.newPage();
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(msg.text()); });
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('response', (res) => {
    if (res.status() >= 400) failed.push(`${res.status()} ${res.url()}`);
  });

  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 90000 });
  await new Promise((r) => setTimeout(r, 2500));
  await page.mouse.click(Math.floor(w * 0.5), Math.floor(h * 0.55));
  await waitPlayable(page);

  const before = await sample(page);
  await holdKey(page, 'KeyW', HOLD_MS);
  await new Promise((r) => setTimeout(r, 150));
  const after = await sample(page);

  let dyaw = Math.abs((after.yawDeg ?? 0) - (before.yawDeg ?? 0));
  if (dyaw > 180) dyaw = 360 - dyaw;

  const dx = (after.x ?? 0) - (before.x ?? 0);
  const dy = (after.y ?? 0) - (before.y ?? 0);
  const travel = Math.hypot(dx, dy);

  // Live yaw while holding W — catch whip / spiral.
  await page.keyboard.down('KeyW');
  const live = [];
  const tStart = Date.now();
  while (Date.now() - tStart < 1500) {
    live.push(await sample(page));
    await new Promise((r) => setTimeout(r, 50));
  }
  await page.keyboard.up('KeyW');

  let maxStep = 0;
  let totalYaw = 0;
  for (let i = 1; i < live.length; i++) {
    const a = live[i - 1].yawDeg ?? 0;
    const b = live[i].yawDeg ?? 0;
    let step = Math.abs(b - a);
    if (step > 180) step = 360 - step;
    if (step > maxStep) maxStep = step;
    totalYaw += step;
  }

  await page.close();

  const okYaw = dyaw <= MAX_YAW_DEG;
  const okTravel = travel > 2;
  const okStep = maxStep < 2.5 && totalYaw < MAX_YAW_DEG;
  const okConsole = errors.length === 0 && !(before.errors?.length || after.errors?.length);
  const okNet = failed.length === 0;

  console.log(JSON.stringify({
    label, w, h,
    yawBefore: before.yawDeg, yawAfter: after.yawDeg, dyawDeg: dyaw,
    travel, maxYawStepDeg: maxStep, totalYawDriftDeg: totalYaw,
    okYaw, okTravel, okStep, okConsole, okNet,
    errors: errors.slice(0, 8),
    failed: failed.slice(0, 8),
  }, null, 2));

  return okYaw && okTravel && okStep && okConsole && okNet;
}

async function main() {
  const browser = await puppeteer.launch({
    executablePath: chromePath,
    headless: true,
    args: [
      '--use-gl=angle', '--enable-webgl', '--ignore-gpu-blocklist',
      '--no-sandbox', '--disable-dev-shm-usage',
    ],
  });

  const desk = await runViewport(browser, 'desktop', 1280, 720);
  const phone = await runViewport(browser, 'phone-portrait', 390, 844);
  await browser.close();

  if (!desk || !phone) {
    console.error('CAMERA_YAW_VERIFY_FAILED');
    process.exit(1);
  }
  console.log('CAMERA_YAW_VERIFY_OK');
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
