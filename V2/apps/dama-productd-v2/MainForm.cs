using System.Drawing;

namespace DamaProductD.V2;

public sealed class MainForm : Form
{
    private readonly TextBox emailInput = new() { Width = 260 };
    private readonly TextBox passwordInput = new() { Width = 220, UseSystemPasswordChar = true };
    private readonly DateTimePicker scheduleInput = new() { Format = DateTimePickerFormat.Custom, CustomFormat = "HH:mm", ShowUpDown = true, Width = 90 };
    private readonly TextBox logOutput = new() { Multiline = true, ReadOnly = true, ScrollBars = ScrollBars.Both, Dock = DockStyle.Fill, WordWrap = false };
    private readonly Button runButton = new() { Text = "Ejecutar importación", AutoSize = true };
    private readonly Button testApiButton = new() { Text = "Probar API", AutoSize = true };
    private readonly Button testSourceButton = new() { Text = "Probar origen", AutoSize = true };
    private readonly System.Windows.Forms.Timer scheduler = new() { Interval = 30000 };
    private readonly DaemonLogger logger;
    private DaemonConfig? config;
    private bool loadingSchedule;
    private bool executing;
    private DateTime lastScheduledRun = DateTime.MinValue;

    public MainForm()
    {
        Text = "DamaProductD V2";
        MinimumSize = new Size(820, 560);
        Size = new Size(1040, 720);
        StartPosition = FormStartPosition.CenterScreen;
        logger = new DaemonLogger(Path.Combine(AppContext.BaseDirectory, "logs"));
        logger.LineWritten += AppendLog;
        BuildLayout();
        Load += OnLoad;
        FormClosing += OnClosing;
        scheduler.Tick += OnSchedulerTick;
        runButton.Click += async (_, _) => await RunManualAsync();
        testApiButton.Click += async (_, _) => await TestApiAsync();
        testSourceButton.Click += async (_, _) => await TestSourceAsync();
        scheduleInput.ValueChanged += OnScheduleChanged;
    }

    private void BuildLayout()
    {
        var root = new TableLayoutPanel { Dock = DockStyle.Fill, ColumnCount = 1, RowCount = 3, Padding = new Padding(12) };
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        root.RowStyles.Add(new RowStyle(SizeType.AutoSize));
        root.RowStyles.Add(new RowStyle(SizeType.Percent, 100));

        var auth = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, WrapContents = true, Padding = new Padding(0, 0, 0, 8) };
        auth.Controls.Add(new Label { Text = "Usuario API", AutoSize = true, Margin = new Padding(0, 8, 6, 0) });
        auth.Controls.Add(emailInput);
        auth.Controls.Add(new Label { Text = "Contraseña", AutoSize = true, Margin = new Padding(10, 8, 6, 0) });
        auth.Controls.Add(passwordInput);
        auth.Controls.Add(testApiButton);
        root.Controls.Add(auth, 0, 0);

