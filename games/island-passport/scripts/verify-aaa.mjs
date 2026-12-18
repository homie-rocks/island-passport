#!/usr/bin/env node
/** Headless verification screenshots for the AAA PNW overhaul. */
import puppeteer from 'puppeteer-core';
import { mkdirSync, writeFileSync, copyFileSync } from 'node:fs';
import { join } from 'node:path';

const BASE = process.env.VERIFY_URL || 'http://127.0.0.1:8788/';
const OUT = process.env.VERIFY_OUT || '/opt/cursor/artifacts';
const REPO_ASSETS = '/home/ubuntu/.cursor/projects/agent-repos-island-passport/assets';
mkdirSync(OUT, { recursive: true });
mkdirSync(REPO_ASSETS, { recursive: true });

const chromePath = process.env.CHROME_PATH || '/usr/bin/google-chrome';
const errors = [];
const failed = [];

async function shot(page, name, w, h, prepare) {
  await page.setViewport({ width: w, height: h, deviceScaleFactor: 1 });
  await page.goto(BASE, { waitUntil: 'networkidle2', timeout: 90000 });
  await new Promise((r) => setTimeout(r, 2800));
  await page.mouse.click(Math.floor(w * 0.5), Math.floor(h * 0.55));
  await new Promise((r) => setTimeout(r, 900));
  if (prepare) await prepare(page);
  await new Promise((r) => setTimeout(r, 1400));
  const path = join(OUT, name);
  await page.screenshot({ path, type: 'png' });
  try { copyFileSync(path, join(REPO_ASSETS, name)); } catch { /* */ }
  console.log('saved', path);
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
  const page = await browser.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(msg.text());
  });
  page.on('pageerror', (err) => errors.push(String(err)));
  page.on('response', (res) => {
    if (res.status() >= 400) failed.push(`${res.status()} ${res.url()}`);
  });

  await shot(page, 'aaa-desktop-harbour.png', 1280, 720, async (p) => {
    // Ensure passport closed; orbit slightly for harbour overview
    await p.keyboard.press('Escape').catch(() => {});
    await p.keyboard.down('KeyA');
    await new Promise((r) => setTimeout(r, 600));
    await p.keyboard.up('KeyA');
    await p.keyboard.down('KeyW');
    await new Promise((r) => setTimeout(r, 800));
    await p.keyboard.up('KeyW');
    await new Promise((r) => setTimeout(r, 1500));
  });

  await shot(page, 'aaa-boat-orca.png', 1280, 720, async (p) => {
    for (let i = 0; i < 3; i++) {
      await p.keyboard.press('KeyV');
      await new Promise((r) => setTimeout(r, 450));
    }
    // Drive south toward whale homes near Victoria harbour
    for (let i = 0; i < 14; i++) {
      await p.keyboard.down('KeyS');
      await new Promise((r) => setTimeout(r, 220));
      await p.keyboard.up('KeyS');
    }
    await new Promise((r) => setTimeout(r, 1800));
  });

  await shot(page, 'aaa-passport-book.png', 1280, 720, async (p) => {
    await p.keyboard.press('KeyP');
    await new Promise((r) => setTimeout(r, 900));
  });

  await shot(page, 'aaa-phone-portrait.png', 390, 844, async (p) => {
    // Leave passport closed; show touch controls + clean HUD
    await new Promise((r) => setTimeout(r, 1200));
  });

  await browser.close();

  const httpFailures = failed.filter((u) => !u.includes('favicon'));
  const report = {
    url: BASE,
    consoleErrors: errors.slice(0, 50),
    httpFailures: httpFailures.slice(0, 50),
    ok: errors.length === 0 && httpFailures.length === 0,
  };
  writeFileSync(join(OUT, 'aaa-verify-report.json'), JSON.stringify(report, null, 2));
  console.log(JSON.stringify(report, null, 2));
  if (!report.ok) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exit(1); });
