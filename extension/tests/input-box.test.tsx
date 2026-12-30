/** @vitest-environment jsdom */
import React from "react";
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { InputBox } from "../src/components/InputBox";

const base: React.ComponentProps<typeof InputBox> = {
  disabled: false,
  readOnly: false,
  busy: false,
  attachEnabled: true,
  permissionMode: "auto",
  model: "fable",
  effort: "high",
  effectiveModel: "opus 5.5",
  effectiveEffort: null,
  fastMode: true,
  fastRuntime: { state: "on" },
  forceAttach: false,
  onToggleForceAttach: () => {},
  onToggleAttach: () => {},
  onModeChange: () => {},
  onModelChange: () => {},
  onEffortChange: () => {},
  onFastModeChange: () => {},
  draft: "",
  onDraftChange: () => {},
  onSend: () => {},
  onStop: () => {},
};

const roots: Root[] = [];
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
afterEach(() => {
  for (const root of roots.splice(0)) act(() => root.unmount());
  document.body.innerHTML = "";
});

/** 挂载真实 DOM，验证用户点击而不是仅检查静态标记。 */
function mount(patch: Partial<React.ComponentProps<typeof InputBox>> = {}): HTMLDivElement {
  const host = document.createElement("div");
  document.body.append(host);
  const root = createRoot(host);
  roots.push(root);
  act(() => root.render(<InputBox {...base} {...patch} />));
  return host;
}

/** 在 act 中派发真实点击，确保 React 更新已刷新后再断言。 */
function click(element: Element): void {
  act(() => element.dispatchEvent(new MouseEvent("click", { bubbles: true })));
}

function render(patch: Partial<React.ComponentProps<typeof InputBox>> = {}): string {
  return renderToStaticMarkup(<InputBox {...base} {...patch} />);
}

/** 只取发送行的实际值指示，避免下拉中的请求模型选项干扰断言。 */
function hintOf(html: string): string {
  return html.match(/<button[^>]*class="model-effort"[^>]*>([^<]*)<\/button>/)?.[1] ?? "";
}