        var actions = new FlowLayoutPanel { Dock = DockStyle.Top, AutoSize = true, WrapContents = true, Padding = new Padding(0, 0, 0, 8) };
        actions.Controls.Add(runButton);
        actions.Controls.Add(testSourceButton);
        actions.Controls.Add(new Label { Text = "Ejecución diaria", AutoSize = true, Margin = new Padding(12, 8, 6, 0) });
        actions.Controls.Add(scheduleInput);
        root.Controls.Add(actions, 0, 1);
        root.Controls.Add(logOutput, 0, 2);
        Controls.Add(root);
    }

    private void OnLoad(object? sender, EventArgs args)
    {
        try
        {
            var configPath = Environment.GetEnvironmentVariable("DAMAPRODUCTD_CONFIG");
            config = DaemonConfig.Load(string.IsNullOrWhiteSpace(configPath) ? null : configPath);
            emailInput.Text = config.Api.Email;
            loadingSchedule = true;
            scheduleInput.Value = DateTime.Today.Add(TimeSpan.Parse(config.Schedule.Time));
            loadingSchedule = false;
            scheduler.Start();
            logger.Info($"DamaProductD V2 iniciado. Destino connectionId={config.Target.ConnectionId}, storeId={config.Target.StoreId}.");
            logger.Info($"Log: {logger.FilePath}");
        }
        catch (Exception exception)
        {
            logger.Error("No se pudo cargar la configuración", exception);
            MessageBox.Show(exception.Message, "Configuración requerida", MessageBoxButtons.OK, MessageBoxIcon.Error);
            SetEnabled(false);
        }
    }

    private void OnClosing(object? sender, FormClosingEventArgs args)
    {
        scheduler.Stop();
        logger.Info("Scheduler detenido. Cerrando DamaProductD V2.");
    }

    private async Task RunManualAsync()
    {
        if (config is null) return;
        string? selectedFile = null;
        if (config.Source.Type.Equals("excel", StringComparison.OrdinalIgnoreCase))
        {
            using var picker = new OpenFileDialog
            {
                Title = "Selecciona los productos para importar",
                Filter = "Archivos Excel (*.xlsx;*.xls)|*.xlsx;*.xls|Todos los archivos (*.*)|*.*",
                FileName = Path.GetFileName(config.Source.File)
            };
            if (File.Exists(config.Source.File)) picker.InitialDirectory = Path.GetDirectoryName(Path.GetFullPath(config.Source.File));
            if (picker.ShowDialog(this) != DialogResult.OK) return;
            selectedFile = picker.FileName;
        }
        await ExecuteAsync(selectedFile);
    }

    private async Task ExecuteAsync(string? selectedFile = null)
    {
        if (config is null || executing) return;
        executing = true;
        SetEnabled(false);
        try
        {
            ApplySessionCredentials();
            var runner = new ProductImportRunner(config, logger);
            await runner.RunAsync(selectedFile);
        }
        catch (Exception exception)
        {
            logger.Error("Falló el ciclo de importación", exception);
            MessageBox.Show(exception.Message, "Error de importación", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
        finally
        {
            executing = false;
            SetEnabled(true);
        }
    }

    private async Task TestApiAsync()
    {
        if (config is null) return;
        try
        {
            ApplySessionCredentials();
            using var api = new V2ApiClient(config.Api);
            await api.LoginAsync();
            logger.Info("Autenticación con API V2 exitosa.");
            MessageBox.Show("Conexión con API V2 exitosa.", "Conexión", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
        catch (Exception exception)
        {
            logger.Error("No se pudo autenticar con API V2", exception);
            MessageBox.Show(exception.Message, "Error de conexión", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private async Task TestSourceAsync()
    {
        if (config is null) return;
        try
        {
            var runner = new ProductImportRunner(config, logger);
            await runner.TestConnectionAsync();
            logger.Info("Prueba del origen completada.");
            MessageBox.Show("Prueba del origen completada.", "Conexión", MessageBoxButtons.OK, MessageBoxIcon.Information);
        }
        catch (Exception exception)
        {
            logger.Error("Falló la prueba del origen", exception);
            MessageBox.Show(exception.Message, "Error de origen", MessageBoxButtons.OK, MessageBoxIcon.Error);
        }
    }

    private async void OnSchedulerTick(object? sender, EventArgs args)
    {
        if (config is null || !config.Schedule.Enabled || executing) return;
        var now = DateTime.Now;
        if (lastScheduledRun.Date == now.Date || now.TimeOfDay < TimeSpan.Parse(config.Schedule.Time)) return;
        lastScheduledRun = now.Date;
        logger.Info("Hora programada alcanzada; iniciando ciclo automático.");
        await ExecuteAsync();
    }

    private void OnScheduleChanged(object? sender, EventArgs args)
    {
        if (loadingSchedule || config is null) return;
        try
        {
            config.SaveScheduleTime(scheduleInput.Value.TimeOfDay);
            logger.Info($"Horario diario actualizado: {config.Schedule.Time}.");
        }
        catch (Exception exception)
        {
            logger.Error("No se pudo guardar el horario", exception);
        }
    }

    private void ApplySessionCredentials()
    {
        if (config is null) return;
        if (!string.IsNullOrWhiteSpace(emailInput.Text)) config.Api.Email = emailInput.Text.Trim();
        if (!string.IsNullOrEmpty(passwordInput.Text)) config.Api.Password = passwordInput.Text;
    }

    private void SetEnabled(bool enabled)
    {
        runButton.Enabled = enabled;
        testApiButton.Enabled = enabled;
        testSourceButton.Enabled = enabled;
        scheduleInput.Enabled = enabled;
        emailInput.Enabled = enabled;
        passwordInput.Enabled = enabled;
        Cursor = enabled ? Cursors.Default : Cursors.WaitCursor;
    }

    private void AppendLog(string line)
    {
        if (IsDisposed) return;
        if (InvokeRequired)
        {
            BeginInvoke(() => AppendLog(line));
            return;
        }
        logOutput.AppendText(line + Environment.NewLine);
    }
}