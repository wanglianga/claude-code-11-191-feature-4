# 公式题窄屏大字专项验收报告

- 生成时间：2026-12-11T00:10:08.206Z
- 视口：**390 CSS 像素**宽 Playwright Chromium（/home/node/.cache/ms-playwright/chromium-1255/chrome-linux64/chrome），设备像素比 2
- 时限：切换到大字至完整公式可读 **≤ 500 ms**
- 硬断言：**28/28 通过**；总体结论：✅ 全部通过

## 一、两轮场景对照（短式轮 / 大式轮）

| 核对维度 | F1 短式轮（只看 A7、改一次字号） | F2 大式轮（C19↔D19 反复换题改字号） |
| --- | --- | --- |
| 首个正确排版等待 | **294 ms**（墙钟 729 ms） | C19 **90 ms**；D19 **31 ms** |
| 字号切换等待 | 一次 **30 ms** | 6 次连切 [31,30,28,27,28,28]（max **31** / avg 29）；D19 [32,32] |
| 切回已见公式等待 | — | C19 切回 **60 ms** |
| 正文横向溢出 | 无（docScrollWidth=390） | 无（全部状态 docScrollWidth=390） |
| 分子/分母归属 | 两档字号全部正确（3/5、6/10） | 含嵌套分数全部正确（断言见下） |
| 公式排版资料量（浏览器保留） | 本卡内联 503 B，零独立请求；冷启动主包 index-lUxpJ_Kw.js=传输 230994B/解压 230694B、index-DXN75Aak.css=传输 19555B/解压 19255B | 三卡内联 {"C19":2514,"D19":1985,"A7":503}，合计 **5002 B**；暖会话承载主包 index-lUxpJ_Kw.js=encoded 230694B/decoded 230694B（传输 0B，缓存命中）、index-DXN75Aak.css=encoded 19255B/decoded 19255B（传输 0B，缓存命中） |

## 二、读序与答题焦点

- C19 长等式行序：原式 → 续行① → 续行②
- D19 推导行序：原式 → 续行① · 两边同乘 x → 续行② → 续行③ · 两边同乘 9/5；连接符序列 [null,"=","=","="]（首行无连接符，三行续行均为 =）
- 灯箱横看：轨道 824px > 视窗 362px，可横向滚动；打开期间答案框 top=2098px 不变，关闭后答案框可聚焦

## 三、硬断言清单

- ✅ **F1 视口宽度为 390 CSS 像素**：`390`
- ✅ **F1 短式首个正确排版等待 ≤500ms**：`{"firstReadyMs":294,"wallFirstPaintMs":729}`
- ✅ **F1 改一次字号后完整公式可读 ≤500ms**：`{"switchReadyMs":30}`
- ✅ **F1 标准/大字下正文均无横向溢出**：`{"normal":{"docSW":390,"boardOverflow":false},"large":{"docSW":390,"boardOverflow":false},"overflowers":[]}`
- ✅ **F1 两个分数分子在自身分数线上、分母在其下（两档字号）**：`{"normal":[{"depth":0,"numAboveOwnBar":true,"denBelowOwnBar":true,"numText":"3","denText":"5"},{"depth":0,"numAboveOwnBar":true,"denBelowOwnBar":true,"numText":"6","denText":"10"}],"large":[{"depth":0,"numAboveOwnBar":true,"denBelowOwnBar":true,"numText":"3","denText":"5"},{"depth":0,"numAboveOwnBar":true,"denBelowOwnBar":true,"numText":"6","denText":"10"}]}`
- ✅ **F1 分数归属文本为 3/5 与 6/10**：`[{"num":"3","den":"5"},{"num":"6","den":"10"}]`
- ✅ **F1 答案框可聚焦、未禁用且草稿写入公式独立键**：`{"focusOnAnswer":true,"answerDisabled":false,"draftKey":"短式轮作答：3/5 = 6/10，同乘 2，比值都是 0.6。"}`
- ✅ **F1 短式卡不提供横看全长入口**
- ✅ **F1 公式数据无独立网络请求（内联排版）**：`{"formulaReqs":0,"payloadBytes":503}`
- ✅ **F1 冷启动承载主包已实际传输（非零）**：`[{"file":"index-lUxpJ_Kw.js","transferSize":230994,"encodedBodySize":230694,"decodedBodySize":230694},{"file":"index-DXN75Aak.css","transferSize":19555,"encodedBodySize":19255,"decodedBodySize":19255}]`
- ✅ **F1 全程无页面脚本错误**：`[]`
- ✅ **F2 C19 首个正确排版等待 ≤500ms**：`{"c19FirstReady":90}`
- ✅ **F2 六次反复改字号每次可读 ≤500ms**：`{"switchWaits":[31,30,28,27,28,28],"max":31,"avg":29}`
- ✅ **F2 全部字号/换题状态下正文与公式板均无横向溢出**：`{"c19X":{"docSW":390},"d19":{"docSW":390}}`
- ✅ **F2 含嵌套分数在内分子/分母归属始终正确**：`{"c19Nested":4,"d19Nested":1}`
- ✅ **F2 切到 D19 为全新挂载且读序为原式+三续行**：`["原式","续行① · 两边同乘 x","续行②","续行③ · 两边同乘 9/5"]`
- ✅ **F2 D19 续行①②③均带等号连接符、原式无连接符**：`[null,"=","=","="]`
- ✅ **F2 字号偏好随换题保持（D19 继承 C19 末档 normal）**：`{"d19Level":"normal"}`
- ✅ **F2 D19 改字号等待 ≤500ms**：`[32,32]`
- ✅ **F2 切回已见 C19 的等待 ≤500ms 且排版属于 C19**：`{"clickT":1950,"readyT":2009,"waitMs":60,"mountToPaintMs":28}`
- ✅ **F2 C19 读序为原式/续行①/续行②三行**：`["原式","续行①","续行②"]`
- ✅ **F2 快速交替换题后最终画面属于最后选择的 D19**：`{"cardKey":"D19"}`
- ✅ **F2 灯箱横看时正文不横向溢出**：`{"docSW":390}`
- ✅ **F2 灯箱内可横向查看全长（轨道宽于视窗且可滚动）**：`{"trackSW":824,"boardCW":362,"scrollLeft":260}`
- ✅ **F2 灯箱打开期间答案框位置/宽度不变且未禁用**：`{"before":{"top":2098,"width":332,"disabled":false},"lightbox":{"top":2098,"width":332}}`
- ✅ **F2 灯箱打开焦点在关闭键、Esc 关闭后焦点回横看按钮且锁滚解除**：`{"lightbox":{"docScrollWidth":390,"trackScrollWidth":824,"boardClientWidth":362,"fullLengthScrollable":true,"steps":3,"answerTop":2098,"answerWidth":332,"bodyLocked":true,"focusOnClose":true},"afterClose":{"gone":true,"focusBackToOpen":true,"bodyUnlocked":true,"docScrollWidth":390}}`
- ✅ **F2 灯箱关闭后答案框可聚焦且草稿写入 C19 独立键**：`{"answerFocusAfter":true,"formulaDraft":"大式轮作答：续行②通分分母 3240，嵌套分数上下归属核对无误。"}`
- ✅ **F2 全程无页面脚本错误**：`[]`

## 四、截图证据

- ![](screenshots/f1-01-a7-large.png)
- ![](screenshots/f2-01-c19-font-cycling.png)
- ![](screenshots/f2-02-d19-xlarge.png)
- ![](screenshots/f2-03-quick-switch-final-d19.png)
- ![](screenshots/f2-04-fullview-open.png)
