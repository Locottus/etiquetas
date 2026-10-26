using System.Text;

namespace DamaProductD.V2;

public sealed class DaemonLogger
{
    private readonly object gate = new();
    private readonly string filePath;

    public event Action<string>? LineWritten;

    public DaemonLogger(string? directory = null)
    {
        var logDirectory = Path.GetFullPath(directory ?? Path.Combine(AppContext.BaseDirectory, "logs"));
        Directory.CreateDirectory(logDirectory);
        filePath = Path.Combine(logDirectory, $"DamaProductD_{DateTime.Now:yyyy-MM-dd}.log");
    }

    public string FilePath => filePath;
    public void Info(string message) => Write("INFO", message);
    public void Warning(string message) => Write("WARN", message);
    public void Error(string message, Exception? exception = null) => Write("ERROR", exception is null ? message : $"{message}: {exception.Message}");

    private void Write(string level, string message)
    {
        var line = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss.fff}] [{level}] {message}";
        lock (gate) File.AppendAllText(filePath, line + Environment.NewLine, Encoding.UTF8);
        LineWritten?.Invoke(line);
    }
}