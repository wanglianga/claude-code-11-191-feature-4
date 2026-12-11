# 平板数学练习册（React + TypeScript + Vite · 可重建 · 可静态托管）

学生用平板从**目录或题号入口**直接答题的练习册。先针对附件旧版样本的三个真实缺陷重做，再补齐本批次的**窄屏大字公式题**能力：

1. **题干已可读、答案框却不能操作**——旧版打开任意题都会 `await` 硬编码的 `geometry.svg`（1.08 MB），乙册文字题的答案框也被题图下载阻塞（实测在 5 Mbps/100ms 下约 3.2 s 才解禁）。
2. **同号两题草稿串题**——甲册 A19 与乙册 B19 都是第 19 题；旧版用模块级可变 `key` + 图片续体缺少代际校验，从 A19 切到 B19 后，迟来的 A19 续体会把 A19 草稿填进眼前的 B19 输入框，并把 A19 题图插到 B19 页面（已在附件旧版上确定性复现，证据见 `reports/screenshots/baseline-old-race3-bug.png`）。
3. **几何题图整包早下载、两处细参考线无法按需辨认**——旧版一次性下载完整 1.08 MB SVG。
4. **窄屏大字下公式错位、长式伸出屏外（本批次）**——附件 `?case=4` 的旧 `math.ts` 在大字回调里执行 `mfrac.append(mfrac.children[0])`，把**分子节点搬到分母之后**（`3/5` 大字后变成 `5/3`，已确定性复现，见 `reports/screenshots/baseline-formula-2-after-large-misplaced.png`）；长式又是一整条 `white-space:nowrap` 的 MathML，390 CSS px 下 `documentElement.scrollWidth=862`，分数线伸出屏外。

本交付的对应实现：

- 答案框随题目视图首帧渲染且**永不被题面/题图加载禁用**；草稿每次输入即时写入按题隔离的 `localStorage` 键 `practice-draft:<题号>`（沿用公开样本键约定，A19/B19 天然分键）。
- App 以 `key={questionKey}` 重挂载答题视图，草稿初始值同步从本题键恢复；题面 JSON 与题图层加载全部带取消/卸载守卫，迟到续体不可能再写当前视图。
- 甲册 A19 几何题图按公开样本 `geometry.svg`（SHA-256 `7b597135…c77`，字节级一致）做**构建期分层**：轻量全图概览（抽稀波线 + 两条原样参考线）+ 参考线①/②两个远距区域的全分辨率裁剪层，按需加载、会话内内存去重、回看零重复传输。两条参考线的公开样本线型（`#16516c`、实线、`stroke-width=4`；① 上升 `／` 路径 `M32 380 L520 58`，② 下降 `＼` 路径 `M32 58 L520 380`）在所有层中精确保留。
- **公式题改为结构化数据渲染**（`src/data/formulas.ts` + `src/components/FormulaView.tsx`）：分子、分母在数据层就是两个互不相交的节点数组，渲染成原子 flex 分数列；三档字号（标准/大字/特大字）只切换 board 上的一个 CSS 变量、**绝不搬移 DOM 节点**，分子分母上下归属在任何字号下都不变。长等式/续行推导按「原式 → 续行①…」分行、行首带等号连接符，读序可逐项核实；长式「横看全长」在 `position:fixed` 灯箱内横向滚动，正文不横向溢出、答案框不位移。公式数据全部内联主包，运行期零公式请求。
- 支持交答案与「已交答案核对」面板；可选的本机演示学生账号仅用于提交署名。

---

## 1. 环境与快速开始

运行时：Node.js 22（本容器固定入口 `/opt/node-22/bin/node`、`/opt/node-22/bin/npm`，默认 PATH 已指向）；构建仅需 npm 依赖。验收脚本使用已预装的 Playwright Chromium（`~/.cache/ms-playwright/chromium-1255`）。

