using DamaProductD.V2;
using Xunit;

namespace DamaProductD.V2.Tests;

public sealed class DaemonLoggerTests
{
    [Fact]
    public void RetentionDeletesOnlyExpiredMatchingFiles()
    {
        var directory = Directory.CreateTempSubdirectory("damaproductd-retention-").FullName;
        try
        {
            var expired = Path.Combine(directory, "DamaProductD_2020-01-01.log");
            var recent = Path.Combine(directory, "DamaProductD_today.log");
            var unrelated = Path.Combine(directory, "other.log");
            foreach (var file in new[] { expired, recent, unrelated }) File.WriteAllText(file, "x");
            File.SetLastWriteTime(expired, DateTime.Now.AddDays(-40));
            File.SetLastWriteTime(unrelated, DateTime.Now.AddDays(-40));

            Assert.Equal(0, DaemonLogger.DeleteOlderThan(directory, "DamaProductD_*.log", 0));
            Assert.Equal(1, DaemonLogger.DeleteOlderThan(directory, "DamaProductD_*.log", 30));
            Assert.False(File.Exists(expired));
            Assert.True(File.Exists(recent));
            Assert.True(File.Exists(unrelated));
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }

    [Fact]
    public void WritesToTheCurrentDayFile()
    {
        var directory = Directory.CreateTempSubdirectory("damaproductd-log-").FullName;
        try
        {
            var logger = new DaemonLogger(directory);
            logger.Info("hola");
            Assert.EndsWith($"DamaProductD_{DateTime.Now:yyyy-MM-dd}.log", logger.FilePath);
            Assert.Contains("[INFO] hola", File.ReadAllText(logger.FilePath));
        }
        finally
        {
            Directory.Delete(directory, recursive: true);
        }
    }
}
