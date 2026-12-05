import { execFile, spawn } from "node:child_process";

/** 选择框兜底超时：用户挂着不点也不至于让子进程永远悬挂 */
const PICK_TIMEOUT_MS = 5 * 60 * 1000;

/**
 * 弹系统原生文件夹选择框，返回所选绝对路径。
 * Windows 用 PowerShell FolderBrowserDialog（-STA + 置顶 owner 窗体），macOS 用 osascript choose folder。
 * 用户取消、平台不支持、执行出错统一返回 null（取消与不支持不区分，UI 保留手输路径的退路）。
 * @returns 所选路径；取消/不支持/出错返回 null
 */
export function pickFolder(): Promise<string | null> {
  if (process.platform === "win32") {
    // TopMost 要等窗体真正 Show 后才生效；只设置属性不显示时，对话框会压在浏览器窗口后面
    const script = [
      "Add-Type -AssemblyName System.Windows.Forms",
      "$owner = New-Object System.Windows.Forms.Form",
      "$owner.TopMost = $true; $owner.ShowInTaskbar = $false; $owner.FormBorderStyle = 'None'",
      "$owner.StartPosition = 'CenterScreen'; $owner.Width = 1; $owner.Height = 1; $owner.Opacity = 0.01",
      "$owner.Show()",
      "$d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = '选择要绑定的文件夹'",
      "if ($d.ShowDialog($owner) -eq 'OK') { [Console]::Out.Write($d.SelectedPath) }",
      "$owner.Close()",
    ].join("; ");
    return run("powershell", ["-NoProfile", "-STA", "-Command", script]);
  }
  if (process.platform === "darwin") {
    return run("osascript", ["-e", 'POSIX path of (choose folder with prompt "选择要绑定的文件夹")']);
  }
  return Promise.resolve(null);
}

/**
 * 执行外部命令并收集 stdout；任何失败（含用户取消的非零退出）都解析为 null。
 * @param cmd 可执行程序
 * @param args 参数列表
 * @returns 规范化后的路径（去掉末尾斜杠，保住盘符根目录）或 null
 */
function run(cmd: string, args: string[]): Promise<string | null> {
  return new Promise((resolve) => {
    // windowsHide 只藏子进程的控制台黑窗，GUI 选择框是子进程自建的窗口，不受影响
    execFile(cmd, args, { timeout: PICK_TIMEOUT_MS, windowsHide: true }, (err, stdout) => {
      if (err) return resolve(null);
      let p = stdout.trim().replace(/[\\/]+$/, ""); // macOS choose folder 结果末尾带 /
      if (/^[A-Za-z]:$/.test(p)) p += "\\"; // 选中盘符根目录时保住斜杠（"C:" 会被解析成 cwd）
      resolve(p.length > 0 ? p : null);
    });
  });
}

/**
 * 用系统文件管理器打开文件夹（win explorer / mac open / linux xdg-open）。
 * spawn 成功即视为已打开：explorer.exe 打开成功也常返回非零退出码，看退出码会误报失败。
 * @param p 要打开的文件夹绝对路径
 * @returns 是否成功拉起文件管理器进程
 */
export function openInFileManager(p: string): Promise<boolean> {
  const cmd = process.platform === "win32" ? "explorer.exe" : process.platform === "darwin" ? "open" : "xdg-open";
  return new Promise((resolve) => {
    try {
      // Explorer 是 GUI 程序：windowsHide=true 会把它的窗口也隐藏，必须显式保持可见。
      const child = spawn(cmd, [p], { detached: true, stdio: "ignore", windowsHide: false });
      child.on("spawn", () => {
        child.unref(); //  detached+unref：桥接退出不等文件管理器
        resolve(true);
      });
      child.on("error", () => resolve(false));
    } catch {
      resolve(false);
    }
  });
}