```sh
# 1) 安装依赖（npm 已配置 https://registry.npmmirror.com）
npm ci            # 或 npm install

# 2) 本地开发（Vite，http://127.0.0.1:5173）
npm run dev

# 3) 生产构建（prebuild 会先重新生成分层题图；产物在 dist/，base=./ 可放任意静态子路径）
npm run build

# 4) 零依赖静态托管 dist/（http://127.0.0.1:8770，请求日志写入 reports/server-requests.jsonl）
npm run serve

# 5) 公式题窄屏大字专项验收（390 CSS px，两轮场景；需先 build）
npm run verify:formula

# 6) 在附件旧版 release/ 上复现旧公式缺陷（先另开 .fixture 的 sample_host.py，端口 8765）
npm run repro:baseline-formula
```

### Docker 一键启动（交付要求）

```sh
docker compose up --build
# 打开 http://127.0.0.1:8080 （compose 默认只绑定 127.0.0.1；平板局域网访问可把端口改为 "8080:8080"）
```

镜像为多阶段构建：`node:22-bookworm-slim` 执行 `npm ci && npm run build`，运行期用 `nginx:1.27-alpine` 托管 `dist/`（含 gzip、哈希资源一年 immutable 缓存、HTML no-cache、健康检查）。配置见 `Dockerfile`、`docker/nginx.conf`、`docker-compose.yml`。

> 说明：本验收隔离容器内没有 `docker` CLI 与 `/var/run/docker.sock`，因此 Docker 镜像未在该容器内实际构建；镜像内的构建步骤与本机已实际执行的 `npm ci` / `npm run build` 完全一致，静态产物与浏览器验收均在本机真实运行（见第 5 节）。

---

## 2. 测试账号

本应用是**纯前端静态练习册**，答题与草稿不依赖后端，验收脚本使用**空缓存匿名会话**，无需登录。

页头右上角「本机平板（免登录）」提供可选的演示学生切换（纯前端 mock，仅用于提交记录署名，不影响草稿键与验收）：

| 账号 | 口令 | 姓名 / 设备 |
| --- | --- | --- |
| `student01` | `workbook123` | 林小甲 · 平板 01 |
| `student02` | `workbook123` | 林小乙 · 平板 02 |

也可直接点账号卡片登录；「退出，回到本机平板模式」清除 `wb:student:v1`。

---

## 3. 入口与页面约定

- 常驻目录按钮（与样本同 id）：`#A7` 甲册第 7 题、`#A19` 甲册第 19 题、`#B19` 乙册第 19 题；公式题按钮 `#formula-A7|#formula-C19|#formula-D19`，首页卡片 `[data-formula-entry]`。
- 首页目录大卡片 `[data-entry="A7|A19|B19"]` 与「册别 + 题号」直达表单（支持 甲7 / 甲19 / 乙19，裸题号 19 需配合册别——两册同号）。
- URL 直达（与附件样本约定一致）：
  - `http://127.0.0.1:8770/?key=B19` —— 直达乙册第 19 题文字题（性能验收入口）
  - `http://127.0.0.1:8770/?key=A19` —— 直达甲册第 19 题几何题
  - `http://127.0.0.1:8770/?key=A7` —— 甲册第 7 题文字题
  - `http://127.0.0.1:8770/?fkey=A7` —— 公式短式卡（普通短公式 `3/5 = 6/10`）
  - `http://127.0.0.1:8770/?fkey=C19` —— 公式长等式卡（嵌套分数、超过一行、原式+两续行）
  - `http://127.0.0.1:8770/?fkey=D19` —— 公式续行推导卡（嵌套分数、原式+三续行，含续行后原式顺序）
  - `?measure=1` —— 显示右下角实时测量面板（关键时间标记与题图字节），完整数据在 `window.__WB__`
