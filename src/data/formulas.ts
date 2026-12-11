/**
 * 公式题数据模型（窄屏大字专项）。
 *
 * 设计要点：
 * - 公式是**结构化数据**而非一段 MathML/HTML 字符串。分子、分母在数据层就是
 *   两个独立数组，渲染层只按结构输出，任何字号切换都只改 CSS 变量、不移动 DOM，
 *   从根上杜绝旧版 `mfrac.append(分子)` 把分子挪到分母之后的上下错位。
 * - 长等式与推导按“步（step）”组织：每一步有行首标注（原式/续行①…）与与上一行
 *   的连接符（=），学生可以逐项核对读序，续行之后原式顺序仍然明确。
 * - 全部数据随主包内联加载，公式渲染不发起任何异步请求，字号切换是纯本地重排。
 */

export type FormulaFontLevel = "normal" | "large" | "xlarge";

export const FORMULA_FONT_LEVELS: readonly FormulaFontLevel[] = ["normal", "large", "xlarge"];

export const FORMULA_FONT_LABEL: Record<FormulaFontLevel, string> = {
  normal: "标准字号",
  large: "大字",
  xlarge: "特大字",
};

/** 公式抽象节点。frac 的分子 num / 分母 den 是两个互不相交的节点数组。 */
export type FNode =
  | { kind: "num"; text: string }
  | { kind: "op"; text: string }
  | { kind: "frac"; num: FNode[]; den: FNode[] };

export interface FormulaStep {
  /** 行首标注：原式 / 续行① …… 明确这一行在整条推导中的位置 */
  lead: string;
  /** 与上一行的连接符，渲染在行首（首行除外），保证续行读序不断 */
  connector?: "=";
  nodes: FNode[];
  /** 本行的线性人话读法（aria 朗读与验收核对共用） */
  spoken: string;
}

export type FormulaKind = "short" | "long" | "derivation";

export interface FormulaCard {
  key: string;
  kind: FormulaKind;
  title: string;
  /** 卡片内的题号小字 */
  kicker: string;
  /** 给学生的任务说明 */
  instruction: string;
  steps: FormulaStep[];
}

/* 节点构造小工具，让题库保持紧凑可读 */
const n = (text: string): FNode => ({ kind: "num", text });
const op = (text: string): FNode => ({ kind: "op", text });
const frac = (num: FNode[], den: FNode[]): FNode => ({ kind: "frac", num, den });

/**
 * A7 普通短公式：3/5 = 6/10（两个简单分数，一行放得下）。
 */
const A7: FormulaCard = {
  key: "A7",
  kind: "short",
  title: "甲册第 7 题 · 比例短式",
  kicker: "甲册 · 第 7 题 · 短公式",
  instruction: "先核对每个分数的分子在上、分母在下，再把读法与化简思路写进答案框。",
  steps: [
    {
      lead: "短式",
      nodes: [frac([n("3")], [n("5")]), op("="), frac([n("6")], [n("10")])],
      spoken: "五分之三等于十分之六",
    },
  ],
};

/**
 * C19 超过一行的长等式：含两个嵌套分数，三行用等号续接，
 * 最后一行给出通分分子求和。390px 大字下必然换行，靠分行与原子分数保证可读。
 */
const C19: FormulaCard = {
  key: "C19",
  kind: "long",
  title: "丙册第 19 题 · 超长等式",
  kicker: "丙册 · 第 19 题 · 长等式（含嵌套分数）",
  instruction:
    "这条等式超过一行：请按“原式 → 续行① → 续行②”的顺序逐项核对，确认每个嵌套分数的分子、分母归属后，在答案框写出续行②的通分依据。",
  steps: [
    {
      lead: "原式",
      nodes: [
        frac([n("1"), op("+"), frac([n("2")], [n("3")])], [n("4"), op("−"), frac([n("1")], [n("7")])]),
        op("+"),
        frac([n("3")], [n("5")]),
        op("+"),
        frac([frac([n("2")], [n("9")])], [frac([n("1")], [n("6")])]),
        op("+"),
        frac([n("5")], [n("8")]),
        op("="),
      ],
      spoken: "（一加上三分之二）除以（四减去七分之一），加上五分之三，加上（九分之二除以六分之一），再加上八分之五，等于",
    },
    {
      lead: "续行①",
      connector: "=",
      nodes: [
        frac([n("35")], [n("81")]),
        op("+"),
        frac([n("3")], [n("5")]),
        op("+"),
        frac([n("4")], [n("3")]),
        op("+"),
        frac([n("5")], [n("8")]),
        op("="),
      ],
      spoken: "等于八十一分之三十五，加五分之三，加三分之四，加八分之五，等于",
    },
    {
      lead: "续行②",
      connector: "=",
      nodes: [
        frac(
          [n("1400"), op("+"), n("1944"), op("+"), n("4320"), op("+"), n("2025")],
          [n("3240")],
        ),
        op("="),
        frac([n("9689")], [n("3240")]),
      ],
      spoken: "等于三千二百四十分之（一千四百加一千九百四十四加四千三百二十加二千零二十五），等于三千二百四十分之九千六百八十九",
    },
  ],
};

/**
 * D19 带续行的推导：解分式比例 (1+2/3)/x = 5/9。
 * 续行①之后仍保留“原式”的左右顺序，每一步只做一种变形，末行求出 x。
 */
const D19: FormulaCard = {
  key: "D19",
  kind: "derivation",
  title: "丁册第 19 题 · 续行推导",
  kicker: "丁册 · 第 19 题 · 续行推导（含嵌套分数）",
  instruction:
    "这条推导带有续行：先确认原式左右两边的顺序与嵌套分数归属，再沿续行①②③逐行核对变形，最后在答案框写出 x 的值与每一步依据。",
  steps: [
    {
      lead: "原式",
      nodes: [frac([n("1"), op("+"), frac([n("2")], [n("3")])], [n("x")]), op("="), frac([n("5")], [n("9")])],
      spoken: "x 分之（一加上三分之二）等于九分之五",
    },
    {
      lead: "续行① · 两边同乘 x",
      connector: "=",
      nodes: [
        n("1"),
        op("+"),
        frac([n("2")], [n("3")]),
        op("="),
        frac([n("5"), op("×"), n("x")], [n("9")]),
      ],
      spoken: "两边同乘 x，等于一加上三分之二等于九分之五 x",
    },
    {
      lead: "续行②",
      connector: "=",
      nodes: [frac([n("5")], [n("3")]), op("="), frac([n("5"), op("×"), n("x")], [n("9")])],
      spoken: "等于三分之五等于九分之五 x",
    },
    {
      lead: "续行③ · 两边同乘 9/5",
      connector: "=",
      nodes: [
        n("x"),
        op("="),
        frac([n("5")], [n("3")]),
        op("×"),
        frac([n("9")], [n("5")]),
        op("="),
        n("3"),
      ],
      spoken: "两边同乘五分之九，等于 x 等于三分之五乘五分之九，等于三",
    },
  ],
};

export const FORMULA_CARDS: Record<string, FormulaCard> = { A7, C19, D19 };

export const FORMULA_CARD_KEYS = Object.keys(FORMULA_CARDS);
