import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  FORMULA_FONT_LABEL,
  FORMULA_FONT_LEVELS,
  type FNode,
  type FormulaCard,
  type FormulaFontLevel,
  type FormulaStep,
} from "../data/formulas";
import { wbMetrics } from "../lib/metrics";

interface Props {
  card: FormulaCard;
  fontLevel: FormulaFontLevel;
  onFontLevel: (level: FormulaFontLevel) => void;
}

/** 公式数据的序列化字节（UTF-8）：这些排版资料全部内联在主包中，运行期零异步请求。 */
function cardPayloadBytes(card: FormulaCard): number {
  try {
    return new TextEncoder().encode(JSON.stringify(card)).length;
  } catch {
    return JSON.stringify(card).length;
  }
}

/** 单个公式节点：分数是原子 flex 列（分子 / 分数线 / 分母），整体不可被拆散到异行。 */
function FNodeView({ node, depth }: { node: FNode; depth: number }) {
  if (node.kind === "num") {
    return (
      <span className="fm-num" data-fnode="num">
        {node.text}
      </span>
    );
  }
  if (node.kind === "op") {
    return (
      <span className="fm-op" data-fnode="op" aria-hidden="true">
        {node.text}
      </span>
    );
  }
  return (
    <span className="fm-frac" data-fnode="frac" data-frac-depth={depth}>
      <span className="fm-frac-part fm-frac-num" data-frac-num>
        {node.num.map((child, i) => (
          <FNodeView key={i} node={child} depth={depth + 1} />
        ))}
      </span>
      <span className="fm-frac-bar" data-frac-bar aria-hidden="true" />
      <span className="fm-frac-part fm-frac-den" data-frac-den>
        {node.den.map((child, i) => (
          <FNodeView key={i} node={child} depth={depth + 1} />
        ))}
      </span>
    </span>
  );
}

function StepRow({ step, index }: { step: FormulaStep; index: number }) {
  return (
    <li className="fm-step" data-formula-step={index} data-step-lead={step.lead}>
      <span className="fm-step-head">
        {step.connector && (
          <span className="fm-step-connector" data-step-connector>
            {step.connector}
          </span>
        )}
        <span className="fm-step-lead">{step.lead}</span>
      </span>
      <span className="fm-row" data-formula-row data-spoken={step.spoken}>
        {step.nodes.map((node, i) => (
          <FNodeView key={i} node={node} depth={0} />
        ))}
      </span>
    </li>
  );
}

/**
 * 公式练习视图。
 *
 * 不变量：
 * 1. 分子/分母是数据层两个互不相交的数组，字号切换只改 board 上的
 *    `data-font-level`（一个 CSS 变量），React 复用同一批 DOM 节点，绝不搬移节点，
 *    因此分子与分母的上下归属在任何字号下都不可能改变。
 * 2. 板内每行 flex-wrap 换行、分数原子不拆，窄屏只向下生长，不产生横向溢出。
 * 3. 长式“横看全长”是 position:fixed 灯箱，横向滚动只发生在灯箱内部，
 *    答案框不卸载、不位移，关闭后焦点回到打开按钮。
 */
