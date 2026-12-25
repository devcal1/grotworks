import puppeteer, { type Browser } from 'puppeteer-core';

/** A real Chrome window that a script can drive. Headless Chrome does not reach the graphics card here. */
export function openChrome(more: string[] = []): Promise<Browser> {
  return puppeteer.launch({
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
      '--mute-audio', '--autoplay-policy=no-user-gesture-required',
      '--window-size=1600,1000', '--no-first-run', '--disable-backgrounding-occluded-windows',
      '--disable-renderer-backgrounding', '--disable-features=CalculateNativeWinOcclusion',
      ...more,
    ],
  });
}