describe("InputBox 原生 fast 与实际执行状态", () => {
  it("CC 实际模型优先，effort=null 不回退成请求值 high", () => {
    const html = render();
    expect(hintOf(html)).toBe("opus 5.5");
    expect(html).toContain("fast on");
    expect(html).toContain("CC fast on");
  });

  it("冷却期与禁用原因来自 CC，设置错误显示在设置区", () => {
    const html = render({ fastRuntime: { state: "cooldown", disabledReason: "network_error" }, settingsError: "native denied" });
    expect(html).toContain("冷却中（cooldown）");
    expect(html).toContain("网络错误");
    expect(html).toContain('role="alert"');
    expect(html).toContain("native denied");
  });

  it("等待真值时不伪造 on，busy 中仍显示真正的停止按钮", () => {
    const html = render({ busy: true, fastMode: false, fastRuntime: undefined });
    expect(html).toContain("fast off");
    expect(html).toContain("等待 CC 回报");
    expect(html).toContain("■ 停止");
  });

  it("实际权限模式独立于请求下拉显示，plan 不会篡改请求值", () => {
    const host = mount({ permissionMode: "auto", actualPermissionMode: "plan" });
    expect(host.querySelector(".permission-runtime")?.textContent).toBe("当前：计划模式");
    expect(host.querySelector<HTMLSelectElement>('select[title="权限模式"]')?.value).toBe("auto");
  });

  it("执行选项保持单行，effort 入口与 fast 真值位于下方状态组", () => {
    const host = mount();
    const toggles = host.querySelector(".toggles")!;
    expect(toggles.querySelectorAll("select")).toHaveLength(2);
    expect(toggles.textContent).not.toContain("CC fast");
    const status = host.querySelector(".execution-status")!;
    expect(status.querySelector(".model-effort")?.textContent).toBe("opus 5.5");
    expect(status.querySelector(".fast-runtime")?.textContent).toBe("(CC fast on)");
    const css = readFileSync("src/entrypoints/sidepanel/style.css", "utf8");
    const togglesRule = css.split(".input-box .toggles")[1]?.split("}")[0] ?? "";
    expect(togglesRule.replaceAll(" ", "")).toContain("flex-wrap:nowrap");
  });

  it("终端只读时禁用全部写控件但保留草稿，不伪造成生成中", () => {
    const host = mount({ readOnly: true, draft: "接管前草稿" });
    expect(host.querySelector<HTMLTextAreaElement>("textarea")?.value).toBe("接管前草稿");
    expect(host.querySelector<HTMLTextAreaElement>("textarea")?.disabled).toBe(true);
    expect(host.querySelector<HTMLSelectElement>('select[title="权限模式"]')?.disabled).toBe(true);
    expect(host.querySelectorAll<HTMLInputElement>('.toggles input[type="checkbox"]')).toHaveLength(2);
    expect(Array.from(host.querySelectorAll<HTMLInputElement>('.toggles input[type="checkbox"]')).every((input) => input.disabled)).toBe(true);
    expect(host.querySelector<HTMLButtonElement>(".model-effort")?.disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>(".force-attach")?.disabled).toBe(true);
    expect(host.querySelector<HTMLInputElement>('input[type="file"]')?.disabled).toBe(true);
    expect(host.querySelector<HTMLButtonElement>(".upload-btn")?.disabled).toBe(true);
    expect(host.querySelector(".stop-btn")).toBeNull();
    expect(Array.from(host.querySelectorAll<HTMLButtonElement>("button")).find((button) => button.textContent === "发送")?.disabled).toBe(true);
  });

  it("点击模型状态展开 effort，选择后回调并关闭", () => {
    const onEffortChange = vi.fn();
    const host = mount({ onEffortChange });
    click(host.querySelector(".model-effort")!);
    expect(host.querySelector('[role="listbox"]')).not.toBeNull();
    click(host.querySelector('[data-effort="medium"]')!);
    expect(onEffortChange).toHaveBeenCalledWith("medium");
    expect(host.querySelector('[role="listbox"]')).toBeNull();
  });

  it("点击状态组外部关闭 effort 弹层", () => {
    const host = mount();
    click(host.querySelector(".model-effort")!);
    expect(host.querySelector('[role="listbox"]')).not.toBeNull();
    act(() => document.body.dispatchEvent(new MouseEvent("mousedown", { bubbles: true })));
    expect(host.querySelector('[role="listbox"]')).toBeNull();
  });

  it("Escape 关闭 effort 弹层且不触发停止", () => {
    const onStop = vi.fn();
    const host = mount({ busy: true, onStop });
    click(host.querySelector(".model-effort")!);
    expect(host.querySelector('[role="listbox"]')).not.toBeNull();
    act(() => document.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", bubbles: true })));
    expect(host.querySelector('[role="listbox"]')).toBeNull();
    expect(onStop).not.toHaveBeenCalled();
  });

  it("模型下拉仍只发送模型变更", () => {
    const onModelChange = vi.fn();
    const host = mount({ onModelChange });
    const select = host.querySelector('select[title^="模型"]')!;
    act(() => {
      (select as HTMLSelectElement).value = "sonnet";
      select.dispatchEvent(new Event("change", { bubbles: true }));
    });
    expect(onModelChange).toHaveBeenCalledWith("sonnet");
  });

  it("自动档实际值未知时仍显示可点击的自动入口", () => {
    const host = mount({ model: "", effort: "", effectiveModel: undefined, effectiveEffort: undefined });
    expect(host.querySelector("button.model-effort")?.textContent).toBe("自动");
  });
});

describe("InputBox 输入法组合中的回车", () => {
  /** 在输入框派发可取消的回车 keydown。 @param ta 输入框。 @param isComposing 是否处于输入法组合。 @returns 已派发的事件。 */
  function pressEnter(ta: HTMLTextAreaElement, isComposing: boolean): KeyboardEvent {
    const event = new KeyboardEvent("keydown", {
      key: "Enter", bubbles: true, cancelable: true, isComposing,
    });
    act(() => ta.dispatchEvent(event));
    return event;
  }

  it("组合中回车只确认候选，不发送也不阻止输入法落字", async () => {
    const onSend = vi.fn();
    const host = mount({ draft: "nihao", onSend });
    const ta = host.querySelector("textarea")!;
    const event = pressEnter(ta, true);
    await act(async () => { await Promise.resolve(); });
    expect(onSend).not.toHaveBeenCalled();
    // 不 preventDefault，浏览器才能把组合中的字母按回车落成英文。
    expect(event.defaultPrevented).toBe(false);
  });

  it("组合确认后的下一次回车才发送", async () => {
    const onSend = vi.fn();
    const host = mount({ draft: "nihao", onSend });
    const ta = host.querySelector("textarea")!;
    pressEnter(ta, true);
    await act(async () => { await Promise.resolve(); });
    expect(onSend).not.toHaveBeenCalled();
    pressEnter(ta, false);
    await act(async () => { await Promise.resolve(); });
    expect(onSend).toHaveBeenCalledWith("nihao", []);
  });
});

describe("InputBox 输入框拖拽调高度", () => {
  it("消息区底缘有拖拽手柄，光标上下箭头，原生右下角手柄停用", () => {
    const host = mount();
    expect(host.querySelector(".input-resize-handle")).not.toBeNull();
    const css = readFileSync("src/entrypoints/sidepanel/style.css", "utf8");
    const handleRule = css.split(".input-box .input-resize-handle")[1]?.split("}")[0] ?? "";
    expect(handleRule.replaceAll(" ", "")).toContain("cursor:ns-resize");
    const taRule = css.split(".input-box textarea")[1]?.split("}")[0] ?? "";
    expect(taRule.replaceAll(" ", "")).toContain("resize:none");
  });

  it("向上拖增大输入框，向下拖缩小，松开后不再跟随", () => {
    const host = mount();
    const handle = host.querySelector(".input-resize-handle")!;
    const ta = host.querySelector("textarea")!;
    act(() => handle.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientY: 300 })));
    act(() => document.dispatchEvent(new MouseEvent("mousemove", { clientY: 200 }))); // 上移 100 → 高度 +100
    const grown = parseInt(ta.style.height, 10);
    expect(grown).toBeGreaterThan(100);
    act(() => document.dispatchEvent(new MouseEvent("mousemove", { clientY: 250 }))); // 相对起点上移 50
    expect(parseInt(ta.style.height, 10)).toBe(grown - 50);
    act(() => document.dispatchEvent(new MouseEvent("mouseup", {})));
    act(() => document.dispatchEvent(new MouseEvent("mousemove", { clientY: 100 })));
    expect(parseInt(ta.style.height, 10)).toBe(grown - 50); // 松开后不再变
  });

  it("向下拖有高度下限，不会缩没", () => {
    const host = mount();
    const handle = host.querySelector(".input-resize-handle")!;
    const ta = host.querySelector("textarea")!;
    act(() => handle.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientY: 100 })));
    act(() => document.dispatchEvent(new MouseEvent("mousemove", { clientY: 5000 })));
    expect(parseInt(ta.style.height, 10)).toBe(40);
  });

  it("拖动过程只在松手时提交一次持久化高度", () => {
    const onInputHeightChange = vi.fn();
    const host = mount({ inputHeight: null, onInputHeightChange });
    const handle = host.querySelector(".input-resize-handle")!;
    act(() => handle.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientY: 300 })));
    act(() => document.dispatchEvent(new MouseEvent("mousemove", { clientY: 250 })));
    act(() => document.dispatchEvent(new MouseEvent("mousemove", { clientY: 200 })));
    expect(onInputHeightChange).not.toHaveBeenCalled();
    act(() => document.dispatchEvent(new MouseEvent("mouseup", {})));
    expect(onInputHeightChange).toHaveBeenCalledTimes(1);
    expect(onInputHeightChange).toHaveBeenLastCalledWith(66 + 100);
  });

  it("挂载时恢复传入的高度，props 更新非拖拽态同步，双击恢复默认", () => {
    const onInputHeightChange = vi.fn();
    const host = mount({ inputHeight: 132, onInputHeightChange });
    const ta = host.querySelector("textarea")!;
    expect(ta.style.height).toBe("132px");

    act(() => host.querySelector(".input-resize-handle")!.dispatchEvent(new MouseEvent("dblclick", { bubbles: true })));
    expect(ta.style.height).toBe("");
    expect(onInputHeightChange).toHaveBeenCalledWith(null);
  });

  it("缩放倍率不为 1 时按布局像素换算位移和最大高度", () => {
    const onInputHeightChange = vi.fn();
    const host = mount({ uiZoom: 2, inputHeight: 100, onInputHeightChange });
    const handle = host.querySelector(".input-resize-handle")!;
    const ta = host.querySelector("textarea")!;
    expect(ta.style.height).toBe("100px");
    act(() => handle.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientY: 300 })));
    act(() => document.dispatchEvent(new MouseEvent("mousemove", { clientY: 200 }))); // 上移 100 可视 px = 50 布局 px
    expect(ta.style.height).toBe("150px");
    act(() => document.dispatchEvent(new MouseEvent("mouseup", {})));
    expect(onInputHeightChange).toHaveBeenLastCalledWith(150);
  });

  it("拖拽途中组件被卸载（隐藏侧边栏）也会保存当前高度", () => {
    const onInputHeightChange = vi.fn();
    const host = document.createElement("div");
    document.body.append(host);
    const root = createRoot(host);
    act(() => root.render(<InputBox {...base} onInputHeightChange={onInputHeightChange} />));
    const handle = host.querySelector(".input-resize-handle")!;
    act(() => handle.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientY: 300 })));
    act(() => document.dispatchEvent(new MouseEvent("mousemove", { clientY: 220 })));
    expect(onInputHeightChange).not.toHaveBeenCalled();
    act(() => root.unmount());
    expect(onInputHeightChange).toHaveBeenCalledTimes(1);
    expect(onInputHeightChange).toHaveBeenLastCalledWith(66 + 80);
    act(() => document.dispatchEvent(new MouseEvent("mouseup", {})));
    expect(onInputHeightChange).toHaveBeenCalledTimes(1);
  });
});
