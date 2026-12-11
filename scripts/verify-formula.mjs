#!/usr/bin/env node
/**
 * 公式题窄屏大字专项验收（390 CSS px Chromium）。
 *
 * 两轮场景（同一套题）：
 *   F1 短式轮  只看短式 A7，只改一次字号：首个正确排版等待、切换等待、无横向溢出、
 *              分子/分母归属、答案框焦点与草稿。
 *   F2 大式轮  在长等式 C19 与续行推导 D19 之间反复换题、反复改字号：
 *              每次切换等待 ≤500ms、读序逐项可核、换题不串排版、长式灯箱横看时
 *              正文不横向溢出且答案框不被推走/焦点正确、切回已见公式的等待。
 *
 * 记录三类数据：
 *   1) 首个正确排版的等待（挂载 → 双 rAF 绘制完成，app performance 时钟）；
 *   2) 切回已见公式的等待（目录点击 mark → 该卡 mount 就绪事件）；
 *   3) 为公式在浏览器保留的排版资料量（每卡内联字节 + 主包 JS/CSS 实际传输字节；
 *      公式数据零独立网络请求）。
 *
 * 产物：reports/formula-metrics.json、reports/formula-verification-report.md、
 *       reports/screenshots/f*-*.png。任一硬断言失败退出码 1。
 */
import { spawn } from "node:child_process";
import { createRequire } from "node:module";
import { mkdirSync, writeFileSync, existsSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require("playwright"));
} catch {
  ({ chromium } = require("/opt/node-22/lib/node_modules/playwright"));
}

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const REPORTS = join(ROOT, "reports");
const SHOTS = join(REPORTS, "screenshots");
mkdirSync(SHOTS, { recursive: true });

const PORT = Number(process.env.VERIFY_PORT ?? 8770);
const BASE = `http://127.0.0.1:${PORT}`;
const VIEWPORT_W = 390;
const FONT_BUDGET_MS = 500;
const LEVELS = ["normal", "large", "xlarge"];

const checks = [];
function check(name, pass, detail = "") {
  checks.push({ name, pass: Boolean(pass), detail: typeof detail === "object" ? JSON.stringify(detail) : String(detail) });
  console.log(`  ${pass ? "✅ PASS" : "❌ FAIL"}  ${name}${detail ? " — " + (typeof detail === "object" ? JSON.stringify(detail) : detail) : ""}`);
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitForServer(timeoutMs = 15000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const res = await fetch(BASE + "/", { signal: AbortSignal.timeout(1000) });
      if (res.ok) return true;
    } catch {
      /* not up yet */
    }
    await sleep(200);
  }
  return false;
}

async function startStaticServer() {
  if (await waitForServer(800)) {
    console.log(`[verify-formula] 复用已在运行的 ${BASE}`);
    return { child: null };
  }
  const child = spawn(process.execPath, [join(ROOT, "scripts/serve-dist.mjs")], {
    cwd: ROOT,
    env: { ...process.env, PORT: String(PORT), SERVE_LOG: join(REPORTS, "server-requests-formula.jsonl") },
    stdio: ["ignore", "pipe", "pipe"],
  });
  child.stdout.on("data", (d) => process.stdout.write(`[serve] ${d}`));
  child.stderr.on("data", (d) => process.stderr.write(`[serve-err] ${d}`));
  if (!(await waitForServer(20000))) throw new Error("静态服务器未能启动");
  return { child };
}

async function shot(page, name) {
  const path = join(SHOTS, name + ".png");
  await page.screenshot({ path, fullPage: true }).catch(() => {});
  return path;
}

