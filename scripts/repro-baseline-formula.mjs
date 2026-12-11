#!/usr/bin/env node
/**
 * 附件旧版 case=4 公式缺陷复现（390 CSS px）。
 *
 * 旧 src/math.ts 的两处确定性问题：
 *  1) 大字按钮执行 `mfrac.append(mfrac.children[0])`：把分子行移动成分数的最后一个子节点，
 *     分子落到分母之后（上下错位）；
 *  2) 长式是一整条 white-space:nowrap 的 MathML，390px 下分数线/数字伸出屏外，正文横向溢出。
 *
 * 证据写入 reports/baseline-formula-defect.json 与 reports/screenshots/baseline-formula-*.png。
 */
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
try { ({ chromium } = require("playwright")); }
catch { ({ chromium } = require("/opt/node-22/lib/node_modules/playwright")); }

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SHOTS = join(ROOT, "reports", "screenshots");
mkdirSync(SHOTS, { recursive: true });
const OLD = "http://127.0.0.1:8765";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
const ctx = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2 });
const page = await ctx.newPage();
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

await page.goto(`${OLD}/?case=4`, { waitUntil: "domcontentloaded" });
await page.waitForSelector("#formula math", { timeout: 8000 });
await sleep(200);

// —— 缺陷 1：大字切换搬动 mfrac 子节点 ——
const before = await page.evaluate(() => {
  const f = document.querySelector("#formula mfrac");
  return {
    childTagOrder: [...f.children].map((c) => c.tagName),
    firstChildText: f.firstElementChild.textContent,
    childCount: f.children.length,
  };
});
await page.screenshot({ path: join(SHOTS, "baseline-formula-1-before-large.png"), fullPage: true });
await page.click("#large");
await sleep(150);
const after = await page.evaluate(() => {
  const f = document.querySelector("#formula mfrac");
  return {
    childTagOrder: [...f.children].map((c) => c.tagName),
    firstChildText: f.firstElementChild.textContent,
    lastChildText: f.lastElementChild.textContent,
    childCount: f.children.length,
  };
});
await page.screenshot({ path: join(SHOTS, "baseline-formula-2-after-large-misplaced.png"), fullPage: true });
const numeratorMoved = before.firstChildText !== after.firstChildText && after.lastChildText === before.firstChildText;

// —— 缺陷 2：长式在 390px 下横向溢出 ——
await page.click("#long");
await sleep(200);
const overflow = await page.evaluate(() => {
  const de = document.documentElement;
  const formula = document.querySelector("#formula");
  const math = document.querySelector("#formula math");
  return {
    viewport: window.innerWidth,
    docScrollWidth: de.scrollWidth,
    pageHorizontalOverflow: de.scrollWidth > window.innerWidth + 1,
    formulaWidth: Math.round(formula.getBoundingClientRect().width),
    mathScrollWidth: math.scrollWidth,
    nowrap: getComputedStyle(math).whiteSpace,
  };
});
await page.screenshot({ path: join(SHOTS, "baseline-formula-3-long-overflow.png"), fullPage: true });

const record = {
  oldSampleHost: `${OLD}/?case=4`,
  viewportCssPx: 390,
  defect1_numeratorRelocation: {
    before: { firstChildText: before.firstChildText, childTagOrder: before.childTagOrder, childCount: before.childCount },
    afterLargeClick: { firstChildText: after.firstChildText, lastChildText: after.lastChildText, childTagOrder: after.childTagOrder, childCount: after.childCount },
    reproduced: numeratorMoved,
    explanation: "旧 math.ts 在大字回调中执行 mfrac.append(mfrac.children[0])，分子行被挪到分母行之后，分子/分母上下错位",
  },
  defect2_longFormulaHorizontalOverflow: {
    ...overflow,
    reproduced: overflow.pageHorizontalOverflow,
    explanation: "长式为单条 white-space:nowrap 的 MathML，390px 宽下伸出屏外，正文产生横向滚动",
  },
  pageErrors: errors,
};
writeFileSync(join(ROOT, "reports", "baseline-formula-defect.json"), JSON.stringify(record, null, 2), "utf8");
console.log(JSON.stringify(record, null, 2));
await browser.close();
console.log(numeratorMoved && overflow.pageHorizontalOverflow ? "BASELINE DEFECTS REPRODUCED" : "REPRO INCOMPLETE");
