import { readdir, readFile, realpath } from "node:fs/promises";
import { join, relative, sep } from "node:path";
import { launchChromium } from "./launch-chromium.mjs";

// Fail when any built page scrolls sideways, both as built and with the long
// unbroken words that published titles, names and links can carry.
const widths = [320, 375, 768, 1024, 1280, 1440];
const longWord = "https://example.com/" + "unbroken".repeat(12);
const root = await realpath("dist");
const origin = "https://layout.invalid";
const fonts = new Set(["https://fonts.googleapis.com", "https://fonts.gstatic.com"]);

const browser = await launchChromium();

// Old addresses are bare redirect documents, not pages.
const files = (await readdir(root, { recursive: true })).filter((file) => file.endsWith(".html")).sort();
const problems = [];
let checked = 0;
try {
  // Scripts stay off so a signed-out page cannot redirect mid-measurement. The
  // server-rendered markup is where published content appears.
  const page = await browser.newPage({ javaScriptEnabled: false, reducedMotion: "reduce", serviceWorkers: "block" });
  await page.route("**/*", async (route) => {
    const url = new URL(route.request().url());
    if (fonts.has(url.origin)) return route.continue();
    if (url.origin !== origin) return route.abort();
    const path = join(root, decodeURIComponent(url.pathname));
    const file = await realpath(path.endsWith(".html") || /\.\w+$/.test(path) ? path : join(path, "index.html")).catch(() => "");
    return file.startsWith(root + sep) ? route.fulfill({ path: file }) : route.abort();
  });

  async function measure(label) {
    for (const width of widths) {
      await page.setViewportSize({ width, height: 900 });
      const extra = await page.evaluate(() => {
        const { scrollWidth, clientWidth } = globalThis.document.documentElement;
        return scrollWidth - clientWidth;
      });
      if (extra > 0) problems.push(`${label} scrolls ${extra}px sideways at ${width}px`);
    }
  }

  for (const file of files) {
    if (/<meta http-equiv="refresh"/i.test(await readFile(join(root, file), "utf8"))) continue;
    const path = "/" + relative(root, join(root, file)).split(sep).join("/");
    await page.goto(origin + path.split("/").map(encodeURIComponent).join("/"), { waitUntil: "load" });
    await page.evaluate(() => globalThis.document.fonts.ready);
    await measure(path);
    await page.evaluate((word) => {
      const content = "h1, h2, h3, h4, p, li, blockquote, summary, label, address, main a, main span, footer a, footer span";
      for (const element of globalThis.document.body.querySelectorAll(content)) {
        // Button labels, and text marked to wrap only between words, are written in code.
        if (element.closest(".sr-only, .whitespace-nowrap, .wrap-normal, button, .btn, [aria-hidden=true]")) continue;
        const text = [...element.childNodes].find((node) => node.nodeType === 3 && node.textContent.trim());
        if (text) text.textContent += " " + word;
      }
    }, longWord);
    await measure(`${path} with long words`);
    // Figures wrap only between words, so they are tried with a value of several.
    const figures = await page.evaluate(() => {
      const values = globalThis.document.body.querySelectorAll("dd.wrap-normal");
      for (const value of values) value.textContent = "From R12,500.00 per month in Johannesburg & Cape Town";
      return values.length;
    });
    if (figures) await measure(`${path} with long figures`);
    checked += 1;
  }
} finally {
  await browser.close();
}

if (problems.length || !checked) {
  console.error(problems.join("\n") || "No built pages found. Run npm run build first.");
  process.exitCode = 1;
} else {
  console.log(`No sideways scroll on ${checked} pages at ${widths.join(", ")}px.`);
}
