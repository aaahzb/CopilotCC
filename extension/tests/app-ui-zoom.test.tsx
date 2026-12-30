/** @vitest-environment jsdom */
import { act } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import App from "../src/entrypoints/sidepanel/App";
import { DEFAULTS, type ExtSettings } from "../src/lib/storage";
import { ZOOM_WHEEL_INTERVAL_MS } from "../src/lib/ui-layout";

vi.mock("../src/lib/page-extract", () => ({
  snapshotActiveTab: vi.fn(async () => ({ page: null, error: "测试不取页面" })),
  snapshotTab: vi.fn(async () => ({ page: null, error: "测试不取页面" })),
}));

type StorageChange = { oldValue?: unknown; newValue?: unknown };
type ChangedListener = (changes: Record<string, StorageChange>, areaName: string) => void;

/** 模拟真实 chrome.storage.local（含 onChanged 广播），验证真实 saveSettings/loadSettings 往返。 */
function installChromeStorageMock(initial: Record<string, unknown>) {
  const data: Record<string, unknown> = { ...initial };
  const listeners = new Set<ChangedListener>();
  const area = (name: string) => ({
    get: async (key: string) => ({ [key]: data[key] }),
    set: async (patch: Record<string, unknown>) => {
      const changes: Record<string, StorageChange> = {};
      for (const [k, v] of Object.entries(patch)) {
        if (JSON.stringify(data[k]) === JSON.stringify(v)) continue;
        changes[k] = { oldValue: data[k], newValue: v };
        data[k] = v;
      }
      if (Object.keys(changes).length > 0) {
        setTimeout(() => { for (const l of [...listeners]) l(changes, name); }, 0);
      }
    },
    remove: async (key: string) => { delete data[key]; },
  });
  (globalThis as Record<string, unknown>).chrome = {
    storage: {
      local: area("local"),
      session: area("session"),
      onChanged: {
        addListener: (fn: ChangedListener) => listeners.add(fn),
        removeListener: (fn: ChangedListener) => listeners.delete(fn),
      },
    },
    runtime: { sendMessage: vi.fn(async () => ({})) },
  };
  return { data };
}

class FakeWebSocket {
  static instances: FakeWebSocket[] = [];
  readyState = 0;
  onopen: (() => void) | null = null;
  onmessage: ((ev: { data: string }) => void) | null = null;
  onclose: (() => void) | null = null;
  onerror: (() => void) | null = null;
  constructor(public url: string) { FakeWebSocket.instances.push(this); }
  send(): void {}
  open(): void { this.readyState = 1; this.onopen?.(); }
  emit(message: unknown): void { this.onmessage?.({ data: JSON.stringify(message) }); }
  close(): void { this.readyState = 3; this.onclose?.(); }
}