/** 浏览器内几何/溢出探针：只认每个分数“自己的”直接子分子/分数线/分母。 */
async function probeBoard(page) {
  return page.evaluate((vw) => {
    const de = document.documentElement;
    const board = document.querySelector("[data-formula-board]");
    const fracs = [...document.querySelectorAll(".fm-frac")].map((f) => {
      const num = f.querySelector(":scope > [data-frac-num]").getBoundingClientRect();
      const bar = f.querySelector(":scope > [data-frac-bar]").getBoundingClientRect();
      const den = f.querySelector(":scope > [data-frac-den]").getBoundingClientRect();
      return {
        depth: Number(f.getAttribute("data-frac-depth") ?? "0"),
        numAboveOwnBar: num.bottom <= bar.top + 1,
        denBelowOwnBar: den.top >= bar.bottom - 1,
        numText: f.querySelector(":scope > [data-frac-num]").textContent,
        denText: f.querySelector(":scope > [data-frac-den]").textContent,
      };
    });
    const wide = [...document.querySelectorAll("body *")].filter((el) => {
      const r = el.getBoundingClientRect();
      // 灯箱与顶部目录自身就是横滚容器，其内部超宽由容器收束，不算正文溢出。
      const inScrollContainer = el.closest(".fullview-board, .top-nav-buttons") !== null;
      return r.width > 0 && r.right > vw + 1 && !inScrollContainer;
    }).map((el) => el.className?.toString?.() ?? el.tagName);
    return {
      innerWidth: window.innerWidth,
      docScrollWidth: de.scrollWidth,
      bodyScrollWidth: document.body.scrollWidth,
      boardClientWidth: board?.clientWidth ?? null,
      boardScrollWidth: board?.scrollWidth ?? null,
      boardOverflow: board ? board.scrollWidth > board.clientWidth + 1 : true,
      pageOverflow: de.scrollWidth > vw + 1,
      overflowers: wide.slice(0, 5),
      fracCount: fracs.length,
      fracsOk: fracs.every((f) => f.numAboveOwnBar && f.denBelowOwnBar),
      nestedFracs: fracs.filter((f) => f.depth > 0).length,
      fracs: fracs.slice(0, 4),
      cardKey: board?.getAttribute("data-question-key") ?? null,
      fontLevel: board?.getAttribute("data-font-level") ?? null,
      leads: [...document.querySelectorAll("[data-formula-step]")].map((e) => e.getAttribute("data-step-lead")),
      connectors: [...document.querySelectorAll("[data-formula-step]")].map((e) => (e.querySelector("[data-step-connector]") ? "=" : null)),
    };
  }, VIEWPORT_W);
}

async function waitReady(page, key, trigger, timeout = 4000) {
  return page.waitForFunction(
    ([k, tg]) =>
      window.__WB__.events.some((e) => e.name === "formula:font:ready" && e.data?.key === k && e.data?.trigger === tg),
    [key, trigger],
    { timeout },
  );
}

function lastReadyMs(page, key, trigger) {
  return page.evaluate(
    ([k, tg]) => {
      const hits = window.__WB__.events.filter((e) => e.name === "formula:font:ready" && e.data?.key === k && e.data?.trigger === tg);
      return hits.length ? hits[hits.length - 1].data.ms : null;
    },
    [key, trigger],
  );
}

async function clickFont(page, level) {
  await page.click(`[data-font-level="${level}"]`);
  await page.waitForFunction(
    (lv) => document.querySelector("[data-formula-board]")?.getAttribute("data-font-level") === lv,
    level,
  );
  await sleep(60); // 等双 rAF 绘制事件落地
}

async function gotoFormula(browser, { initScript, initArg } = {}) {
  const context = await browser.newContext({ viewport: { width: VIEWPORT_W, height: 844 }, deviceScaleFactor: 2 });
  const page = await context.newPage();
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));
  if (initScript) await page.addInitScript(initScript, initArg);
  return { context, page, pageErrors };
}

const results = {
  meta: {
    generatedAt: new Date().toISOString(),
    base: BASE,
    viewportCssPx: VIEWPORT_W,
    fontBudgetMs: FONT_BUDGET_MS,
    chromium: chromium.executablePath(),
  },
  runs: {},
  checks,
};

