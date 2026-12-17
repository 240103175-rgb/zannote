// Builds presentation/final_presentation.pdf from deck.html (16:9, one slide per page).
//   cd apps/web && node ../../presentation/deck/build.mjs      (uses the repo's Playwright)
// English version (#482): node build.mjs deck.en.html final_presentation.en.pdf
// Edit deck.html, never the PDF. Amber "заполнить" boxes mark slots that need real evidence;
// the build prints how many are still open so nobody presents a placeholder by accident.
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import path from "node:path";
import fs from "node:fs";

const here = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(here, "../../apps/web/package.json"));
const { chromium } = require("playwright");

const browser = await chromium.launch(process.env.PW_CHROMIUM_PATH ? { executablePath: process.env.PW_CHROMIUM_PATH } : {});
const page = await browser.newPage();
const [src = "deck.html", pdf = "final_presentation.pdf"] = process.argv.slice(2);
await page.goto("file://" + path.join(here, src));
await page.evaluate(() => document.fonts.ready);
const open = await page.locator(".todo").count();
const out = path.join(here, "..", pdf);
await page.pdf({ path: out, width: "1280px", height: "720px", printBackground: true });
await browser.close();
console.log(`wrote ${path.relative(process.cwd(), out)} (${(fs.statSync(out).size / 1024).toFixed(0)} KB); open evidence slots: ${open}`);
