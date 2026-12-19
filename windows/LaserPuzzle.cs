// Avvia LaserPuzzle in una finestra dedicata di Chrome (o Edge).
// La pagina HTML è incorporata nell'exe.
using System;
using System.Diagnostics;
using System.IO;
using System.Reflection;
using System.Windows.Forms;
using Microsoft.Win32;

[assembly: AssemblyTitle("LaserPuzzle")]
[assembly: AssemblyProduct("LaserPuzzle")]
[assembly: AssemblyCopyright("Copyright 2026 Giacomo Peli - Apache License 2.0")]

static class Program
{
    [STAThread]
    static void Main()
    {
        try
        {
            string dir = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LaserPuzzle");
            Directory.CreateDirectory(dir);
            string page = Path.Combine(dir, "LaserPuzzle.html");
            byte[] data;
            using (Stream s = Assembly.GetExecutingAssembly().GetManifestResourceStream("app.html"))
            using (MemoryStream m = new MemoryStream()) { s.CopyTo(m); data = m.ToArray(); }
            File.WriteAllBytes(page, data);

            string name = "chrome", browser = Find("chrome.exe", @"Google\Chrome\Application\chrome.exe");
            if (browser == null) { name = "edge"; browser = Find("msedge.exe", @"Microsoft\Edge\Application\msedge.exe"); }
            if (browser == null) { Process.Start(page); return; }

            // Profilo separato: non tocca schede, estensioni o impostazioni personali
            string args = "--app=\"" + new Uri(page).AbsoluteUri + "\" --user-data-dir=\"" + Path.Combine(dir, name) +
                          "\" --window-size=1440,900 --no-first-run --no-default-browser-check --disable-sync";
            Process.Start(new ProcessStartInfo(browser, args) { UseShellExecute = false });
        }
        catch (Exception e)
        {
            MessageBox.Show("Impossibile avviare LaserPuzzle.\n\n" + e.Message, "LaserPuzzle", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    static string Find(string exe, string tail)
    {
        foreach (RegistryKey root in new[] { Registry.CurrentUser, Registry.LocalMachine })
            using (RegistryKey k = root.OpenSubKey(@"SOFTWARE\Microsoft\Windows\CurrentVersion\App Paths\" + exe))
            {
                string p = k == null ? null : k.GetValue(null) as string;
                if (p != null && File.Exists(p = p.Trim('"'))) return p;
            }
        foreach (string v in new[] { "ProgramW6432", "ProgramFiles", "ProgramFiles(x86)", "LocalAppData" })
        {
            string b = Environment.GetEnvironmentVariable(v);
            if (!string.IsNullOrEmpty(b) && File.Exists(Path.Combine(b, tail))) return Path.Combine(b, tail);
        }
        return null;
    }
}