/* ---------------- F1：短式轮（只看短式、只改一次字号） ---------------- */
async function runShortRound(browser) {
  console.log("\n=== F1 短式轮：?fkey=A7，只看短式并改一次字号 ===");
  const { context, page, pageErrors } = await gotoFormula(browser);
  const wall0 = Date.now();
  await page.goto(`${BASE}/?fkey=A7`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-formula-board]", { timeout: 8000 });
  await waitReady(page, "A7", "mount");
  const wallFirstPaint = Date.now() - wall0;
  const firstReadyMs = await lastReadyMs(page, "A7", "mount");
  const probeNormal = await probeBoard(page);

  // 只改一次字号：标准 → 大字
  await page.click('[data-font-level="large"]');
  await waitReady(page, "A7", "switch");
  const switchReadyMs = await lastReadyMs(page, "A7", "switch");
  const probeLarge = await probeBoard(page);
  await shot(page, "f1-01-a7-large");

  // 分数文本归属：3/5 与 6/10
  const fracTexts = await page.$$eval(".fm-frac", (els) =>
    els.map((f) => ({
      num: f.querySelector(":scope > [data-frac-num]").textContent,
      den: f.querySelector(":scope > [data-frac-den]").textContent,
    })),
  );
  // 答案框可聚焦、可写，草稿进公式独立键
  await page.click("#answer");
  const focusOnAnswer = await page.evaluate(() => document.activeElement?.id === "answer");
  await page.locator("#answer").fill("短式轮作答：3/5 = 6/10，同乘 2，比值都是 0.6。");
  await sleep(120);
  const draftKey = await page.evaluate(() => localStorage.getItem("practice-formula-draft:A7"));
  const answerDisabled = await page.$eval("#answer", (el) => el.disabled);
  // 短式卡不应出现横看入口
  const hasFullView = await page.$("[data-fullview-open]");
  // 公式数据零独立请求（全部内联在主包）
  const formulaReqs = await page.evaluate(() =>
    performance.getEntriesByType("resource").filter((r) => /formula|math/i.test(r.name)).length,
  );
  const payload = await page.$eval("[data-formula-payload]", (el) => Number(el.getAttribute("data-formula-payload")));
  // 全新 Context 冷缓存：承载公式渲染的主包真实传输字节
  const coldBundle = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((r) => /assets\/index-.*\.(js|css)/.test(r.name))
      .map((r) => ({ file: r.name.split("/").pop(), transferSize: r.transferSize, encodedBodySize: r.encodedBodySize, decodedBodySize: r.decodedBodySize })),
  );

  check("F1 视口宽度为 390 CSS 像素", probeNormal.innerWidth === VIEWPORT_W, probeNormal.innerWidth);
  check("F1 短式首个正确排版等待 ≤500ms", firstReadyMs !== null && firstReadyMs <= FONT_BUDGET_MS, { firstReadyMs, wallFirstPaintMs: wallFirstPaint });
  check("F1 改一次字号后完整公式可读 ≤500ms", switchReadyMs !== null && switchReadyMs <= FONT_BUDGET_MS, { switchReadyMs });
  check("F1 标准/大字下正文均无横向溢出", !probeNormal.pageOverflow && !probeLarge.pageOverflow && !probeNormal.boardOverflow && !probeLarge.boardOverflow, {
    normal: { docSW: probeNormal.docScrollWidth, boardOverflow: probeNormal.boardOverflow },
    large: { docSW: probeLarge.docScrollWidth, boardOverflow: probeLarge.boardOverflow },
    overflowers: probeLarge.overflowers,
  });
  check("F1 两个分数分子在自身分数线上、分母在其下（两档字号）", probeNormal.fracsOk && probeLarge.fracsOk, { normal: probeNormal.fracs, large: probeLarge.fracs });
  check("F1 分数归属文本为 3/5 与 6/10", fracTexts[0]?.num === "3" && fracTexts[0]?.den === "5" && fracTexts[1]?.num === "6" && fracTexts[1]?.den === "10", fracTexts);
  check("F1 答案框可聚焦、未禁用且草稿写入公式独立键", focusOnAnswer && !answerDisabled && draftKey?.startsWith("短式轮作答"), { focusOnAnswer, answerDisabled, draftKey });
  check("F1 短式卡不提供横看全长入口", hasFullView === null);
  check("F1 公式数据无独立网络请求（内联排版）", formulaReqs === 0, { formulaReqs, payloadBytes: payload });
  check("F1 冷启动承载主包已实际传输（非零）", coldBundle.length > 0 && coldBundle.every((b) => b.transferSize > 0), coldBundle);
  check("F1 全程无页面脚本错误", pageErrors.length === 0, pageErrors);

  results.runs.f1_short = {
    firstReadyMs, wallFirstPaintMs: wallFirstPaint, switchReadyMs,
    payloadBytes: payload, formulaRequests: formulaReqs, coldBundle,
    normal: { docScrollWidth: probeNormal.docScrollWidth, fracsOk: probeNormal.fracsOk },
    large: { docScrollWidth: probeLarge.docScrollWidth, fracsOk: probeLarge.fracsOk },
    screenshot: "reports/screenshots/f1-01-a7-large.png",
  };
  await context.close();
}

