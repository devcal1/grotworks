/**
 * Pictures of the running game in a real Chrome window, with walking goblins in shot, plus the
 * frame rate and any browser errors.
 * Usage: npm run shots -- [output folder] [--webgl] [--room] [--goblins[=name,name]]
 * --room takes only the empty room from fixed spots, for judging the art. --goblins poses the crew
 * for portraits, every movement, and the player's own hands; name some to take only those.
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

interface Pose { look: number; x: number; z: number; yaw: number; speed?: number; pitch?: number; crouched?: boolean; air?: boolean; asleep?: boolean; mood?: object }
interface Scene { at: [number, number, number]; yaw: number; pitch: number; cast: Pose[]; wait?: number; getUp?: boolean; sound?: [number, number, number] }
const row = (each: Partial<Pose>[], looks = [0, 1, 2, 3]): Pose[] =>
  each.map((pose, i) => ({ look: looks[i % looks.length]!, x: 0.9, z: -1.35 + i * 0.9, yaw: Math.PI / 2 + 0.25, ...pose }));
const facing = { at: [-2.0, 1.1, 0.0] as [number, number, number], yaw: -Math.PI / 2, pitch: -0.2 };
const face = (look: number): Scene => ({ at: [-0.02, 1.08, 0.42], yaw: -Math.PI / 2 - 0.12, pitch: -0.08, cast: [{ look, x: 0.92, z: 0.5, yaw: Math.PI / 2 - 0.45 }] });
const GOBLINS: Record<string, Scene> = {
  crew: { ...facing, cast: row([{}, {}, {}, {}]) },
  backs: { ...facing, cast: row([{ yaw: -1.2 }, { yaw: -1.9 }, { yaw: -1.4 }, { yaw: 0.2 }]) },
  'face-0': face(0), 'face-1': face(1), 'face-2': face(2), 'face-3': face(3),
  'full-0': { at: [-0.75, 0.85, 0.35], yaw: -Math.PI / 2, pitch: -0.14, cast: [{ look: 0, x: 0.9, z: 0.35, yaw: Math.PI / 2 - 0.35 }] },
  run: { ...facing, cast: row([{ speed: 3.3, yaw: 0.5 }, { speed: 3.3, yaw: 0.2 }, { speed: 3.3, yaw: 2.6 }, { speed: 3.3, yaw: 1.5 }]) },
  walk: { ...facing, cast: row([{ speed: 1.2, yaw: 0.3 }, { speed: 1.2, yaw: 0.1 }, { speed: 1.2, yaw: 2.8 }, { speed: 1.2, yaw: 1.5 }]) },
  low: { ...facing, cast: row([{ crouched: true }, { crouched: true, speed: 1.5, yaw: 0.2 }, { air: true }, { air: true, yaw: 0.4 }]) },
  work: { ...facing, cast: row([{ mood: { task: 'hammer' }, yaw: 0.9 }, { mood: { task: 'carry' } }, { mood: { task: 'station' }, yaw: 0.5 }, { mood: { task: 'carry' }, speed: 2.6, yaw: 0.4 }]) },
  hit: { ...facing, wait: 170, cast: row([{ mood: { down: true } }, { mood: { down: true }, yaw: 0.1 }, { mood: { down: true }, yaw: 2.4 }, { mood: { down: true }, yaw: 0.6 }]) },
  rise: { ...facing, wait: 420, getUp: true, cast: row([{ mood: { down: true } }, { mood: { down: true }, yaw: 0.1 }, { mood: { down: true }, yaw: 2.4 }, { mood: { down: true }, yaw: 0.6 }]) },
  falling: { ...facing, wait: 300, cast: row([{ mood: { down: true } }, { mood: { down: true }, yaw: 0.1 }, { mood: { down: true }, yaw: 2.4 }, { mood: { down: true }, yaw: 0.6 }]) },
  floored: { ...facing, wait: 1700, cast: row([{ mood: { down: true } }, { mood: { down: true }, yaw: 0.1 }, { asleep: true }, { asleep: true, yaw: 0.6 }]) },
  fear: { ...facing, wait: 1200, cast: row([{ mood: { fear: 1 } }, { mood: { fear: 1 } }, { mood: { fear: 1 } }, { mood: { fear: 1 } }]) },
  sound: { ...facing, wait: 350, sound: [1, 1, 5], cast: row([{}, {}, {}, {}]) },
};
/** The player's own view: which way to look, and what the hands are doing. */
const HANDS: Record<string, { yaw: number; pitch: number; mood?: object; buttons?: number }> = {
  'hands-idle': { yaw: -1.45, pitch: -0.1 },
  'hands-run': { yaw: -1.45, pitch: -0.1, buttons: BUTTON.forward },
  'hands-hammer': { yaw: -1.0, pitch: -0.05, mood: { task: 'hammer' } },
  'hands-carry': { yaw: -1.45, pitch: -0.15, mood: { task: 'carry' } },
  'hands-station': { yaw: -1.45, pitch: -0.1, mood: { task: 'station' } },
};