- 公式题 DOM 契约：`[data-formula-viewer="<卡>"]`、`[data-formula-board][data-font-level="normal|large|xlarge"][data-question-key]`、`[data-font-level]` 字号按钮、`[data-fullview-open]` 横看按钮（短式卡无此按钮）、`[data-fullview]` 全长灯箱、`[data-formula-step][data-step-lead]` 分步行、`[data-step-connector]` 续行连接符、`.fm-frac` 原子分数（`:scope>[data-frac-num|data-frac-bar|data-frac-den]` 直接子分子/分数线/分母）、`[data-formula-payload]` 内联排版字节。
- 关键 DOM 契约：`#heading`（题目标题）、`#prompt`（题干）、`#answer`（文本域，**无 disabled**）、`#submit`（交答案）、`#message`（aria-live 状态）、`#diagram[data-figure-viewer]`（几何题图容器）、`[data-line-focus="1|2"]`、`[data-view="full|intersection"]`、`[data-review-panel]`。
- 存储：文字/几何草稿 `practice-draft:<KEY>`（纯文本）；**公式草稿独立键 `practice-formula-draft:<卡>`**（与文字题 A7 不串）；提交镜像 `practice-submitted:<KEY> = "<KEY> | <答案>"`；完整提交历史 `wb:submissions:v1`；公式提交 `wb:formula-submissions:v1`；公式字号偏好 `wb:formula-font:v1`；学生 `wb:student:v1`。

---

## 4. 几何题图分层与流量预算

构建器 `scripts/build-figure-layers.mjs` 解析公开样本 `public/lessons/geometry.svg`（242 条每条 320 点的淡色波曲线 + 末尾两条参考线路径），确定性生成：

| 层 | 文件 | 实测字节 | 内容 / 何时请求 |
| --- | --- | --- | --- |
| 全图概览 | `public/figure/a19-overview.svg` | 132,532 | 背景 + 每 8 点抽稀的 242 条波线 + 两条精确参考线 + 样本标题；进入 A19 即加载，支撑「题图可辨」 |
| 参考线①明细 | `public/figure/a19-line-1.svg` | 432,943 | 窗口 `[300,0,260,200]`（右上，仅含 ① `／` 上臂）内**全分辨率**波线裁剪 + 线①原样路径；首次点「参考线①」才请求 |
| 参考线②明细 | `public/figure/a19-line-2.svg` | 398,427 | 窗口 `[0,0,260,200]`（左上，仅含 ② `＼` 上臂，与①窗口中心相距约 300 单位）；跳到远处第二条才请求 |
| 完整清晰基准 | `public/lessons/geometry.svg` | 1,084,162 | 公开样本原图（构建输入与预算标尺；应用正常流程不请求它） |

预算核对（构建器与验收脚本双重计算）：

- 首次只到达参考线①时累计题图资料 = 132,532 + 432,943 = **565,475 B = 完整清晰图的 52.2%**， ≤ 2/3 上限 **722,774 B** ✅
- 跳到线②新增 **398,427 B**；回看线①命中应用内 Promise 缓存，**0 新字节、0 新请求**。
- 运行期字节以 CDP `Network.dataReceived` 与浏览器 PerformanceObserver 双重采集；清单见 `public/figure/figure-manifest.json` 与 `src/data/figure-layers.generated.ts`（自动生成，勿手改）。

---

## 5. 验证方式与实测结论（均为实际执行结果）

一键验收（会先构建，再用**空缓存全新 Chromium Context + CDP 5 Mbps / 100ms** 跑五组文字/几何场景，并用 **390 CSS px 视口**跑公式题两轮场景）：

```sh
npm run acceptance
# 等价于：npm run build && npm run verify && npm run verify:formula
# 文字/几何产物：reports/verification-report.md、reports/metrics.json、reports/screenshots/r*.png
# 公式专项产物：reports/formula-verification-report.md、reports/formula-metrics.json、
#               reports/screenshots/f1-*.png、f2-*.png
```

单独跑验收（需先 `npm run build`；可用 `VERIFY_PORT=8770` 改端口）：`npm run verify`；只跑公式两轮：`npm run verify:formula`。

### 5.1 公式题窄屏大字专项（390 CSS px，两轮场景）

题目要求的两轮在同一套三张公式卡（A7 短式 / C19 长等式 / D19 续行推导）上执行：

- **F1 短式轮**：只打开短式 `?fkey=A7`，全程只改一次字号（标准→大字）。
- **F2 大式轮**：在长等式 C19 与推导 D19 之间反复换题、连切 6 次字号，并打开长式「横看全长」灯箱。

最近一次运行（2026-12-11，390 CSS px Chromium，退出码 0）：**28/28 硬断言通过**。关键实测（app `performance.now()` 时钟；时限 500 ms；数值为最近一轮，逐轮原始数据见 `reports/formula-metrics.json`）：

