/**
 * Pictures of the running game in a real Chrome window, with walking goblins in shot, plus the
 * frame rate and any browser errors. Usage: npm run shots -- [output folder] [--webgl] [--room]
 * --room takes only the empty room from fixed spots, for judging the art.
 * Headless Chrome does not reach the graphics card here, so a window appears briefly.
 */
import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import puppeteer from 'puppeteer-core';
import { Session } from '../src/client/session.ts';
import { startServer } from '../src/server/server.ts';
import { BUTTON } from '../src/sim/movement.ts';

/** Where to stand and look to judge the room. Yaw 0 faces -Z, positive turns left. */
const SPOTS: Record<string, { at: [number, number, number]; yaw: number; pitch: number }> = {
  helm: { at: [0.9, 1.25, 0.6], yaw: -1.05, pitch: 0.02 },
  pilot: { at: [3.35, 1.7, -1.15], yaw: -1.45, pitch: -0.06 },
  bilge: { at: [-1.6, 1.15, 0.9], yaw: 2.15, pitch: -0.24 },
  length: { at: [4.3, 1.7, 0.1], yaw: 1.35, pitch: -0.1 },
  crates: { at: [-1.9, 1.1, -0.6], yaw: 0.85, pitch: -0.08 },
  table: { at: [1.7, 1.1, 0.4], yaw: 2.6, pitch: -0.18 },
  floor: { at: [0.3, 1.1, -1.6], yaw: -1.9, pitch: -0.7 },
};

const webgl = process.argv.includes('--webgl');
const out = resolve(process.argv.slice(2).find((a) => !a.startsWith('--')) ?? 'shots');
mkdirSync(out, { recursive: true });

const server = await startServer({ port: 0, dev: true });
const chrome = await puppeteer.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome-stable',
  headless: false,
  defaultViewport: null,
  timeout: 15_000,
  args: [
    // Under Wayland, Chrome started this way hangs before it can be controlled.
    '--ozone-platform=x11', '--password-store=basic',
    // Without this, Linux Chrome under X11 offers no WebGPU.
    '--enable-features=Vulkan',
    // The desktop holds covered windows to one frame a second; this also shows the true speed.
    '--disable-gpu-vsync', '--disable-frame-rate-limit',
    '--window-size=1600,1000', '--no-first-run', '--disable-backgrounding-occluded-windows',
    '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion',
  ],
});
const timers: NodeJS.Timeout[] = [];
const bots: Session[] = [];
try {
  const page = (await chrome.pages())[0]!;
  const problems: string[] = [];
  page.on('console', (m) => {
    if (m.type() === 'error' || m.type() === 'warn') problems.push(m.text());
    else if (m.text().startsWith('Drawing')) console.log(m.text());
  });
  page.on('pageerror', (e) => problems.push(String(e)));
  const shot = async (name: string) => {
    await page.screenshot({ path: join(out, `${name}.png`) as `${string}.png` });
    console.log(join(out, `${name}.png`));
  };

  const speed = async (seconds: number) => {
    const before = await page.evaluate('window.grotworks.frames()') as number;
    await sleep(seconds * 1000);
    return ((await page.evaluate('window.grotworks.frames()') as number) - before) / seconds;
  };

  await page.goto(`http://127.0.0.1:${server.port}/?debug${webgl ? '&webgl' : ''}`);
  await page.waitForFunction('window.grotworks?.frames() > 30', { timeout: 40_000 }).catch((error) => {
    throw new Error(`The game never started drawing. ${problems.join('\n')}`, { cause: error });
  });
  if (process.argv.includes('--room')) {
    await page.evaluate('document.getElementById("menu").style.display = "none"');
    for (const [name, spot] of Object.entries(SPOTS)) {
      await page.evaluate(`window.grotworks.view.still = ${JSON.stringify(spot)}`);
      await sleep(400);
      await shot(name);
      console.log(`  ${(await speed(0.8)).toFixed(0)} frames a second`);
    }
  } else {
    await shot('1-menu');
    await page.click('#start');
    await page.waitForFunction('window.grotworks.session.status === "playing"');
    const crew = await page.evaluate('window.grotworks.session.crew') as string;
    await shot('2-aboard');

    // Standing, pacing and crouching crewmates.
    const acts = [
      () => ({ buttons: 0, yaw: 1.3 }),
      (t: number) => ({ buttons: BUTTON.forward, yaw: t % 2.4 < 1.2 ? 1.57 : -1.57 }),
      () => ({ buttons: BUTTON.crouch, yaw: -0.8 }),
    ];
    for (const act of acts) {
      const bot = new Session({ url: `ws://127.0.0.1:${server.port}` });
      bots.push(bot);
      bot.join(crew);
      while (bot.status !== 'playing') await sleep(10);
      timers.push(setInterval(() => {
        const { buttons, yaw } = act(performance.now() / 1000);
        bot.step(buttons, yaw, 0);
      }, 1000 / 30));
    }
    // The menu is hidden by hand: capturing the mouse would take it from whoever is at the desk.
    await page.evaluate('document.getElementById("menu").style.display = "none"');
    const look = (yaw: number, pitch: number) =>
      page.evaluate(`Object.assign(window.grotworks.controls, { yaw: ${yaw}, pitch: ${pitch} })`);
    await look(-1.45, -0.05);
    await sleep(1200);
    await shot('3-crew');
    await look(-2.6, -0.1);
    await sleep(500);
    await shot('4-corner');
    await look(0.9, 0);
    await sleep(500);
    await shot('5-crates');

    bots[0]!.leave();
    await look(-1.45, -0.05);
    await sleep(1500);
    await shot('6-asleep');

    console.log(`${(await speed(3)).toFixed(0)} frames a second`);
  }
  console.log(problems.length ? `Browser problems:\n${[...new Set(problems)].join('\n')}` : 'No browser errors or warnings');
} finally {
  timers.forEach(clearInterval);
  bots.forEach((b) => b.leave());
  await chrome.close();
  await server.close();
}
