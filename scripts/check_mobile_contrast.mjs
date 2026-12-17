import { LIGHT_PALETTE, DARK_PALETTE } from "../packages/ui-tokens/src/index.ts";

function hexToRgb(hex) {
  const clean = hex.replace("#", "");
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16),
  ];
}

function relLuminance([r, g, b]) {
  const toLinear = (c) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fg, bg) {
  const l1 = relLuminance(hexToRgb(fg));
  const l2 = relLuminance(hexToRgb(bg));
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

const PAIRS = [
  ["ink", "bg"],
  ["mute", "bg"],
  ["faint", "bg"],
  ["ocean", "bg"],
  ["accent", "bg"],
  ["ink", "soft"],
  ["mute", "soft"],
  ["cardInk", "card"],
  ["cardMute", "card"],
  ["ocean", "card"],
  ["accent", "card"],
  ["ok", "card"],
  ["warn", "card"],
  ["bad", "card"],
  ["agent", "card"],
  ["accentInk", "accent"],
];

let failed = false;
for (const [name, palette] of [
  ["LIGHT_PALETTE", LIGHT_PALETTE],
  ["DARK_PALETTE", DARK_PALETTE],
]) {
  for (const [fgKey, bgKey] of PAIRS) {
    const ratio = contrastRatio(palette[fgKey], palette[bgKey]);
    const ok = ratio >= 4.5;
    if (!ok) {
      failed = true;
      console.error(`FAIL ${name}: ${fgKey} (${palette[fgKey]}) on ${bgKey} (${palette[bgKey]}) = ${ratio.toFixed(2)}:1 (< 4.5:1)`);
    }
  }
}

if (failed) {
  process.exit(1);
}
console.log("PASS: All LIGHT_PALETTE and DARK_PALETTE token pairs meet WCAG AA (>= 4.5:1).");