export default function FormulaView({ card, fontLevel, onFontLevel }: Props) {
  const [fullOpen, setFullOpen] = useState(false);
  const boardRef = useRef<HTMLDivElement>(null);
  const openBtnRef = useRef<HTMLButtonElement>(null);
  const closeBtnRef = useRef<HTMLButtonElement>(null);
  const mountStartRef = useRef(performance.now());
  /** 本次字号切换的起点时间戳；null 表示当前布局来自挂载而非切换。 */
  const switchStartRef = useRef<number | null>(null);

  const canFullView = card.kind !== "short";
  const payloadBytes = useMemo(() => cardPayloadBytes(card), [card]);

  useEffect(() => {
    wbMetrics.mark(`formula:mount:${card.key}`);
    wbMetrics.event("formula:card", { key: card.key, kind: card.kind, payloadBytes });
    return () => wbMetrics.event("formula:unmount", { key: card.key });
  }, [card.key, card.kind, payloadBytes]);

  // 字号切换：先打起点标记，DOM 提交后在下一个布局效果打“已排版”标记。
  const switchFont = useCallback(
    (next: FormulaFontLevel) => {
      if (next === fontLevel) return;
      const start = performance.now();
      switchStartRef.current = start;
      wbMetrics.mark(`formula:font:start:${card.key}:${next}`);
      wbMetrics.event("formula:font-switch", { key: card.key, from: fontLevel, to: next, start });
      onFontLevel(next);
    },
    [card.key, fontLevel, onFontLevel],
  );

  useLayoutEffect(() => {
    // 该（题 × 字号）组合首次完成布局的时刻；重复切回同一组合不再覆盖首达时间。
    wbMetrics.mark(`formula:layout:${card.key}:${fontLevel}`);
    // 双 rAF 后浏览器已完成绘制，此时“完整公式可读”真正成立。
    let raf2 = 0;
    const raf1 = requestAnimationFrame(() => {
      raf2 = requestAnimationFrame(() => {
        const now = performance.now();
        const switchedFrom = switchStartRef.current;
        const readyMs = switchedFrom != null ? now - switchedFrom : now - mountStartRef.current;
        switchStartRef.current = null;
        if (boardRef.current) boardRef.current.dataset.formulaPainted = fontLevel;
        wbMetrics.mark(`formula:painted:${card.key}:${fontLevel}`);
        wbMetrics.mark(`formula:ready:${card.key}`);
        // 每次挂载/切换都发一条带耗时的就绪事件，验收按事件配对，不依赖首达 mark。
        wbMetrics.event("formula:font:ready", {
          key: card.key,
          level: fontLevel,
          trigger: switchedFrom != null ? "switch" : "mount",
          ms: Math.round(readyMs),
        });
      });
    });
    return () => {
      cancelAnimationFrame(raf1);
      if (raf2) cancelAnimationFrame(raf2);
    };
  }, [card.key, fontLevel]);

  const openFull = useCallback(() => {
    wbMetrics.mark(`formula:fullview:open:start:${card.key}`);
    setFullOpen(true);
  }, [card.key]);

  // 灯箱打开后焦点进关闭键；ESC / 点遮罩关闭并把焦点还给“横看全长”按钮。
  useEffect(() => {
    if (!fullOpen) return;
    wbMetrics.mark(`formula:fullview:open:done:${card.key}`);
    closeBtnRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setFullOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullOpen]);

  useEffect(() => {
    if (!fullOpen) return;
    document.body.dataset.fullviewOpen = "1";
    return () => {
      delete document.body.dataset.fullviewOpen;
      openBtnRef.current?.focus();
      wbMetrics.event("formula:fullview:closed", { key: card.key });
    };
  }, [fullOpen, card.key]);

  const spokenAll = card.steps.map((s, i) => `${i + 1}. ${s.spoken}`).join("；");

  return (
    <section className="formula-viewer" data-formula-viewer={card.key} data-formula-kind={card.kind}>
      <h3 className="formula-title">公式核对区</h3>

      <div className="formula-toolbar" role="group" aria-label="公式字号与查看方式">
        <span className="formula-toolbar-label">字号</span>
        <div className="formula-font-group" role="group" aria-label="公式字号切换">
          {FORMULA_FONT_LEVELS.map((level) => (
            <button
              key={level}
              type="button"
              className={["formula-font-btn", fontLevel === level ? "is-active" : ""].join(" ")}
              data-font-level={level}
              aria-pressed={fontLevel === level}
              onClick={() => switchFont(level)}
            >
              {FORMULA_FONT_LABEL[level]}
            </button>
          ))}
        </div>
        {canFullView && (
          <button
            ref={openBtnRef}
            type="button"
            className="formula-fullview-btn"
            data-fullview-open
            onClick={openFull}
          >
            横看全长
          </button>
        )}
      </div>

      <div
        ref={boardRef}
        className="formula-board"
        data-formula-board
        data-font-level={fontLevel}
        data-question-key={card.key}
      >
        <ol className="fm-steps" data-formula-steps>
          {card.steps.map((step, i) => (
            <StepRow key={i} step={step} index={i} />
          ))}
        </ol>
        <p className="formula-sr-only" data-formula-spoken>
          {spokenAll}
        </p>
      </div>

      <p className="formula-meta" data-formula-meta>
        {card.kind === "short"
          ? "短式单行即可核对；切换字号只改变显示大小，分子、分母位置不变。"
          : "长式已拆成分步续行，按行首标注逐项核对读序；需要横看整条原式时点「横看全长」，答案框始终留在原处可写。"}
        <span className="formula-payload" data-formula-payload={payloadBytes}>
          本题公式排版资料（内联）：{payloadBytes} 字节
        </span>
      </p>

      {canFullView && fullOpen && (
        <div
          className="fullview"
          data-fullview
          role="dialog"
          aria-modal="true"
          aria-label={`${card.title} · 全长横看`}
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) setFullOpen(false);
          }}
        >
          <div className="fullview-inner">
            <header className="fullview-header">
              <strong>{card.title} · 全长横看（左右滑动核对，正文不滚动）</strong>
              <button ref={closeBtnRef} type="button" className="fullview-close" data-fullview-close onClick={() => setFullOpen(false)}>
                关闭（Esc）
              </button>
            </header>
            <div className="fullview-board" data-fullview-board>
              <div className="fullview-track" data-fullview-track>
                {card.steps.map((step, i) => (
                  <div className="fullview-step" data-fullview-step={i} key={i}>
                    <span className="fm-step-lead">{step.lead}</span>
                    <span className="fm-row fm-row-flat">
                      {step.connector && <span className="fm-op fm-connector-large">{step.connector}</span>}
                      {step.nodes.map((node, j) => (
                        <FNodeView key={j} node={node} depth={0} />
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}
