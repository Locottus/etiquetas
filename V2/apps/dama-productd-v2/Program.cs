namespace DamaProductD.V2;

internal static class Program
{
    [STAThread]
    private static void Main()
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
        Application.Run(new MainForm());
    }
}