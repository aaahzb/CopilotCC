import { EventEmitter } from "node:events";
import { beforeEach, describe, expect, it, vi } from "vitest";

const { execFileMock, spawnMock } = vi.hoisted(() => ({
  execFileMock: vi.fn(),
  spawnMock: vi.fn(),
}));
vi.mock("node:child_process", () => ({
  execFile: (...args: unknown[]) => execFileMock(...args),
  spawn: (...args: unknown[]) => spawnMock(...args),
}));

import { openInFileManager, pickFolder } from "../src/folder-picker";

describe("openInFileManager", () => {
  beforeEach(() => {
    spawnMock.mockReset();
  });

  it.skipIf(process.platform !== "win32")("Windows 启动 Explorer 时不得隐藏 GUI 窗口", async () => {
    const child = Object.assign(new EventEmitter(), { unref: vi.fn() });
    spawnMock.mockReturnValue(child);

    const pending = openInFileManager("D:\\notes");
    child.emit("spawn");

    await expect(pending).resolves.toBe(true);
    expect(spawnMock).toHaveBeenCalledWith("explorer.exe", ["D:\\notes"], {
      detached: true,
      stdio: "ignore",
      windowsHide: false,
    });
    expect(child.unref).toHaveBeenCalledOnce();
  });
});

describe.skipIf(process.platform !== "win32")("pickFolder", () => {
  beforeEach(() => {
    execFileMock.mockReset();
  });

  function respond(stdout: string, err: Error | null = null): void {
    execFileMock.mockImplementation((_cmd: string, _args: string[], _options: unknown, callback: (e: Error | null, out: string) => void) => {
      callback(err, stdout);
    });
  }

  it("Windows 选择框先显示置顶 owner 再弹框", async () => {
    respond("");

    await pickFolder();

    const [cmd, params, options] = execFileMock.mock.calls[0] as [
      string,
      string[],
      { windowsHide: boolean },
    ];
    const script = params[params.length - 1];
    expect(cmd).toBe("powershell");
    expect(params).toContain("-STA");
    expect(script).toContain("$owner.TopMost = $true");
    expect(script).toContain("$owner.Show()");
    expect(script).toContain("$d.ShowDialog($owner)");
    expect(options.windowsHide).toBe(true);
  });

  it("返回路径时去掉末尾斜杠", async () => {
    respond("D:\\notes\\");

    await expect(pickFolder()).resolves.toBe("D:\\notes");
  });

  it("选中盘符根目录时保住反斜杠", async () => {
    respond("C:");

    await expect(pickFolder()).resolves.toBe("C:\\");
  });

  it("用户取消时返回 null", async () => {
    respond("", Object.assign(new Error("cancelled"), { code: 1 }));

    await expect(pickFolder()).resolves.toBeNull();
  });
});
