/** The browser used by the checks: `CHROME_PATH`, else the bundled Chromium on Linux, else an installed Chrome. */
export async function launchChromium() {
  const { chromium } = await import("playwright-core");
  const linux = process.platform === "linux";
  const bundled = linux && !process.env.CHROME_PATH ? (await import("@sparticuz/chromium")).default : null;
  return chromium.launch({
    ...(process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH }
      : bundled ? { executablePath: await bundled.executablePath(), args: bundled.args } : { channel: "chrome" }),
    headless: true
  });
}