| 验收项 | 要求 | 实测 | 结论 |
| --- | --- | --- | --- |
| F1 短式首个正确排版等待 | ≤ 500 ms | **294 ms**（墙钟 729 ms） | ✅ |
| F1 改一次字号到完整可读 | ≤ 500 ms | **30 ms** | ✅ |
| F2 C19/D19 首个正确排版 | ≤ 500 ms | C19 **90 ms**、D19 **31 ms** | ✅ |
| F2 六次连切字号每次可读 | 每次 ≤ 500 ms | 31/30/28/27/28/28，max **31 ms**（avg 29） | ✅ |
| F2 切回已见 C19 的等待 | ≤ 500 ms | **60 ms**（点击时刻→新 mount 绘制事件） | ✅ |
| 正文横向溢出（两轮全部卡×字号×灯箱态） | 不得溢出 | `documentElement.scrollWidth` 恒为 **390**，公式板 `scrollWidth≤clientWidth` | ✅ |
| 分子/分母归属（含嵌套分数） | 切字号不得改变 | 全部 `.fm-frac` 直接子分子在自身分数线上、分母在其下；C19 嵌套 4 处、D19 嵌套 1 处全对 | ✅ |
| 长式/推导读序 | 可逐项核实 | C19 `原式→续行①→续行②`；D19 `原式→续行①→②→③`，连接符序列 `[null,"=","=","="]`（原式无、续行均为 =） | ✅ |
| 长式单独横看 | 正文不溢出、答案框不被推走、焦点正确 | 灯箱轨道 824 px > 视窗 362 px 可横滚；打开期间答案框 top/width 零变化；焦点进关闭键，Esc 后回横看按钮并解锁正文滚动 | ✅ |
| 快速换题不串排版 | 新题替换前题 | 交替 5 次后画面属于最后选择的 D19；按 `key` 整树重挂载，board 的 `data-question-key` 与当前题一致 | ✅ |
| 为公式保留的排版资料量 | 记录 | 三卡内联数据合计 **5,002 B**（A7 503 / C19 2,514 / D19 1,985），**零独立公式请求**；冷启动承载主包 JS 传输 230,994 B、CSS 19,555 B（暖会话命中缓存传输 0 B） | ✅ |

完整断言与截图见 `reports/formula-verification-report.md`：`f1-01-a7-large.png`（短式大字）、`f2-01-c19-font-cycling.png`（长等式特大字）、`f2-02-d19-xlarge.png`（推导）、`f2-04-fullview-open.png`（全长灯箱）。

### 5.2 文字题/几何题五组场景

最近一次完整运行（2026-12-10，`npm run acceptance`，退出码 0）：**39/39 硬断言通过**。关键实测（app `performance.now()` 时钟，原点=导航开始；节流 625,000 B/s、RTT 100ms）：

| 验收项 | 要求 | 实测 | 结论 |
| --- | --- | --- | --- |
| 流程① 空缓存直达 `?key=B19`，打开→第一笔草稿实际保存 | ≤ 1.5 s | 答案框就绪 686 ms；**首笔保存 764 ms** | ✅ |
| 流程① 首写前/全程几何题图下载 | 不得完整下载未打开的题图 | 图相关请求 **0**、字节 **0**（B19 根本不挂载题图查看器，也无任何预取） | ✅ |
| 流程② 目录先写 B19 再点 A19：选择→答案可写 | 与题图可辨合计 ≤ 3 s | A19 答案可写延迟 **8 ms**（点击到标记）；答案框全程无 disabled | ✅ |
| 流程② 选择 A19→题图可辨 | ≤ 3 s | 概览层 132,532 B 到达并双 rAF 渲染标记 **355 ms** | ✅ |
| 线①首次能看清 | 记录时间/资料 | 点击→明细 ready **839 ms**；像素探针 slope=**−0.659**（理论 −322/488）判定 `slash`，6,430 个参考线色像素；累计 **565,475 B = 52.2%** ≤ 2/3 | ✅ |
| 跳到远处线② | 记录新增时间/资料 | 点击→ready **765 ms**（墙钟 1,356 ms）；新增 **398,427 B**；像素 slope=**+0.659** 判定 `backslash`，6,417 像素 | ✅ |
| 回看线①是否重复传输 | 不应重复 | 字节增量 **0**、请求增量 **0**、内存缓存命中标记 1 次 | ✅ |
| 流程③ A19 图尚在加载（人为延迟概览 1.5 s）时返回同号 B19 | 草稿/画面不串 | 切换时图状态=`loading`；返回后画面为乙册题干且无图；输入文本只写入 `practice-draft:B19`；预置的 A19 草稿原样保留；再回 A19 正确恢复 A19 草稿 | ✅ |
| 流程③ 自然竞态（不加延迟，纯节流）复测 | 同上 | 全部归属正确（r4 组 7 项断言全过） | ✅ |
| 对照轮：始终留 B19 连续写三次 | 记录空闲传输 | 三次保存标记 1,038 / 2,696 / 4,340 ms（相对导航）；每次写后 1.5 s 空闲窗口传输增量均为 **0 B**；刷新后恢复第三次内容；零几何请求 | ✅ |
| 草稿归属 / 已交核对 | 两题独立、可核对 | R2 中 B19、A19 草稿互相独立恢复；登录 `student01` 后两题提交均进入核对面板并带署名「林小甲」；`practice-submitted:*` 镜像正确 | ✅ |

