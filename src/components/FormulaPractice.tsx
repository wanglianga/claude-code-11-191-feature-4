import { useCallback, useRef, useState, type ChangeEvent } from "react";
import FormulaView from "./FormulaView";
import { FORMULA_CARDS, type FormulaFontLevel } from "../data/formulas";
import { wbMetrics } from "../lib/metrics";

/**
 * 公式题练习页。
 *
 * 与文字/几何题一致的隔离纪律：
 * - App 以 key={cardKey} 重挂载本组件：换题即整树重建，上一题的公式板、字号 DOM
 *   状态与答案框全部销毁，新题挂载自己的板，“前一题的排版不可能替代新题”。
 * - 公式草稿使用独立键 `practice-formula-draft:<cardKey>`，与文字题 `practice-draft:*`
 *   互不干扰（短式卡内部代号 A7 与甲册文字题 A7 因此也不会串草稿）。
 * - 答案框始终渲染、无 disabled；字号切换与灯箱横看都不会卸载或挤走答案框。
 */

const FORMULA_DRAFT_PREFIX = "practice-formula-draft:";
const FORMULA_SUBMISSIONS_KEY = "wb:formula-submissions:v1";

export interface FormulaSubmission {
  key: string;
  title: string;
  text: string;
  at: number;
}

function loadFormulaDraft(key: string): string {
  try {
    return window.localStorage.getItem(FORMULA_DRAFT_PREFIX + key) ?? "";
  } catch {
    return "";
  }
}

function saveFormulaDraft(key: string, text: string): void {
  try {
    window.localStorage.setItem(FORMULA_DRAFT_PREFIX + key, text);
  } catch {
    /* 隐私模式下落库失败不阻断书写 */
  }
  window.dispatchEvent(new CustomEvent("wb-store-change", { detail: { key: "formula:" + key } }));
}

function latestFormulaSubmission(key: string): FormulaSubmission | null {
  try {
    const raw = window.localStorage.getItem(FORMULA_SUBMISSIONS_KEY);
    const list = raw ? (JSON.parse(raw) as FormulaSubmission[]) : [];
    return Array.isArray(list) ? list.find((r) => r.key === key) ?? null : null;
  } catch {
    return null;
  }
}

interface Props {
  cardKey: string;
  fontLevel: FormulaFontLevel;
  onFontLevel: (level: FormulaFontLevel) => void;
}

export default function FormulaPractice({ cardKey, fontLevel, onFontLevel }: Props) {
  const card = FORMULA_CARDS[cardKey];
  const [draft, setDraft] = useState<string>(() => loadFormulaDraft(cardKey));
  const [status, setStatus] = useState<string>(() =>
    draft ? `已恢复本题本机草稿（${draft.length} 字），可直接续写` : "答案框已就绪，可以直接书写",
  );
  const [receipt, setReceipt] = useState<FormulaSubmission | null>(() => latestFormulaSubmission(cardKey));
  const saveCount = useRef(0);

  const persist = useCallback(
    (value: string) => {
      saveFormulaDraft(cardKey, value);
      saveCount.current += 1;
      const n = saveCount.current;
      wbMetrics.mark(`formula:draft:first:${cardKey}`);
      wbMetrics.event("formula:draft-save", { key: cardKey, n, chars: value.length });
      const clock = new Date().toLocaleTimeString("zh-CN", { hour12: false });
      setStatus(`草稿已自动保存 · 公式 ${cardKey} · ${clock}`);
    },
    [cardKey],
  );

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;
    setDraft(value);
    persist(value);
  };

  const onSubmit = () => {
    if (!draft.trim()) {
      setStatus("还没有内容：请先在答案框写下答案，再交答案。");
      wbMetrics.event("formula:submit:blocked-empty", { key: cardKey });
      return;
    }
    const record: FormulaSubmission = { key: cardKey, title: card.title, text: draft, at: Date.now() };
    try {
      const raw = window.localStorage.getItem(FORMULA_SUBMISSIONS_KEY);
      const list = raw ? (JSON.parse(raw) as FormulaSubmission[]) : [];
      const next = [record, ...(Array.isArray(list) ? list : []).filter((r) => r.key !== cardKey)].slice(0, 50);
      window.localStorage.setItem(FORMULA_SUBMISSIONS_KEY, JSON.stringify(next));
    } catch {
      /* ignore */
    }
    setReceipt(record);
    wbMetrics.mark(`formula:submit:${cardKey}`);
    setStatus(`已交答案 · 公式 ${cardKey} · 可在本页回执中核对`);
  };

  return (
    <article className="question-view formula-question" data-formula-question={cardKey} data-answer-ready="true">
      <header className="q-header">
        <p className="q-kicker">{card.kicker}</p>
        <h2 id="heading" className="q-heading">
          {card.title}
        </h2>
        <span className={["q-state-badge", receipt ? "is-done" : draft ? "is-draft" : "is-fresh"].join(" ")}>
          {receipt ? "已交答案" : draft ? "草稿已保存" : "未开始"}
        </span>
      </header>

      <section className="q-stem" aria-label="题干">
        <p id="prompt" className="q-prompt">
          {card.instruction}
        </p>
      </section>

      <FormulaView card={card} fontLevel={fontLevel} onFontLevel={onFontLevel} />

      <section className="answer-section" aria-label="作答区">
        <label htmlFor="answer" className="answer-label">
          我的答案（本机平板模式 · 草稿只存本机）
        </label>
        <textarea
          id="answer"
          className="answer-box"
          rows={5}
          value={draft}
          onChange={onChange}
          placeholder="先逐项核对分子/分母与续行读序，再写下化简、通分依据或求出的 x……"
          aria-label="我的答案"
          autoCapitalize="off"
          autoCorrect="off"
          spellCheck={false}
        />
        <div className="answer-actions">
          <button id="submit" type="button" className="btn btn-primary" onClick={onSubmit}>
            交答案
          </button>
          <output id="message" className="q-message" aria-live="polite">
            {status}
          </output>
        </div>
        {receipt && (
          <p className="receipt" data-receipt={cardKey}>
            <span className="receipt-label">最近回执</span>
            <code>
              {cardKey} | {receipt.text.slice(0, 80)}
              {receipt.text.length > 80 ? "…" : ""}
            </code>
          </p>
        )}
      </section>
    </article>
  );
}
