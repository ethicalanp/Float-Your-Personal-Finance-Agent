export interface SplitAllocation {
  needsPaise: number;
  wantsPaise: number;
  savingsPaise: number;
}

/**
 * Deterministic largest-remainder allocation in integer paise so
 * needsPaise + wantsPaise + savingsPaise === totalIncomePaise.
 */
export function allocateBudgetPaiseClient(
  totalIncomePaise: number,
  needsPct: number,
  wantsPct: number,
  savingsPct: number,
): SplitAllocation {
  if (totalIncomePaise <= 0) {
    return { needsPaise: 0, wantsPaise: 0, savingsPaise: 0 };
  }
  const weights = [
    { key: "needs" as const, exact: (totalIncomePaise * Math.max(0, needsPct)) / 100 },
    { key: "wants" as const, exact: (totalIncomePaise * Math.max(0, wantsPct)) / 100 },
    { key: "savings" as const, exact: (totalIncomePaise * Math.max(0, savingsPct)) / 100 },
  ];
  const floored = weights.map((w) => ({
    key: w.key,
    floor: Math.floor(w.exact),
    rem: w.exact - Math.floor(w.exact),
  }));
  let remainder = totalIncomePaise - floored.reduce((acc, x) => acc + x.floor, 0);
  const byRem = [...floored].sort((a, b) => b.rem - a.rem);
  for (let i = 0; i < byRem.length && remainder > 0; i++) {
    byRem[i].floor += 1;
    remainder -= 1;
  }
  const map = Object.fromEntries(floored.map((x) => [x.key, x.floor])) as Record<
    "needs" | "wants" | "savings",
    number
  >;
  return {
    needsPaise: map.needs,
    wantsPaise: map.wants,
    savingsPaise: map.savings,
  };
}
