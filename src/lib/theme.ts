/**
 * 현황판 테마 토큰의 단일 원천. globals.css 의 @theme 블록은 이 값을 그대로
 * 복제한다(테스트가 두 곳의 일치를 검사). 지도 레이어는 이 파일을 직접
 * import 하지 않고 스펙의 RGB 리터럴을 쓴다(레이어 테스트가 리터럴을 고정).
 */
export const THEME = {
  paper: "#faf9f5",
  surface: "#eff1e9",
  ink: "#25372e",
  inkMuted: "#626c64",
  line: "#d8ddd4",
  accent: "#25634f",
  accentSoft: "#e4eee3",
  positive: "#357255",
  // Text variants remain readable on the paper, sage and selected surfaces.
  accentText: "#20553f",
  positiveText: "#2d6047",
  warning: "#a86139",
  warningSoft: "#f5e9dc",
  warningText: "#874522",
} as const;

export type ThemeToken = keyof typeof THEME;

/** Surfaces shared with the atlas CSS; data colors retain their meaning. */
export const HUD_THEME = {
  panelFill: "#fdfcf8",
  panelRaised: "#eff1e9",
  border: THEME.line,
  radius: 10,
  transitionMs: 180,
} as const;

function hexToRgb(hex: string): [number, number, number] {
  const m = /^#([0-9a-fA-F]{2})([0-9a-fA-F]{2})([0-9a-fA-F]{2})$/.exec(hex);
  if (!m) throw new Error(`theme: not a #rrggbb color: ${hex}`);
  return [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)];
}

function channel(c: number): number {
  const s = c / 255;
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/** WCAG 2.1 relative luminance of a #rrggbb color (0 = black, 1 = white). */
export function relativeLuminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex);
  return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
}

/** WCAG 2.1 contrast ratio (1..21) between two #rrggbb colors, order-independent. */
export function contrastRatio(a: string, b: string): number {
  const la = relativeLuminance(a);
  const lb = relativeLuminance(b);
  const [hi, lo] = la >= lb ? [la, lb] : [lb, la];
  return (hi + 0.05) / (lo + 0.05);
}
