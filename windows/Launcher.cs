using System;
using System.Diagnostics;
using System.IO;
using System.Net;
using System.Windows.Forms;

static class Program {
  [STAThread]
  static void Main() {
    string dir = AppDomain.CurrentDomain.BaseDirectory.TrimEnd('\\');
    string url = "http://127.0.0.1:4178/";
    try {
      if (!Up(url)) {
        string node = FindNode();
        if (node == null) {
          MessageBox.Show("这台电脑还没有 Node.js。\n请先安装 Node.js 22 或更新的版本，再双击本程序。", "多元认知学习", MessageBoxButtons.OK, MessageBoxIcon.Warning);
          return;
        }
        var start = new ProcessStartInfo();
        start.FileName = node;
        start.Arguments = "\"" + Path.Combine(dir, "serve.mjs") + "\" run";
        start.WorkingDirectory = dir;
        start.UseShellExecute = false;
        start.CreateNoWindow = true;
        start.WindowStyle = ProcessWindowStyle.Hidden;
        Process.Start(start);
        for (int i = 0; i < 50 && !Up(url); i++) System.Threading.Thread.Sleep(200);
        if (!Up(url)) {
          MessageBox.Show("服务没有启动。\n如果 4178 端口被别的程序占用，先关掉那个程序再双击一次。", "多元认知学习", MessageBoxButtons.OK, MessageBoxIcon.Warning);
          return;
        }
      }
      string edge = FindEdge();
      if (edge != null) {
        var app = new ProcessStartInfo();
        app.FileName = edge;
        app.Arguments = "--app=" + url + " --window-size=1280,860 --new-window";
        app.UseShellExecute = false;
        Process.Start(app);
      } else {
        Process.Start(url);
      }
    } catch (Exception e) {
      MessageBox.Show(e.Message, "多元认知学习", MessageBoxButtons.OK, MessageBoxIcon.Error);
    }
  }

  static bool Up(string url) {
    try {
      var req = (HttpWebRequest)WebRequest.Create(url + "__vl");
      req.Timeout = 800;
      req.Proxy = null;
      using (var res = (HttpWebResponse)req.GetResponse()) return (int)res.StatusCode == 200;
    } catch { return false; }
  }

  static string FindNode() {
    string bundled = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "node", "node.exe");
    if (File.Exists(bundled)) return bundled;
    string installed = Path.Combine(Environment.GetEnvironmentVariable("ProgramFiles") ?? "", "nodejs", "node.exe");
    if (File.Exists(installed)) return installed;
    string path = Environment.GetEnvironmentVariable("PATH") ?? "";
    foreach (string dir in path.Split(';')) {
      try {
        string file = Path.Combine(dir.Trim(), "node.exe");
        if (file.Length > 10 && File.Exists(file)) return file;
      } catch { }
    }
    return null;
  }

  static string FindEdge() {
    string[] roots = {
      Environment.GetFolderPath(Environment.SpecialFolder.ProgramFilesX86),
      Environment.GetEnvironmentVariable("ProgramFiles") ?? ""
    };
    foreach (string root in roots) {
      if (root.Length == 0) continue;
      string file = Path.Combine(root, "Microsoft", "Edge", "Application", "msedge.exe");
      if (File.Exists(file)) return file;
    }
    return null;
  }
}
