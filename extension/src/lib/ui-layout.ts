/** 纯界面布局设置与换算：不依赖 chrome / DOM，供存储、输入框与单元测试共用。 */

export const MIN_INPUT_HEIGHT = 40;
export const DEFAULT_UI_ZOOM = 1;
export const UI_ZOOM_STEPS = [0.6, 0.7, 0.8, 0.9, 1, 1.1, 1.25, 1.5, 1.75, 2] as const;
/** 存储值允许范围（略宽于按钮档位，便于外部写入非档位值后安全收敛） */
const UI_ZOOM_MIN = 0.5;
const UI_ZOOM_MAX = 2.5;
/** Ctrl+滚轮 / 触控板捏合一次手势的节流间隔，避免一次手势连跳多档 */
export const ZOOM_WHEEL_INTERVAL_MS = 90;

export function normalizeUiZoom(value: unknown): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_UI_ZOOM;
  const clamped = Math.min(UI_ZOOM_MAX, Math.max(UI_ZOOM_MIN, value));
  return Math.round(clamped * 100) / 100;
}

/** 按预设档位向放大（+1）或缩小（-1）走一档；非档位值先落到相邻档位。 */
export function stepUiZoom(current: number, direction: 1 | -1): number {
  const c = normalizeUiZoom(current);
  const steps: readonly number[] = UI_ZOOM_STEPS;
  const exact = steps.indexOf(c);
  if (exact >= 0) {
    const next = Math.min(steps.length - 1, Math.max(0, exact + direction));
    return steps[next]!;
  }
  if (direction > 0) {
    const found = steps.find((s) => s > c + 1e-6);
    return found ?? steps[steps.length - 1]!;
  }
  for (let i = steps.length - 1; i >= 0; i--) {
    if (steps[i]! < c - 1e-6) return steps[i]!;
  }
  return steps[0]!;
}

export function normalizeInputHeight(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) return null;
  return Math.max(MIN_INPUT_HEIGHT, Math.round(Math.min(value, 2000)));
}

/**
 * 把用户选择的「布局像素」高度收敛到当前视口可容纳的范围。
 * 只用于当次显示，不回写用户偏好：窗口变小或缩放放大时临时收窄，窗口恢复后仍能回到用户拖出的高度。
 */
export function clampInputHeight(height: number, viewportHeight: number, uiZoom: number = DEFAULT_UI_ZOOM): number {
  const z = normalizeUiZoom(uiZoom);
  const vh = Number.isFinite(viewportHeight) && viewportHeight > 0 ? viewportHeight : 800;
  const maxLayoutHeight = Math.max(MIN_INPUT_HEIGHT, Math.round((vh * 0.6) / z));
  return Math.min(maxLayoutHeight, Math.max(MIN_INPUT_HEIGHT, Math.round(height)));
}

export type ZoomShortcutAction = "in" | "out" | "reset";

/**
 * 识别面板自身的缩放快捷键（Ctrl/Cmd + +/- / 0）。
 * Alt 同时按下时视为 AltGr 或组合快捷键，不拦截，避免吃掉非美式键盘的特殊字符输入。
 */
export function zoomShortcutFromKey(input: {
  key?: string;
  code?: string;
  ctrlKey?: boolean;
  metaKey?: boolean;
  altKey?: boolean;
  isComposing?: boolean;
  keyCode?: number;
}): ZoomShortcutAction | null {
  if (!(input.ctrlKey || input.metaKey) || input.altKey) return null;
  if (input.isComposing || input.keyCode === 229) return null;
  const key = input.key ?? "";
  const code = input.code ?? "";
  if (key === "+" || key === "=" || code === "Equal" || code === "NumpadAdd") return "in";
  if (key === "-" || key === "_" || code === "Minus" || code === "NumpadSubtract") return "out";
  if (key === "0" || code === "Digit0" || code === "Numpad0") return "reset";
  return null;
}