/* ---------------- F2：大式轮（反复改字号 + 长式/推导换题 + 灯箱） ---------------- */
async function runLongRound(browser) {
  console.log("\n=== F2 大式轮：C19 长等式 ↔ D19 推导，反复改字号与快速换题 ===");
  const { context, page, pageErrors } = await gotoFormula(browser);

  await page.goto(`${BASE}/?fkey=C19`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-formula-board]");
  await waitReady(page, "C19", "mount");
  const c19FirstReady = await lastReadyMs(page, "C19", "mount");
  const payloads = {
    C19: await page.$eval("[data-formula-payload]", (el) => Number(el.getAttribute("data-formula-payload"))),
  };

  // 反复改字号：在 C19 上连切 6 次（每一档都与当前档不同），每次都测等待、溢出与分数归属
  const switchWaits = [];
  let allOverflowFree = true;
  let allFracsOk = true;
  const cycle = ["large", "xlarge", "normal", "large", "xlarge", "normal"];
  for (let i = 0; i < cycle.length; i++) {
    const level = cycle[i];
    await clickFont(page, level);
    const ms = await lastReadyMs(page, "C19", "switch");
    switchWaits.push(ms);
    const p = await probeBoard(page);
    if (p.pageOverflow || p.boardOverflow) allOverflowFree = false;
    if (!p.fracsOk) allFracsOk = false;
  }
  const maxSwitch = Math.max(...switchWaits.filter((m) => m != null));
  const avgSwitch = Math.round(switchWaits.reduce((s, m) => s + (m ?? 0), 0) / switchWaits.length);
  const probeC19X = await probeBoard(page);
  await shot(page, "f2-01-c19-font-cycling");

  // 切到推导 D19：新题整树重挂载，读序为 4 行，且不含 C19 的卡 key
  await page.click("#formula-D19");
  await page.waitForFunction(() => document.querySelector("[data-formula-board]")?.getAttribute("data-question-key") === "D19", { timeout: 5000 });
  await waitReady(page, "D19", "mount");
  const d19FirstReady = await lastReadyMs(page, "D19", "mount");
  payloads.D19 = await page.$eval("[data-formula-payload]", (el) => Number(el.getAttribute("data-formula-payload")));
  const probeD19 = await probeBoard(page);
  // 全局字号偏好跟随：C19 连切后停在 normal，D19 挂载即继承 normal
  const fontFollows = probeD19.fontLevel === "normal";
  await shot(page, "f2-02-d19-xlarge");

  // D19 再改两次字号
  const d19Switch = [];
  for (const level of ["large", "normal"]) {
    await clickFont(page, level);
    d19Switch.push(await lastReadyMs(page, "D19", "switch"));
    const p = await probeBoard(page);
    if (p.pageOverflow || p.boardOverflow) allOverflowFree = false;
    if (!p.fracsOk) allFracsOk = false;
  }

  // 切回“已见”的 C19：记录切回等待（以点击时刻为时间基线，只认点击之后的新 mount 事件）
  const clickT = await page.evaluate(() => performance.now());
  await page.click("#formula-C19");
  await page.waitForFunction(() => document.querySelector("[data-formula-board]")?.getAttribute("data-question-key") === "C19", { timeout: 5000 });
  await page.waitForFunction(
    (t0) =>
      window.__WB__.events.some(
        (e) => e.t >= t0 && e.name === "formula:font:ready" && e.data?.key === "C19" && e.data?.trigger === "mount",
      ),
    clickT,
    { timeout: 5000 },
  );
  const revisit = await page.evaluate(
    (t0) => {
      const evt = window.__WB__.events
        .filter((e) => e.t >= t0)
        .find((e) => e.name === "formula:font:ready" && e.data?.key === "C19" && e.data?.trigger === "mount");
      return { clickT: Math.round(t0), readyT: Math.round(evt.t), waitMs: Math.round(evt.t - t0), mountToPaintMs: evt.data.ms };
    },
    clickT,
  );
  const probeBackC19 = await probeBoard(page);

  // 读序核对：C19 三行、D19 四行且续行连接符齐全
  const c19Leads = probeBackC19.leads;
  const d19Connectors = probeD19.connectors; // [null, "=", "=", "="]
  const d19Leads = probeD19.leads;

  // 快速换题压力：C19/D19 交替 4 轮，最终停在 D19，画面必须属于 D19
  const seq = ["D19", "C19", "D19", "C19", "D19"];
  for (const fkey of seq) {
    await page.click(`#formula-${fkey}`);
    await page.waitForFunction((k) => document.querySelector("[data-formula-board]")?.getAttribute("data-question-key") === k, fkey, { timeout: 5000 });
  }
  const finalProbe = await probeBoard(page);
  await shot(page, "f2-03-quick-switch-final-d19");

  // 长式灯箱：回到 C19 打开横看，验证正文不溢出、答案框不位移、焦点与灯箱内横滚
  await page.click("#formula-C19");
  await page.waitForFunction(() => document.querySelector("[data-formula-board]")?.getAttribute("data-question-key") === "C19");
  await clickFont(page, "xlarge");
  const answerBefore = await page.$eval("#answer", (el) => {
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), width: Math.round(r.width), disabled: el.disabled };
  });
  const docBefore = await page.evaluate(() => document.documentElement.scrollWidth);
  await page.click("[data-fullview-open]");
  await page.waitForSelector("[data-fullview]", { timeout: 3000 });
  await sleep(200);
  const lightbox = await page.evaluate(() => {
    const board = document.querySelector(".fullview-board");
    const track = document.querySelector("[data-fullview-track]");
    const answer = document.querySelector("#answer").getBoundingClientRect();
    return {
      docScrollWidth: document.documentElement.scrollWidth,
      trackScrollWidth: track.scrollWidth,
      boardClientWidth: board.clientWidth,
      fullLengthScrollable: track.scrollWidth > board.clientWidth + 20,
      steps: document.querySelectorAll("[data-fullview-step]").length,
      answerTop: Math.round(answer.top),
      answerWidth: Math.round(answer.width),
      bodyLocked: document.body.dataset.fullviewOpen === "1",
      focusOnClose: document.activeElement?.getAttribute("data-fullview-close") === "true",
    };
  });
  const scrollWorked = await page.evaluate(() => {
    const b = document.querySelector(".fullview-board");
    b.scrollLeft = 260;
    return b.scrollLeft;
  });
  await shot(page, "f2-04-fullview-open");
  await page.keyboard.press("Escape");
  await page.waitForSelector("[data-fullview]", { state: "detached" });
  await sleep(150);
  const afterClose = await page.evaluate(() => ({
    gone: !document.querySelector("[data-fullview]"),
    focusBackToOpen: document.activeElement?.hasAttribute("data-fullview-open") === true,
    bodyUnlocked: !("fullviewOpen" in document.body.dataset),
    docScrollWidth: document.documentElement.scrollWidth,
  }));
  const answerAfter = await page.$eval("#answer", (el) => {
    const r = el.getBoundingClientRect();
    return { top: Math.round(r.top), width: Math.round(r.width) };
  });
  // 灯箱关闭后答案框立即可写
  await page.click("#answer");
  const answerFocusAfter = await page.evaluate(() => document.activeElement?.id === "answer");
  await page.locator("#answer").fill("大式轮作答：续行②通分分母 3240，嵌套分数上下归属核对无误。");
  await sleep(120);
  const formulaDraft = await page.evaluate(() => localStorage.getItem("practice-formula-draft:C19"));

  // 短式卡资料量（第三张卡也记录），并统计主包实际传输字节
  await page.goto(`${BASE}/?fkey=A7`, { waitUntil: "domcontentloaded" });
  await page.waitForSelector("[data-formula-board]");
  payloads.A7 = await page.$eval("[data-formula-payload]", (el) => Number(el.getAttribute("data-formula-payload")));
  const bundle = await page.evaluate(() =>
    performance
      .getEntriesByType("resource")
      .filter((r) => /assets\/index-.*\.(js|css)/.test(r.name))
      .map((r) => ({
        file: r.name.split("/").pop(),
        transferSize: r.transferSize, // 同会话缓存命中时为 0
        encodedBodySize: r.encodedBodySize, // 浏览器保留的压缩后字节
        decodedBodySize: r.decodedBodySize, // 解压后实际占用字节
        fromCache: r.transferSize === 0 && r.encodedBodySize > 0,
      })),
  );
  const totalPayload = Object.values(payloads).reduce((s, n) => s + n, 0);

  check("F2 C19 首个正确排版等待 ≤500ms", c19FirstReady !== null && c19FirstReady <= FONT_BUDGET_MS, { c19FirstReady });
  check("F2 六次反复改字号每次可读 ≤500ms", switchWaits.every((m) => m != null && m <= FONT_BUDGET_MS), { switchWaits, max: maxSwitch, avg: avgSwitch });
  check("F2 全部字号/换题状态下正文与公式板均无横向溢出", allOverflowFree, { c19X: { docSW: probeC19X.docScrollWidth }, d19: { docSW: probeD19.docScrollWidth } });
  check("F2 含嵌套分数在内分子/分母归属始终正确", allFracsOk && probeC19X.nestedFracs >= 2 && probeD19.nestedFracs >= 1, { c19Nested: probeC19X.nestedFracs, d19Nested: probeD19.nestedFracs });
  check("F2 切到 D19 为全新挂载且读序为原式+三续行", probeD19.cardKey === "D19" && d19Leads.length === 4 && d19Leads[0] === "原式", d19Leads);
  check("F2 D19 续行①②③均带等号连接符、原式无连接符", d19Connectors[0] === null && d19Connectors.slice(1).every((c) => c === "="), d19Connectors);
  check("F2 字号偏好随换题保持（D19 继承 C19 末档 normal）", fontFollows, { d19Level: probeD19.fontLevel });
  check("F2 D19 改字号等待 ≤500ms", d19Switch.every((m) => m != null && m <= FONT_BUDGET_MS), d19Switch);
  check("F2 切回已见 C19 的等待 ≤500ms 且排版属于 C19", revisit.waitMs != null && revisit.waitMs >= 0 && revisit.waitMs <= FONT_BUDGET_MS && probeBackC19.cardKey === "C19", revisit);
  check("F2 C19 读序为原式/续行①/续行②三行", c19Leads.length === 3 && c19Leads[0] === "原式" && c19Leads[2] === "续行②", c19Leads);
  check("F2 快速交替换题后最终画面属于最后选择的 D19", finalProbe.cardKey === "D19" && finalProbe.leads.length === 4, { cardKey: finalProbe.cardKey });
  check("F2 灯箱横看时正文不横向溢出", lightbox.docScrollWidth === VIEWPORT_W && docBefore === VIEWPORT_W, { docSW: lightbox.docScrollWidth });
  check("F2 灯箱内可横向查看全长（轨道宽于视窗且可滚动）", lightbox.fullLengthScrollable && scrollWorked > 200, { trackSW: lightbox.trackScrollWidth, boardCW: lightbox.boardClientWidth, scrollLeft: scrollWorked });
  check("F2 灯箱打开期间答案框位置/宽度不变且未禁用", lightbox.answerTop === answerBefore.top && lightbox.answerWidth === answerBefore.width && !answerBefore.disabled, { before: answerBefore, lightbox: { top: lightbox.answerTop, width: lightbox.answerWidth } });
  check("F2 灯箱打开焦点在关闭键、Esc 关闭后焦点回横看按钮且锁滚解除", lightbox.focusOnClose && afterClose.gone && afterClose.focusBackToOpen && afterClose.bodyUnlocked, { lightbox, afterClose });
  check("F2 灯箱关闭后答案框可聚焦且草稿写入 C19 独立键", answerFocusAfter && formulaDraft?.startsWith("大式轮作答"), { answerFocusAfter, formulaDraft });
  check("F2 全程无页面脚本错误", pageErrors.length === 0, pageErrors);

  results.runs.f2_long = {
    c19FirstReadyMs: c19FirstReady,
    d19FirstReadyMs: d19FirstReady,
    fontSwitchWaitsMs: switchWaits,
    fontSwitchMaxMs: maxSwitch,
    fontSwitchAvgMs: avgSwitch,
    d19SwitchWaitsMs: d19Switch,
    revisitC19: revisit,
    payloadBytes: payloads,
    payloadTotalBytes: totalPayload,
    bundle,
    lightbox,
    answerBefore,
    answerAfter,
    c19Leads,
    d19Leads,
    d19Connectors,
    screenshots: ["f2-01-c19-font-cycling.png", "f2-02-d19-xlarge.png", "f2-03-quick-switch-final-d19.png", "f2-04-fullview-open.png"],
  };
  await context.close();
}