三种操作的「浏览器实际画面 / 草稿归属 / 两次可写入时间 / 各阶段资料」逐项核对表与全部断言明细见 **`reports/verification-report.md`**；每阶段截图在 `reports/screenshots/`，其中关键证据：

- `r1-01-b19-written.png`：流程①文字题画面；
- `r2-02-a19-overview.png` / `r2-03-line1.png` / `r2-04-line2.png` / `r2-05-revisit-line1.png`：整图与两处参考线；
- `r2-07-review-both-submitted.png`：两题已交答案核对；
- `r3_race_loading-02-b19-after-return.png`：加载中返回 B19 后的正确画面（与旧版 `baseline-old-race3-bug.png` 形成对照）；
- `r0-02-control-reload-restore.png`：三次连写后刷新恢复。

### 手工验证建议（与自动化同路径）

```sh
npm run build && npm run serve     # 或 docker compose up --build
# Chromium DevTools：Network 节流选 5 Mbps / RTT 100ms，勾选 Disable cache（或用隐身窗口）
# 1) 打开 /?key=B19，立即输入 —— 状态栏应在 1.5s 内出现“草稿已自动保存 · B19”，Network 无 figure/ 请求
# 2) 点目录“甲册第 19 题” —— 约 0.4s 内概览可辨、答案框可写；点“参考线①/②”观察按需请求与字节
# 3) A19 加载中点“乙册第 19 题”快速切回 —— 输入只进 B19；可在 Application→Local Storage 核对两个键
```

公式题手工核对（DevTools 切设备工具栏，宽度设 **390px**）：

```sh
# 1) 打开 /?fkey=A7，点“大字”——3/5、6/10 的分子仍在上、分母仍在下；document.documentElement.scrollWidth 恒为 390
# 2) 打开 /?fkey=C19，连点“大字/特大字/标准字号”——嵌套分数归属不变，页面只向下长高、不出现横向滚动条
# 3) 点“横看全长”——在弹出灯箱内左右滑动看整条原式；背后答案框位置不动，Esc 关闭后焦点回到“横看全长”，可直接写答案
# 4) 顶部目录在“公式·超长等式 / 续行推导”间快速互切——行首标注随之整体替换，Application→Local Storage
#    中 practice-formula-draft:C19 与 :D19 各自独立；刷新后字号偏好（wb:formula-font:v1）与草稿均保持
```

---

## 6. 旧版缺陷复现（附件样本，已实际执行）

附件 `/task-input/fixture.zip` 解包在工作区 `.fixture/`（题目环境附件，不参与本交付构建，已在 `.dockerignore` 排除）。按其 README 运行旧宿主 `python sample_host.py`（8765，对 `geometry.svg` 额外加 220 ms 延迟）与旧 `release/`，在相同节流 + 预置两个草稿下，用 Playwright 确定性复现了串题：最终画面标题/题干是「乙册第 19 题」，答案框却是 `甲册A19迟到草稿-串题铁证`，页面还插入了 A19 几何图（`reports/screenshots/baseline-old-race3-bug.png`，结构化记录 `reports/baseline-old-defect.json`）。本交付的验收脚本 R3/R4 以同样的竞态模式验证新实现不再出现该问题。

