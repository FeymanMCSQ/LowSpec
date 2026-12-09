using System;
using System.Collections.Generic;
using System.Diagnostics;
using System.Globalization;
using System.IO;
using System.Management;
using System.Reflection;
using System.Runtime.InteropServices;
using System.Text.RegularExpressions;
using System.Windows.Forms;
using Microsoft.Win32;

internal static class HardwareHelper
{
    private const string Name = "LowSpec Hardware Helper";
    private const string Protocol = @"Software\Classes\lowspec-hardware";
    private const string Preview = "https://lowspec-azure.vercel.app/";
    private const string Local = "http://127.0.0.1:3000/";

    [DllImport("kernel32.dll", SetLastError = true)]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static extern bool GetPhysicallyInstalledSystemMemory(out ulong memoryKiB);

    [STAThread]
    private static int Main(string[] args)
    {
        try
        {
            if (args.Length == 1)
            {
                switch (args[0])
                {
                    case "--unregister":
                        Registry.CurrentUser.DeleteSubKeyTree(Protocol, false);
                        return 0;
                    case "--probe":
                        List<string> fields = ReadHardware();
                        return fields.Exists(value => value.StartsWith("cpu="))
                            && fields.Exists(value => value.StartsWith("gpu="))
                            && fields.Exists(value => value.StartsWith("ramMiB=")) ? 0 : 2;
                }
                Match launch = Regex.Match(args[0],
                    @"\Alowspec-hardware://(detect|local|localhost)/?(?:\?request=([a-f0-9]{32}))?\z",
                    RegexOptions.CultureInvariant);
                if (!launch.Success) return 2;
                string host = launch.Groups[1].Value;
                string destination = host == "local" ? Local : host == "localhost" ? "http://localhost:3000/" : Preview;
                return Scan(destination, launch.Groups[2].Value);
            }
            if (args.Length != 0) return 2;
            if (MessageBox.Show(
                "Install the LowSpec hardware detector for this Windows account and open the demo with your specs?\n\n"
                + "It reads processor, graphics, and installed memory. You can review them before searching.",
                Name, MessageBoxButtons.OKCancel, MessageBoxIcon.Information) != DialogResult.OK) return 0;
            Install();
            return Scan(Preview, "");
        }
        catch (Exception error)
        {
            if (args.Length != 1 || args[0] != "--probe")
            {
                MessageBox.Show("The helper could not complete the request. " + error.Message,
                    Name, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            }
            return 1;
        }
    }

    private static void Install()
    {
        string directory = Path.Combine(Environment.GetFolderPath(Environment.SpecialFolder.LocalApplicationData), "LowSpec");
        Directory.CreateDirectory(directory);
        string source = Assembly.GetExecutingAssembly().Location;
        string installed = Path.Combine(directory, "LowSpecHardware.exe");
        if (!String.Equals(source, installed, StringComparison.OrdinalIgnoreCase)) File.Copy(source, installed, true);
        using (RegistryKey key = Registry.CurrentUser.CreateSubKey(Protocol))
        {
            key.SetValue("", "URL:LowSpec Hardware");
            key.SetValue("URL Protocol", "");
            using (RegistryKey command = key.CreateSubKey(@"shell\open\command"))
                command.SetValue("", "\"" + installed + "\" \"%1\"");
        }
    }

    private static List<string> ReadNames(string query)
    {
        var names = new List<string>();
        try
        {
            using (var search = new ManagementObjectSearcher(query))
            using (ManagementObjectCollection values = search.Get())
            {
                foreach (ManagementObject entry in values)
                using (entry)
                {
                    string value = Convert.ToString(entry["Name"]).Trim();
                    if (value.Length > 0 && value.Length <= 200 && !names.Contains(value)) names.Add(value);
                    if (names.Count == 8) break;
                }
            }
        }
        catch (ManagementException) { }
        catch (UnauthorizedAccessException) { }
        return names;
    }

    private static List<string> ReadHardware()
    {
        var fields = new List<string>();
        List<string> cpus = ReadNames("SELECT Name FROM Win32_Processor");
        if (cpus.Count > 0) fields.Add("cpu=" + Uri.EscapeDataString(cpus[0]));
        foreach (string gpu in ReadNames("SELECT Name FROM Win32_VideoController"))
        {
            if (!gpu.StartsWith("Microsoft Basic", StringComparison.OrdinalIgnoreCase) &&
                !gpu.StartsWith("Microsoft Remote Display", StringComparison.OrdinalIgnoreCase))
                fields.Add("gpu=" + Uri.EscapeDataString(gpu));
        }
        ulong memoryKiB;
        if (GetPhysicallyInstalledSystemMemory(out memoryKiB) && memoryKiB > 0)
            fields.Add("ramMiB=" + (memoryKiB / 1024).ToString(CultureInfo.InvariantCulture));
        return fields;
    }

    private static int Scan(string destination, string request)
    {
        List<string> hardware = ReadHardware();
        if (hardware.Count == 0)
        {
            MessageBox.Show("Windows did not return hardware information. You can enter your specs on LowSpec.",
                Name, MessageBoxButtons.OK, MessageBoxIcon.Warning);
            return 2;
        }
        if (request.Length > 0) hardware.Add("request=" + request);
        // The destination is fixed. The URL fragment stays in the browser.
        Process.Start(new ProcessStartInfo(destination + "#lowspec-hardware?" + String.Join("&", hardware))
        {
            UseShellExecute = true
        });
        return 0;
    }
}
