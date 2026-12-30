import { describe, expect, it } from "vitest";
import {
  clampInputHeight,
  normalizeInputHeight,
  normalizeUiZoom,
  stepUiZoom,
  zoomShortcutFromKey,
} from "../src/lib/ui-layout";

describe("ui-layout 缩放与高度换算", () => {
  it("非法或缺失缩放值回退 100%，越界值收敛到安全区间", () => {
    expect(normalizeUiZoom(undefined)).toBe(1);
    expect(normalizeUiZoom("1.2")).toBe(1);
    expect(normalizeUiZoom(Number.NaN)).toBe(1);
    expect(normalizeUiZoom(0.1)).toBe(0.5);
    expect(normalizeUiZoom(5)).toBe(2.5);
    expect(normalizeUiZoom(1.234)).toBe(1.23);
  });

  it("档位步进单调且到头后停住", () => {
    expect(stepUiZoom(1, 1)).toBe(1.1);
    expect(stepUiZoom(1, -1)).toBe(0.9);
    expect(stepUiZoom(0.6, -1)).toBe(0.6);
    expect(stepUiZoom(2, 1)).toBe(2);
    expect(stepUiZoom(1.3, 1)).toBe(1.5);
    expect(stepUiZoom(1.3, -1)).toBe(1.25);
  });

  it("输入框高度规范化拒绝非法值并限制最小 40px", () => {
    expect(normalizeInputHeight(null)).toBeNull();
    expect(normalizeInputHeight(0)).toBeNull();
    expect(normalizeInputHeight("120")).toBeNull();
    expect(normalizeInputHeight(15)).toBe(40);
    expect(normalizeInputHeight(155.6)).toBe(156);
  });

  it("显示高度按可视视口与缩放换算上限，不把用户偏好改小", () => {
    // 可视高 1000、缩放 1.25：最大可视高度 600px，对应布局高度 480px
    expect(clampInputHeight(700, 1000, 1.25)).toBe(480);
    expect(clampInputHeight(300, 1000, 1.25)).toBe(300);
    expect(clampInputHeight(300, 1000, 1)).toBe(300);
    expect(clampInputHeight(10, 1000, 1)).toBe(40);
  });

  it("快捷键识别 Ctrl/Cmd + +/- / 0，放过 AltGr、输入法组合与普通按键", () => {
    expect(zoomShortcutFromKey({ ctrlKey: true, key: "-" })).toBe("out");
    expect(zoomShortcutFromKey({ ctrlKey: true, key: "=" , code: "Equal" })).toBe("in");
    expect(zoomShortcutFromKey({ ctrlKey: true, key: "+", code: "Equal" })).toBe("in");
    expect(zoomShortcutFromKey({ ctrlKey: true, code: "NumpadSubtract" })).toBe("out");
    expect(zoomShortcutFromKey({ ctrlKey: true, code: "NumpadAdd" })).toBe("in");
    expect(zoomShortcutFromKey({ ctrlKey: true, key: "0" })).toBe("reset");
    expect(zoomShortcutFromKey({ metaKey: true, key: "-" })).toBe("out");
    expect(zoomShortcutFromKey({ ctrlKey: true, altKey: true, key: "@" })).toBeNull();
    expect(zoomShortcutFromKey({ ctrlKey: true, key: "-", isComposing: true })).toBeNull();
    expect(zoomShortcutFromKey({ ctrlKey: true, key: "-", keyCode: 229 })).toBeNull();
    expect(zoomShortcutFromKey({ key: "-", ctrlKey: false })).toBeNull();
    expect(zoomShortcutFromKey({ ctrlKey: true, key: "b" })).toBeNull();
  });
});
