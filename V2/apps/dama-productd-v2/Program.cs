namespace DamaProductD.V2;

internal static class Program
{
    [STAThread]
    private static void Main(string[] args)
    {
        using var mutex = new Mutex(true, "Global\\DamaProductD.V2.SingleInstance", out var createdNew);
        if (!createdNew)
        {
            MessageBox.Show(
                "DamaProductD V2 ya está ejecutándose.",
                "Aplicación ya iniciada",
                MessageBoxButtons.OK,
                MessageBoxIcon.Information);
            return;
        }

        ApplicationConfiguration.Initialize();
        var logger = new DaemonLogger(Path.Combine(AppContext.BaseDirectory, "logs"));
        Application.SetUnhandledExceptionMode(UnhandledExceptionMode.CatchException);
        Application.ThreadException += (_, error) => logger.Error("Error no controlado en la interfaz", error.Exception);
        AppDomain.CurrentDomain.UnhandledException += (_, error) => logger.Error("Error fatal no controlado", error.ExceptionObject as Exception);
        TaskScheduler.UnobservedTaskException += (_, error) => { logger.Error("Tarea en segundo plano fallida", error.Exception); error.SetObserved(); };

        var startMinimized = args.Any(arg => arg.Equals("--minimized", StringComparison.OrdinalIgnoreCase));
        Application.Run(new MainForm(logger, startMinimized));
    }
}