const portraits = process.argv.find((a) => a.startsWith('--goblins'));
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
  } else if (portraits) {
    const chosen = portraits.split('=')[1]?.split(',');
    const wanted = (name: string) => !chosen || chosen.includes(name);
    await page.evaluate('document.getElementById("menu").style.display = "none"');
    // Taking a picture is slow, so movement is stopped at the exact moment wanted.
    await page.evaluate(`{
      const { view } = window.grotworks;
      const draw = view.draw.bind(view);
      window.stopIn = Infinity;
      let clock = 0;
      view.draw = (self, look, others, time, dt) => {
        const step = Math.min(dt, window.stopIn);
        window.stopIn -= step;
        clock += step;
        draw(self, look, others, clock, step);
      };
    }`);
    const stopAfter = async (ms: number) => {
      await page.evaluate(`window.stopIn = ${ms / 1000}`);
      await page.waitForFunction('window.stopIn <= 0');
    };
    let id = 100;
    for (const [name, scene] of Object.entries(GOBLINS).filter(([name]) => wanted(name))) {
      const cast = scene.cast.map((c) => ({
        id: id++, look: c.look, x: c.x, y: c.air ? 0.4 : 0, z: c.z, yaw: c.yaw, pitch: c.pitch ?? 0, seq: 0, awake: !c.asleep, crouched: !!c.crouched,
        grounded: !c.air, vx: -Math.sin(c.yaw) * (c.speed ?? 0), vy: c.air ? -2 : 0, vz: -Math.cos(c.yaw) * (c.speed ?? 0),
      }));
      const moods = cast.map((c, i) => [c.id, scene.cast[i]!.mood ?? {}]);
      await page.evaluate(`{
        const { view } = window.grotworks;
        view.still = ${JSON.stringify({ at: scene.at, yaw: scene.yaw, pitch: scene.pitch })};
        view.cast = ${JSON.stringify(cast)};
        view.moods.clear();
        for (const [id, mood] of ${JSON.stringify(moods)}) view.moods.set(id, mood);
      }`);
      if (scene.sound) {
        await stopAfter(500);
        await page.evaluate(`window.grotworks.view.hear(${JSON.stringify({ x: scene.sound[0], y: scene.sound[1], z: scene.sound[2] })}, 1.5)`);
      }
      if (scene.getUp) {
        await stopAfter(1400);
        await page.evaluate('window.grotworks.view.moods.clear()');
      }
      await stopAfter(scene.wait ?? 700);
      await shot(name);
    }
    await page.evaluate('window.stopIn = Infinity; Object.assign(window.grotworks.view, { still: null, cast: [] })');
    const own = Object.entries(HANDS).filter(([name]) => wanted(name));
    if (own.length) {
      await page.evaluate('document.getElementById("start").click()');
      await page.waitForFunction('window.grotworks.session.status === "playing"');
    }
    for (const [name, { yaw, pitch, mood, buttons }] of own) {
      await page.evaluate(`{
        const { view, controls, session } = window.grotworks;
        Object.assign(controls, { yaw: ${yaw}, pitch: ${pitch}, tapped: ${buttons ?? 0}, take: () => ${buttons ?? 0} });
        view.moods.set(session.id, ${JSON.stringify(mood ?? {})});
      }`);
      await sleep(buttons ? 380 : 700);
      await shot(name);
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
