import { useState } from "react";
import { QUESTION_ORDER, QUESTIONS, resolveQuestionInput, type QuestionKey } from "../data/lessons";
import { FORMULA_CARDS, FORMULA_CARD_KEYS } from "../data/formulas";
import { loadDraft, latestSubmission } from "../lib/storage";
import { useStoreTick } from "../lib/useStoreTick";
import { wbMetrics } from "../lib/metrics";

const FORMULA_DRAFT_PREFIX = "practice-formula-draft:";

function formulaDraftLen(key: string): number {
  try {
    return (window.localStorage.getItem(FORMULA_DRAFT_PREFIX + key) ?? "").length;
  } catch {
    return 0;
  }
}

function formulaSubmitted(key: string): boolean {
  try {
    const raw = window.localStorage.getItem("wb:formula-submissions:v1");
    const list = raw ? (JSON.parse(raw) as { key: string }[]) : [];
    return Array.isArray(list) && list.some((r) => r.key === key);
  } catch {
    return false;
  }
}

const FORMULA_KIND_TAG: Record<string, string> = {
  short: "短公式",
  long: "超长等式 · 嵌套分数",
  derivation: "续行推导 · 嵌套分数",
};

/** 常驻目录导航：文字/几何题与公式题两组题号入口（公式题按钮 id 与公开样本不冲突）。 */
export function TopNav({
  active,
  activeFormula,
  go,
  goFormula,
}: {
  active: QuestionKey | null;
  activeFormula: string | null;
  go: (key: QuestionKey) => void;
  goFormula: (fkey: string) => void;
}) {
  useStoreTick();
  return (
    <nav className="top-nav" aria-label="题目目录">
      <span className="top-nav-title">练习册目录</span>
      <div className="top-nav-buttons">
        {QUESTION_ORDER.map((key) => {
          const meta = QUESTIONS[key];
          const hasDraft = loadDraft(key).length > 0;
          const submitted = latestSubmission(key);
          return (
            <button
              key={key}
              id={key}
              type="button"
              className={["nav-q-btn", active === key ? "is-current" : ""].join(" ")}
              aria-current={active === key ? "page" : undefined}
              onClick={() => {
                wbMetrics.mark(`nav:click:${key}`);
                go(key);
              }}
            >
              <span className="nav-q-label">{meta.label}</span>
              <span className="nav-q-status" aria-hidden="true">
                {submitted ? <span className="dot dot-done" title="已交答案" /> : hasDraft ? <span className="dot dot-draft" title="有草稿" /> : <span className="dot dot-empty" />}
              </span>
            </button>
          );
        })}
      </div>
      <span className="top-nav-divider" aria-hidden="true" />
      <div className="top-nav-buttons" role="group" aria-label="公式题">
        {FORMULA_CARD_KEYS.map((fkey) => {
          const len = formulaDraftLen(fkey);
          const submitted = formulaSubmitted(fkey);
          return (
            <button
              key={fkey}
              id={`formula-${fkey}`}
              type="button"
              className={["nav-q-btn nav-formula-btn", activeFormula === fkey ? "is-current" : ""].join(" ")}
              aria-current={activeFormula === fkey ? "page" : undefined}
              data-formula-nav={fkey}
              onClick={() => {
                wbMetrics.mark(`nav:click:formula:${fkey}`);
                goFormula(fkey);
              }}
            >
              <span className="nav-q-label">公式 · {FORMULA_CARDS[fkey].title.split(" · ")[1] ?? fkey}</span>
              <span className="nav-q-status" aria-hidden="true">
                {submitted ? <span className="dot dot-done" title="已交答案" /> : len > 0 ? <span className="dot dot-draft" title="有草稿" /> : <span className="dot dot-empty" />}
              </span>
            </button>
          );
        })}
      </div>
    </nav>
  );
}