const rootCleanups: Array<() => void> = [];
(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function mountApp(): Promise<{ host: HTMLDivElement; unmount: () => void }> {
  const host = document.createElement("div");
  document.body.append(host);
  const root: Root = createRoot(host);
  const cleanup = (): void => { act(() => root.unmount()); host.remove(); };
  rootCleanups.push(cleanup);
  await act(async () => {
    root.render(<App />);
    await new Promise((r) => setTimeout(r, 0));
  });
  const ws = FakeWebSocket.instances[FakeWebSocket.instances.length - 1];
  await act(async () => {
    ws?.open();
    ws?.emit({ type: "auth.ok" });
    ws?.emit({ type: "folder.bound", path: "D:/proj", sessionId: "s-1", resumed: false });
  });
  return {
    host,
    unmount: () => {
      const i = rootCleanups.indexOf(cleanup);
      if (i >= 0) rootCleanups.splice(i, 1);
      cleanup();
    },
  };
}

function pressKey(key: string, code: string, init: KeyboardEventInit = {}): KeyboardEvent {
  const event = new KeyboardEvent("keydown", { bubbles: true, cancelable: true, ctrlKey: true, key, code, ...init });
  act(() => { window.dispatchEvent(event); });
  return event;
}

function readStoredSettings(data: Record<string, unknown>): ExtSettings {
  return data["ccc.settings"] as ExtSettings;
}

describe("App 界面缩放与输入框高度持久化", () => {
  let store: ReturnType<typeof installChromeStorageMock>;
  beforeEach(() => {
    FakeWebSocket.instances = [];
    store = installChromeStorageMock({ "ccc.settings": { ...DEFAULTS, token: "tok" } });
    vi.stubGlobal("WebSocket", FakeWebSocket);
  });

  afterEach(() => {
    while (rootCleanups.length) {
      const cleanup = rootCleanups.pop();
      cleanup?.();
    }
    document.body.innerHTML = "";
    vi.unstubAllGlobals();
  });

  it("Ctrl+- / Ctrl++ / Ctrl+0 在侧边栏拦截浏览器默认行为并调整面板缩放，重新挂载后保留", async () => {
    const first = await mountApp();
    const rootEl = first.host.querySelector(".zoom-root") as HTMLElement;
    expect(rootEl.style.zoom).toBe("1");

    const minus = pressKey("-", "Minus");
    expect(minus.defaultPrevented).toBe(true); // 阻止 Chrome 去缩放背后的网页
    expect(first.host.querySelector(".zoom-root") && (first.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("0.9");
    expect(first.host.querySelector(".zoom-level")?.textContent).toBe("90%");

    pressKey("=", "Equal");
    expect((first.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("1");
    pressKey("=", "Equal");
    expect((first.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("1.1");
    pressKey("0", "Digit0");
    expect((first.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("1");

    pressKey("=", "Equal");
    await act(async () => { await Promise.resolve(); });
    expect(readStoredSettings(store.data).uiZoom).toBe(1.1);

    first.unmount();
    const second = await mountApp();
    expect((second.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("1.1");
    expect(second.host.querySelector(".zoom-level")?.textContent).toBe("110%");
    second.unmount();
  });

  it("顶栏缩放按钮可用；AltGr（Ctrl+Alt）不触发缩放", async () => {
    const view = await mountApp();
    act(() => { (view.host.querySelector('button[aria-label="放大界面"]') as HTMLButtonElement).click(); });
    expect((view.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("1.1");
    act(() => { (view.host.querySelector('button[aria-label="缩小界面"]') as HTMLButtonElement).click(); });
    expect((view.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("1");
    act(() => { (view.host.querySelector('button[aria-label="放大界面"]') as HTMLButtonElement).click(); });
    act(() => { (view.host.querySelector('button[aria-label="恢复 100% 界面缩放"]') as HTMLButtonElement).click(); });
    expect((view.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("1");

    const altGr = pressKey("-", "Minus", { altKey: true });
    expect(altGr.defaultPrevented).toBe(false);
    expect((view.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("1");
    view.unmount();
  });

  it("Ctrl+滚轮拦截默认行为并按节流步进", async () => {
    const view = await mountApp();
    const now = Date.now();
    const spy = vi.spyOn(Date, "now").mockReturnValue(now);
    try {
      const first = new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -120 });
      act(() => { window.dispatchEvent(first); });
      expect(first.defaultPrevented).toBe(true);
      expect((view.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("1.1");

      // 紧接其后的滚轮事件仍在节流窗口内：preventDefault 照做，但不连跳档位
      const second = new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: -120 });
      act(() => { window.dispatchEvent(second); });
      expect(second.defaultPrevented).toBe(true);
      expect((view.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("1.1");

      spy.mockReturnValue(now + ZOOM_WHEEL_INTERVAL_MS + 10);
      act(() => { window.dispatchEvent(new WheelEvent("wheel", { bubbles: true, cancelable: true, ctrlKey: true, deltaY: 120 })); });
      expect((view.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("1");
    } finally {
      spy.mockRestore();
    }
    view.unmount();
  });

  it("侧边栏拖出的输入框高度在隐藏重开后恢复，未拖动过的视图默认不受干扰", async () => {
    const first = await mountApp();
    const handle = first.host.querySelector(".input-resize-handle")!;
    act(() => handle.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientY: 300 })));
    act(() => document.dispatchEvent(new MouseEvent("mousemove", { clientY: 180 }))); // 上移 120px
    act(() => document.dispatchEvent(new MouseEvent("mouseup", {})));
    await act(async () => { await Promise.resolve(); });

    const savedHeight = readStoredSettings(store.data).inputHeight;
    expect(savedHeight).toBeGreaterThan(150);

    first.unmount(); // 隐藏侧边栏销毁页面
    const second = await mountApp(); // 再次打开侧边栏
    expect((second.host.querySelector("textarea") as HTMLTextAreaElement).style.height).toBe(`${savedHeight}px`);
    second.unmount();
  });

  it("侧边栏与弹窗同时打开时，一侧调整缩放和输入框高度会同步到另一侧", async () => {
    const viewA = await mountApp();
    const viewB = await mountApp();

    await act(async () => {
      (viewA.host.querySelector('button[aria-label="放大界面"]') as HTMLButtonElement).click();
      await new Promise((r) => setTimeout(r, 20));
    });
    expect((viewB.host.querySelector(".zoom-root") as HTMLElement).style.zoom).toBe("1.1");

    await act(async () => {
      const handleB = viewB.host.querySelector(".input-resize-handle")!;
      handleB.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, clientY: 300 }));
      document.dispatchEvent(new MouseEvent("mousemove", { clientY: 230 }));
      document.dispatchEvent(new MouseEvent("mouseup", {}));
      await new Promise((r) => setTimeout(r, 20));
    });

    expect((viewA.host.querySelector("textarea") as HTMLTextAreaElement).style.height)
      .toBe(`${readStoredSettings(store.data).inputHeight}px`);
    viewA.unmount();
    viewB.unmount();
  });
});