### 6.1 旧版公式缺陷复现（附件 `?case=4`，已实际执行）

在同一旧宿主上打开 `http://127.0.0.1:8765/?case=4`（390 CSS px），运行 `npm run repro:baseline-formula` 确定性复现两个公式缺陷（结构化记录 `reports/baseline-formula-defect.json`）：

1. **大字搬动分子（上下错位）**：旧 `src/math.ts` 的大字回调对每个 `mfrac` 执行 `fragment.append(fragment.children[0])`。点击「大字模式」后，短式 `3/5 = 6/10` 的分子被搬到分母之后——DOM 首子节点由 `3` 变成 `5`、末子节点变成 `3`，画面显示成 `5/3 = 10/6`（`reports/screenshots/baseline-formula-2-after-large-misplaced.png`）。
2. **长式伸出屏外（横向溢出）**：点「查看长式」后，整条 `white-space:nowrap` 的 MathML 实测 `documentElement.scrollWidth = 862`（视口仅 390），分数线与数字伸出屏外、正文出现横向滚动（`reports/screenshots/baseline-formula-3-long-overflow.png`）。

新实现的对照保证：分子/分母是数据层两个互不相交的数组，字号切换只改 CSS 变量、零 DOM 搬移（F1/F2 共 28 项断言全过）；长式在正文内按续行换行、只在独立灯箱内横看，正文 `scrollWidth` 恒为 390。

---

## 7. 工程结构

```
.
├── Dockerfile / docker-compose.yml / docker/nginx.conf   # 一键容器化静态发布
├── package.json / package-lock.json / tsconfig.json / vite.config.ts / index.html
├── scripts/
│   ├── build-figure-layers.mjs   # 公开样本 SVG → 概览 + 两参考线分层 + 清单/TS 元数据
│   ├── serve-dist.mjs            # 零依赖静态服务器（MIME/缓存头/JSONL 请求日志）
│   ├── verify-e2e.mjs            # Playwright 五组文字/几何验收 + 报告生成（39 断言）
│   ├── verify-formula.mjs        # 390px 公式题两轮验收（短式轮/大式轮，28 断言）
│   └── repro-baseline-formula.mjs# 附件旧版 ?case=4 公式缺陷确定性复现
├── public/
│   ├── lessons/{A7,A19,B19}.json # 与附件一致的题库
│   ├── lessons/geometry.svg      # 公开样本完整清晰题图（字节级原样，预算标尺）
│   └── figure/                  # 生成的分层 SVG + figure-manifest.json
├── src/
│   ├── main.tsx / App.tsx / styles.css
│   ├── data/lessons.ts                      # 题库元数据、题号解析、演示账号
│   ├── data/formulas.ts                     # 公式结构化数据（短式/长等式/推导，分子分母分属两数组）
│   ├── data/figure-layers.generated.ts      # 分层字节元数据（生成）
│   ├── lib/{metrics,storage,route,useStoreTick}.ts
│   └── components/
│       ├── FormulaView.tsx                  # 原子分数渲染 + 三档字号（只改变量）+ 全长灯箱
│       ├── FormulaPractice.tsx              # 公式题练习页（独立草稿键、答案框、回执）
│       └── {Catalog,QuestionView,FigureViewer,ReviewPanel,StudentMenu,MeasurePanel}.tsx
└── reports/                    # 验收报告、metrics.json、截图、旧版对照证据
```

技术栈：React 19.1 + TypeScript 5.9（strict）+ Vite 6.3；无路由/UI 框架等额外运行时依赖，也**不引入 MathML/KaTeX 等公式库**（公式为自研结构化渲染，杜绝旧版 MathML DOM 搬移缺陷）。最新产物 JS 230.7 KB（gzip 73.7 KB）、CSS 19.3 KB（gzip 4.9 KB），其中三张公式卡的内联数据合计仅 5,002 B。
