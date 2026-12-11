import { useCallback, useEffect, useState } from "react";
import { QUESTION_ORDER, type QuestionKey } from "../data/lessons";
import { FORMULA_CARD_KEYS } from "../data/formulas";
import { wbMetrics } from "./metrics";

export interface RouteState {
  key: QuestionKey | null;
  /** 公式练习卡 key（A7 短式 / C19 长等式 / D19 推导），与文字题 key 互斥 */
  fkey: string | null;
  measure: boolean;
}

function parseKey(value: string | null): QuestionKey | null {
  if (value && (QUESTION_ORDER as readonly string[]).includes(value)) return value as QuestionKey;
  return null;
}

function parseFormulaKey(value: string | null): string | null {
  if (value && FORMULA_CARD_KEYS.includes(value)) return value;
  return null;
}

export function parseRoute(search: string): RouteState {
  const params = new URLSearchParams(search);
  return {
    key: parseKey(params.get("key")),
    fkey: parseFormulaKey(params.get("fkey")),
    measure: params.has("measure"),
  };
}

function toSearch(next: { key: QuestionKey | null; fkey: string | null; measure: boolean }): string {
  const params = new URLSearchParams();
  if (next.key) params.set("key", next.key);
  if (next.fkey) params.set("fkey", next.fkey);
  if (next.measure) params.set("measure", "1");
  const qs = params.toString();
  return qs ? "?" + qs : window.location.pathname + window.location.hash;
}

/** 轻量 query 路由：?key=A19|B19|A7 为文字/几何题，?fkey=A7|C19|D19 为公式题，均为同页 pushState。 */
export function useRoute(): {
  route: RouteState;
  go: (key: QuestionKey | null) => void;
  goFormula: (fkey: string | null) => void;
} {
  const [route, setRoute] = useState<RouteState>(() => parseRoute(window.location.search));

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.search));
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  const commit = useCallback((next: RouteState) => {
    window.history.pushState({}, "", toSearch(next));
    setRoute(next);
  }, []);

  const go = useCallback(
    (key: QuestionKey | null) => {
      wbMetrics.mark("nav:go:" + (key ?? "home"));
      commit({ key, fkey: null, measure: route.measure });
    },
    [commit, route.measure],
  );

  const goFormula = useCallback(
    (fkey: string | null) => {
      wbMetrics.mark("nav:go:formula:" + (fkey ?? "home"));
      commit({ key: null, fkey, measure: route.measure });
    },
    [commit, route.measure],
  );

  return { route, go, goFormula };
}