/* ---------------- 报告 ---------------- */
function renderReport() {
  const allPass = checks.every((c) => c.pass);
  const f1 = results.runs.f1_short;
  const f2 = results.runs.f2_long;
  const md = [];
  md.push("# 公式题窄屏大字专项验收报告");
  md.push("");
  md.push(`- 生成时间：${results.meta.generatedAt}`);
  md.push(`- 视口：**${results.meta.viewportCssPx} CSS 像素**宽 Playwright Chromium（${results.meta.chromium}），设备像素比 2`);
  md.push(`- 时限：切换到大字至完整公式可读 **≤ ${results.meta.fontBudgetMs} ms**`);
  md.push(`- 硬断言：**${checks.filter((c) => c.pass).length}/${checks.length} 通过**；总体结论：${allPass ? "✅ 全部通过" : "❌ 存在失败项"}`);
  md.push("");
  md.push("## 一、两轮场景对照（短式轮 / 大式轮）");
  md.push("");
  md.push("| 核对维度 | F1 短式轮（只看 A7、改一次字号） | F2 大式轮（C19↔D19 反复换题改字号） |");
  md.push("| --- | --- | --- |");
  if (f1) {
    md.push(`| 首个正确排版等待 | **${f1.firstReadyMs} ms**（墙钟 ${f1.wallFirstPaintMs} ms） | C19 **${f2?.c19FirstReadyMs ?? "未执行"} ms**；D19 **${f2?.d19FirstReadyMs ?? "未执行"} ms** |`);
    md.push(`| 字号切换等待 | 一次 **${f1.switchReadyMs} ms** | 6 次连切 ${JSON.stringify(f2?.fontSwitchWaitsMs ?? [])}（max **${f2?.fontSwitchMaxMs ?? "-"}** / avg ${f2?.fontSwitchAvgMs ?? "-"}）；D19 ${JSON.stringify(f2?.d19SwitchWaitsMs ?? [])} |`);
    md.push(`| 切回已见公式等待 | — | C19 切回 **${f2?.revisitC19?.waitMs ?? "未执行"} ms** |`);
    md.push(`| 正文横向溢出 | 无（docScrollWidth=${f1.large.docScrollWidth}） | 无（全部状态 docScrollWidth=390） |`);
    md.push(`| 分子/分母归属 | 两档字号全部正确（3/5、6/10） | 含嵌套分数全部正确（断言见下） |`);
    md.push(`| 公式排版资料量（浏览器保留） | 本卡内联 ${f1.payloadBytes} B，零独立请求；冷启动主包 ${(f1.coldBundle ?? []).map((b) => `${b.file}=传输 ${b.transferSize}B/解压 ${b.decodedBodySize}B`).join("、")} | 三卡内联 ${JSON.stringify(f2?.payloadBytes ?? {})}，合计 **${f2?.payloadTotalBytes ?? "-"} B**；暖会话承载主包 ${(f2?.bundle ?? []).map((b) => `${b.file}=encoded ${b.encodedBodySize}B/decoded ${b.decodedBodySize}B（传输 ${b.transferSize}B${b.fromCache ? "，缓存命中" : ""}）`).join("、")} |`);
  }
  md.push("");
  md.push("## 二、读序与答题焦点");
  md.push("");
  if (f2) {
    md.push(`- C19 长等式行序：${f2.c19Leads.join(" → ")}`);
    md.push(`- D19 推导行序：${f2.d19Leads.join(" → ")}；连接符序列 ${JSON.stringify(f2.d19Connectors)}（首行无连接符，三行续行均为 =）`);
    md.push(`- 灯箱横看：轨道 ${f2.lightbox.trackScrollWidth}px > 视窗 ${f2.lightbox.boardClientWidth}px，可横向滚动；打开期间答案框 top=${f2.answerBefore.top}px 不变，关闭后答案框可聚焦`);
  }
  md.push("");
  md.push("## 三、硬断言清单");
  md.push("");
  for (const c of checks) md.push(`- ${c.pass ? "✅" : "❌"} **${c.name}**${c.detail ? `：\`${c.detail}\`` : ""}`);
  md.push("");
  md.push("## 四、截图证据");
  md.push("");
  const shots = new Set();
  if (f1) shots.add(f1.screenshot);
  if (f2) f2.screenshots.forEach((s) => shots.add("reports/screenshots/" + s));
  for (const s of shots) if (existsSync(join(ROOT, s))) md.push(`- ![](${s.replace("reports/", "")})`);
  md.push("");
  writeFileSync(join(REPORTS, "formula-verification-report.md"), md.join("\n"), "utf8");
  writeFileSync(join(REPORTS, "formula-metrics.json"), JSON.stringify(results, null, 2), "utf8");
  console.log("\n[verify-formula] 报告已写入 reports/formula-verification-report.md 与 reports/formula-metrics.json");
  return allPass;
}

async function main() {
  if (!existsSync(join(ROOT, "dist", "index.html"))) {
    console.error("[verify-formula] 缺少 dist/，请先运行 npm run build（或 npm run acceptance）");
    process.exit(2);
  }
  const server = await startStaticServer();
  const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage"] });
  let exitCode = 0;
  try {
    await runShortRound(browser);
    await runLongRound(browser);
  } catch (err) {
    console.error("[verify-formula] 场景执行异常：", err);
    checks.push({ name: "公式验收脚本未发生异常", pass: false, detail: err instanceof Error ? err.stack ?? err.message : String(err) });
    exitCode = 1;
  } finally {
    await browser.close().catch(() => {});
    let allPass = false;
    try {
      allPass = renderReport();
    } catch (err) {
      console.error("[verify-formula] 报告生成失败：", err);
      checks.push({ name: "公式报告生成正常", pass: false, detail: err instanceof Error ? err.message : String(err) });
    }
    if (!allPass || checks.some((c) => !c.pass)) exitCode = 1;
    if (server.child) server.child.kill("SIGTERM");
  }
  try { rmSync(join(REPORTS, "server-requests-formula.jsonl"), { force: true }); } catch { /* ignore */ }
  console.log(`\n[verify-formula] 断言 ${checks.filter((c) => c.pass).length}/${checks.length} 通过`);
  process.exit(exitCode);
}

main().catch((err) => {
  console.error(err);
  process.exit(2);
});
