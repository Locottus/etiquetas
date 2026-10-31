using System.Text;

namespace DamaProductD.V2;

public sealed class DaemonLogger
{
    private readonly object gate = new();

    public event Action<string>? LineWritten;

    public DaemonLogger(string? directory = null)
    {
        LogDirectory = Path.GetFullPath(directory ?? Path.Combine(AppContext.BaseDirectory, "logs"));
        Directory.CreateDirectory(LogDirectory);
    }

    public string LogDirectory { get; }
    // Resolved per write so a daemon running for days rotates to a new file each day.
    public string FilePath => Path.Combine(LogDirectory, $"DamaProductD_{DateTime.Now:yyyy-MM-dd}.log");
    public void Info(string message) => Write("INFO", message);
    public void Warning(string message) => Write("WARN", message);
    public void Error(string message, Exception? exception = null) => Write("ERROR", exception is null ? message : $"{message}: {exception.Message}");

    private void Write(string level, string message)
    {
        var line = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff}] [{level}] {message}";
        lock (gate) File.AppendAllText(FilePath, line + Environment.NewLine, Encoding.UTF8);
        LineWritten?.Invoke(line);
    }

    public static int DeleteOlderThan(string directory, string pattern, int days)
    {
        if (days <= 0 || !Directory.Exists(directory)) return 0;
        var limit = DateTime.Now.AddDays(-days);
        var deleted = 0;
        foreach (var file in Directory.EnumerateFiles(directory, pattern))
        {
            try
            {
                if (File.GetLastWriteTime(file) >= limit) continue;
                File.Delete(file);
                deleted++;
            }
            catch (Exception exception) when (exception is IOException or UnauthorizedAccessException)
            {
            }
        }
        return deleted;
    }
}