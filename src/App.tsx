import { useEffect, useState } from "react";
import { useRoute } from "./lib/route";
import { getStudent, type Student } from "./lib/storage";
import { useStoreTick } from "./lib/useStoreTick";
import { wbMetrics } from "./lib/metrics";
import { TopNav, CatalogHome } from "./components/Catalog";
import QuestionView from "./components/QuestionView";
import FormulaPractice from "./components/FormulaPractice";
import ReviewPanel from "./components/ReviewPanel";
import StudentMenu from "./components/StudentMenu";
import MeasurePanel from "./components/MeasurePanel";
import type { FormulaFontLevel } from "./data/formulas";

const FONT_KEY = "wb:formula-font:v1";
const FONT_LEVELS: readonly FormulaFontLevel[] = ["normal", "large", "xlarge"];

function loadFontLevel(): FormulaFontLevel {
  try {
    const v = window.localStorage.getItem(FONT_KEY) as FormulaFontLevel | null;
    return v && FONT_LEVELS.includes(v) ? v : "normal";
  } catch {
    return "normal";
  }
}

export default function App() {
  const { route, go, goFormula } = useRoute();
  const [student, setStudent] = useState<Student | null>(() => getStudent());
  // 字号是学生的全局阅读偏好：换题/刷新后保持；但每张公式卡仍按 key 整树重挂载。
  const [fontLevel, setFontLevel] = useState<FormulaFontLevel>(() => loadFontLevel());
  useStoreTick(); // 学生/草稿/提交变化时刷新目录状态点与署名

  useEffect(() => {
    wbMetrics.mark("app:mounted");
  }, []);

  const onFontLevel = (level: FormulaFontLevel) => {
    setFontLevel(level);
    try {
      window.localStorage.setItem(FONT_KEY, level);
    } catch {
      /* ignore */
    }
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div className="app-header-text">
          <p className="app-kicker">课堂自练 · 本机草稿 · React + TypeScript + Vite 静态发布版</p>
          <h1>平板数学练习册</h1>
        </div>
        <StudentMenu student={student} onChange={setStudent} />
      </header>

      <TopNav active={route.key} activeFormula={route.fkey} go={go} goFormula={goFormula} />

      <main className="app-main">
        <div className="app-layout">
          <div className="app-primary">
            {route.key ? (
              <QuestionView key={route.key} questionKey={route.key} student={student} />
            ) : route.fkey ? (
              <FormulaPractice key={route.fkey} cardKey={route.fkey} fontLevel={fontLevel} onFontLevel={onFontLevel} />
            ) : (
              <CatalogHome go={go} goFormula={goFormula} />
            )}
            <ReviewPanel />
          </div>
          <aside className="app-aside" aria-label="使用说明">
            <section className="help-card">
              <h2>三种进入方式</h2>
              <ul>
                <li>上方目录按钮：甲册第 7 / 19 题、乙册第 19 题，以及三张公式题卡。</li>
                <li>首页「册别 + 题号」直达（甲 19 / 乙 19）。</li>
                <li>网址直达：<code>?key=B19</code>（文字题）、<code>?fkey=C19</code>（公式题）。</li>
              </ul>
            </section>
            <section className="help-card">
              <h2>公式题怎么读</h2>
              <ul>
                <li>标准 / 大字 / 特大字三档：切换只改字号，分子、分母的上下归属永不改变。</li>
                <li>长等式与推导按「原式 → 续行①…」分行，行首带连接符，读序可逐项核实。</li>
                <li>长式点「横看全长」在独立灯箱左右滑动，正文不横向溢出，答案框始终留在原处。</li>
              </ul>
            </section>
            <section className="help-card">
              <h2>草稿与提交</h2>
              <ul>
                <li>文字题草稿键 <code>practice-draft:&lt;题号&gt;</code>；公式题独立键 <code>practice-formula-draft:&lt;卡&gt;</code>。</li>
                <li>切题按 key 整树重挂载，前一题排版不可能替代新题。</li>
                <li>「交答案」后在下方核对面板查看全部提交记录。</li>
              </ul>
            </section>
          </aside>
        </div>
      </main>

      <footer className="app-footer">
        <p>
          合成练习样本 · 公式为结构化数据渲染（无 MathML DOM 搬移、无运行期公式请求）·
          本地验收：<code>npm run acceptance</code>
        </p>
      </footer>

      {route.measure && <MeasurePanel />}
    </div>
  );
}