/** 首页目录：大卡片入口 + 题号直达（册别 + 题号）。 */
export function CatalogHome({ go, goFormula }: { go: (key: QuestionKey) => void; goFormula: (fkey: string) => void }) {
  useStoreTick();
  const [book, setBook] = useState<"甲" | "乙">("乙");
  const [no, setNo] = useState("19");
  const [jumpError, setJumpError] = useState<string | null>(null);

  function jump(event: React.FormEvent) {
    event.preventDefault();
    const resolved = resolveQuestionInput(book, no);
    if (!resolved) {
      setJumpError(`题库当前提供：甲册第 7、19 题，乙册第 19 题。请检查册别与题号（输入：${book}册 ${no || "?"}）。`);
      wbMetrics.event("jump:invalid", { book, no });
      return;
    }
    setJumpError(null);
    wbMetrics.mark(`nav:jump:${resolved}`);
    go(resolved);
  }

  return (
    <section className="catalog-home" aria-label="目录与题号入口">
      <div className="catalog-intro">
        <h2>从目录或题号直接进入答题</h2>
        <p>
          平板上点题号即可作答；草稿按「册别 + 题号」分别保存在本机，切换题目再回来不会串题。
          公式题支持标准/大字/特大字三档切换与长式「横看全长」：窄屏下分子分母归属不变、正文不横向溢出。
        </p>
      </div>

      <form className="jump-entry" onSubmit={jump} role="search" aria-label="按册别和题号直达">
        <label htmlFor="jump-book">册别</label>
        <select id="jump-book" value={book} onChange={(e) => setBook(e.target.value as "甲" | "乙")}>
          <option value="甲">甲册</option>
          <option value="乙">乙册</option>
        </select>
        <label htmlFor="jump-no">题号</label>
        <input
          id="jump-no"
          inputMode="numeric"
          pattern="[0-9]*"
          value={no}
          onChange={(e) => setNo(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
          placeholder="如 19"
          aria-describedby={jumpError ? "jump-error" : undefined}
        />
        <button type="submit" className="btn btn-primary">
          进入该题
        </button>
        {jumpError && (
          <p id="jump-error" className="jump-error" role="alert">
            {jumpError}
          </p>
        )}
      </form>

      <h3 className="catalog-section-title">文字题与几何题</h3>
      <div className="catalog-cards">
        {QUESTION_ORDER.map((key) => {
          const meta = QUESTIONS[key];
          const draft = loadDraft(key);
          const submitted = latestSubmission(key);
          return (
            <button
              key={key}
              type="button"
              className="catalog-card"
              data-entry={key}
              onClick={() => {
                wbMetrics.mark(`nav:card:${key}`);
                go(key);
              }}
            >
              <span className="catalog-card-book">{meta.book}册 · 第 {meta.no} 题</span>
              <span className="catalog-card-title">{meta.title}</span>
              <span className="catalog-card-prompt">{meta.prompt}</span>
              <span className="catalog-card-tags">
                {meta.hasFigure ? <span className="tag tag-figure">几何题图 · 两条参考线</span> : <span className="tag tag-text">文字题</span>}
                {submitted ? (
                  <span className="tag tag-done">已交答案</span>
                ) : draft ? (
                  <span className="tag tag-draft">草稿 {draft.length} 字</span>
                ) : (
                  <span className="tag tag-empty">未作答</span>
                )}
              </span>
              <span className="catalog-card-cta">进入答题 →</span>
            </button>
          );
        })}
      </div>

      <h3 className="catalog-section-title">公式题（窄屏大字专项）</h3>
      <div className="catalog-cards">
        {FORMULA_CARD_KEYS.map((fkey) => {
          const card = FORMULA_CARDS[fkey];
          const len = formulaDraftLen(fkey);
          const submitted = formulaSubmitted(fkey);
          return (
            <button
              key={fkey}
              type="button"
              className="catalog-card catalog-card-formula"
              data-formula-entry={fkey}
              onClick={() => {
                wbMetrics.mark(`nav:card:formula:${fkey}`);
                goFormula(fkey);
              }}
            >
              <span className="catalog-card-book">{card.kicker}</span>
              <span className="catalog-card-title">{card.title}</span>
              <span className="catalog-card-prompt">{card.instruction}</span>
              <span className="catalog-card-tags">
                <span className="tag tag-figure">{FORMULA_KIND_TAG[card.kind]}</span>
                {submitted ? (
                  <span className="tag tag-done">已交答案</span>
                ) : len > 0 ? (
                  <span className="tag tag-draft">草稿 {len} 字</span>
                ) : (
                  <span className="tag tag-empty">未作答</span>
                )}
              </span>
              <span className="catalog-card-cta">进入公式核对 →</span>
            </button>
          );
        })}
      </div>
    </section>
  );
}
