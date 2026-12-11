import { useCallback, useEffect, useRef, useState, type ChangeEvent } from "react";
import FigureViewer from "./FigureViewer";
import { QUESTIONS, type LessonJson, type QuestionKey } from "../data/lessons";
import {
  addSubmission,
  latestSubmission,
  loadDraft,
  saveDraft,
  type Student,
  type SubmissionRecord,
} from "../lib/storage";
import { wbMetrics } from "../lib/metrics";

interface Props {
  questionKey: QuestionKey;
  student: Student | null;
}

/**
 * 单题答题视图。App 以 key={questionKey} 挂载本组件：
 * 切题即整树重建，草稿初始值同步取自本题专属键，所有保存闭包都绑定当前题，
 * 从结构上杜绝旧版“迟到的 A19 续体把草稿填进 B19”的串题。
 * 答案框任何时候都不被题图/题面加载禁用。
 */
export default function QuestionView({ questionKey, student }: Props) {
  const meta = QUESTIONS[questionKey];
  const [lesson, setLesson] = useState<LessonJson | null>(null);
  const [lessonFailed, setLessonFailed] = useState(false);
  const [draft, setDraft] = useState<string>(() => loadDraft(questionKey));
  const [status, setStatus] = useState<string>(() =>
    draft ? `已恢复本题本机草稿（${draft.length} 字），可直接续写` : "答案框已就绪，可以直接书写",
  );
  const [receipt, setReceipt] = useState<SubmissionRecord | null>(() => latestSubmission(questionKey));
  const saveCount = useRef(0);

  useEffect(() => {
    wbMetrics.mark(`question:mount:${questionKey}`);
    // 文本框随首帧渲染且无 disabled —— “答案框可写”在任何网络等待之前成立。
    wbMetrics.mark(`answer:ready:${questionKey}`);
    let cancelled = false;
    const started = performance.now();
    fetch(`lessons/${questionKey}.json`)
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json() as Promise<LessonJson>;
      })
      .then((data) => {
        if (cancelled) return;
        setLesson(data);
        wbMetrics.mark(`lesson:json:${questionKey}`, { ms: Math.round(performance.now() - started) });
      })
      .catch(() => {
        if (!cancelled) setLessonFailed(true);
      });
    return () => {
      cancelled = true;
    };
  }, [questionKey]);

  const persist = useCallback(
    (value: string) => {
      saveDraft(questionKey, value);
      saveCount.current += 1;
      const n = saveCount.current;
      wbMetrics.mark(`draft:save:${questionKey}:${n}`);
      wbMetrics.event("draft-save", { key: questionKey, n, chars: value.length });
      if (n === 1) wbMetrics.mark(`draft:first:${questionKey}`);
      const clock = new Date().toLocaleTimeString("zh-CN", { hour12: false });
      setStatus(`草稿已自动保存 · ${questionKey} · ${clock}`);
    },
    [questionKey],
  );

  const onChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const value = event.target.value;
    setDraft(value);
    persist(value);
  };

  const onSubmit = () => {
    if (!draft.trim()) {
      setStatus("还没有内容：请先在答案框写下答案，再交答案。");
      wbMetrics.event("submit:blocked-empty", { key: questionKey });
      return;
    }
    const record: SubmissionRecord = {
      key: questionKey,
      title: meta.title,
      text: draft,
      at: Date.now(),
      studentId: student?.id,
      studentName: student?.name,
    };
    addSubmission(record);
    setReceipt(record);
    wbMetrics.mark(`submit:${questionKey}`);
    wbMetrics.event("submitted", { key: questionKey, chars: draft.length, student: student?.id ?? null });
    setStatus(`已交答案 · ${questionKey}（署名：${student?.name ?? "本机学生"}）· 可在下方“已交答案核对”中查看`);
  };

  const placeholder =
    questionKey === "B19"
      ? "例如：3∶5 = 6∶10，两个比的比值都是 3/5，且前后项单位一致……"
      : questionKey === "A19"
        ? "先辨认两条参考线的线型与走向，再写出点 P（两线交点）的位置和理由……"
        : "用自己的话写下化简相同的比的方法与例子……";

  return (
    <article className="question-view" data-question={questionKey} data-answer-ready="true">
      <header className="q-header">
        <p className="q-kicker">
          {meta.book}册 · 第 {meta.no} 题 · 题号入口 {questionKey}
        </p>
        <h2 id="heading" className="q-heading">
          {lesson?.title ?? meta.title}
        </h2>
        <span className={["q-state-badge", receipt ? "is-done" : draft ? "is-draft" : "is-fresh"].join(" ")}>
          {receipt ? "已交答案" : draft ? "草稿已保存" : "未开始"}
        </span>
      </header>

      <section className="q-stem" aria-label="题干">
        <p id="prompt" className="q-prompt">
          {lesson?.prompt ?? meta.prompt}
        </p>
        {lessonFailed && <p className="q-load-error">题面数据暂时读取失败，已使用内置题面，作答不受影响。</p>}
      </section>

      {meta.hasFigure && <FigureViewer />}

      <section className="answer-section" aria-label="作答区">
        <label htmlFor="answer" className="answer-label">
          我的答案{student ? `（${student.name} · ${student.device}）` : "（本机平板模式 · 草稿只存本机）"}
        </label>
        <textarea
          id="answer"
          className="answer-box"
          rows={5}
          value={draft}
          onChange={onChange}
          placeholder={placeholder}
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
          <p className="receipt" data-receipt={questionKey}>
            <span className="receipt-label">最近回执</span>
            <code>
              {questionKey} | {receipt.text.slice(0, 80)}
              {receipt.text.length > 80 ? "…" : ""}
            </code>
          </p>
        )}
      </section>
    </article>
  );
}
