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
    private readonly NotifyIcon trayIcon = new();
    private readonly ContextMenuStrip trayMenu = new();
    private readonly ToolStripMenuItem trayRunItem = new("Ejecutar importación ahora");
    private readonly DaemonLogger logger;
    private readonly bool startMinimized;
    private DaemonConfig? config;
    private bool loadingSchedule;
    private bool executing;
    private bool exitRequested;
    private bool trayHintShown;
    private DateTime lastScheduledRun = DateTime.MinValue;

    private const int MaxLogCharacters = 400_000;

    public MainForm(DaemonLogger logger, bool startMinimized = false)
    {
        Text = "DamaProductD V2";
        MinimumSize = new Size(820, 560);
        Size = new Size(1040, 720);
        StartPosition = FormStartPosition.CenterScreen;
        Icon = LoadIcon(SystemInformation.IconSize);
        this.logger = logger;
        this.startMinimized = startMinimized;
        logger.LineWritten += AppendLog;
        BuildLayout();
        BuildTray();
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

    private void BuildTray()
    {
        var openItem = new ToolStripMenuItem("Abrir DamaProductD") { Font = new Font(trayMenu.Font, FontStyle.Bold) };
        openItem.Click += (_, _) => RestoreFromTray();
        trayRunItem.Click += async (_, _) => await RunManualAsync();
        var exitItem = new ToolStripMenuItem("Salir");
        exitItem.Click += (_, _) => ExitApplication();
        trayMenu.Items.AddRange([openItem, trayRunItem, new ToolStripSeparator(), exitItem]);

        trayIcon.Icon = LoadIcon(SystemInformation.SmallIconSize);
        trayIcon.Text = "DamaProductD V2";
        trayIcon.ContextMenuStrip = trayMenu;
        trayIcon.Visible = true;
        trayIcon.DoubleClick += (_, _) => RestoreFromTray();
    }

    private static Icon LoadIcon(Size size)
    {
        using var stream = typeof(MainForm).Assembly.GetManifestResourceStream("DamaProductD.V2.app.ico");
        return stream is null ? (Icon)SystemIcons.Application.Clone() : new Icon(stream, size);
    }

    protected override void SetVisibleCore(bool value)
    {
        // Starting with --minimized keeps the window hidden until the tray icon is used.
        if (startMinimized && !IsHandleCreated)
        {
            CreateHandle();
            OnLoad(this, EventArgs.Empty);
            value = false;
        }
        base.SetVisibleCore(value);
    }

    private void HideToTray()
    {
        Hide();
        ShowInTaskbar = false;
        if (trayHintShown) return;
        trayHintShown = true;
        trayIcon.ShowBalloonTip(4000, "DamaProductD V2 sigue activo",
            "La importación programada continúa en segundo plano. Usa el menú del icono para abrir o salir.", ToolTipIcon.Info);
    }

    private void RestoreFromTray()
    {
        ShowInTaskbar = true;
        Show();
        if (WindowState == FormWindowState.Minimized) WindowState = FormWindowState.Normal;
        Activate();
    }

    private void ExitApplication()
    {
        if (executing && MessageBox.Show(
                "Hay una importación en curso. Si sales ahora se interrumpirá y los cambios pendientes se reenviarán en el siguiente ciclo. ¿Salir de todos modos?",
                "Salir de DamaProductD V2", MessageBoxButtons.YesNo, MessageBoxIcon.Warning, MessageBoxDefaultButton.Button2) != DialogResult.Yes)
            return;
        exitRequested = true;
        Close();
    }

    private void Notify(string title, string message, ToolTipIcon icon)
    {
        if (Visible)
        {
            MessageBox.Show(this, message, title, MessageBoxButtons.OK, icon switch
            {
                ToolTipIcon.Error => MessageBoxIcon.Error,
                ToolTipIcon.Warning => MessageBoxIcon.Warning,
                _ => MessageBoxIcon.Information
            });
            return;
        }
        // Never block an unattended daemon with a modal dialog.
        trayIcon.ShowBalloonTip(8000, title, message.Length > 250 ? message[..250] + "…" : message, icon);
    }

    private void OnLoad(object? sender, EventArgs args)
    {
        if (config is not null) return;
        try
        {
            var configPath = Environment.GetEnvironmentVariable("DAMAPRODUCTD_CONFIG");
            config = DaemonConfig.Load(string.IsNullOrWhiteSpace(configPath) ? null : configPath);
            emailInput.Text = config.Api.Email;
            loadingSchedule = true;
            scheduleInput.Value = DateTime.Today.Add(TimeSpan.Parse(config.Schedule.Time));
            loadingSchedule = false;
            scheduler.Start();
            logger.Info($"DamaProductD V2 iniciado. Empresa={config.Target.CompanyId}, sucursal={config.Target.StoreId}.");
            logger.Info($"Log: {logger.FilePath}");
            ApplyRetention();
        }
        catch (Exception exception)
        {
            logger.Error("No se pudo cargar la configuración", exception);
            Notify("Configuración requerida", exception.Message, ToolTipIcon.Error);
            SetEnabled(false);
        }
    }

    private void ApplyRetention()
    {
        if (config is null || config.RetentionDays == 0) return;
        var exports = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(config.ConfigPath)!, config.ExportDirectory));
        var deletedLogs = DaemonLogger.DeleteOlderThan(logger.LogDirectory, "DamaProductD_*.log", config.RetentionDays);
        var deletedExports = DaemonLogger.DeleteOlderThan(exports, "resultado_query_*.xlsx", config.RetentionDays);
        if (deletedLogs + deletedExports > 0)
            logger.Info($"Retención {config.RetentionDays} días: {deletedLogs} logs y {deletedExports} respaldos eliminados.");
    }

    private void OnClosing(object? sender, FormClosingEventArgs args)
    {
        if (!exitRequested && args.CloseReason == CloseReason.UserClosing)
        {
            args.Cancel = true;
            HideToTray();
            return;
        }
        scheduler.Stop();
        trayIcon.Visible = false;
        logger.Info("Scheduler detenido. Cerrando DamaProductD V2.");
    }

    protected override void Dispose(bool disposing)
    {
        if (disposing)
        {
            trayIcon.Dispose();
            trayMenu.Dispose();
            scheduler.Dispose();
        }
        base.Dispose(disposing);
    }

    private async Task RunManualAsync()
    {
        if (config is null || executing) return;
        string? selectedFile = null;
        if (config.Source.Type.Equals("excel", StringComparison.OrdinalIgnoreCase))
        {
            if (!Visible) RestoreFromTray();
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
        trayIcon.Text = "DamaProductD V2 - importando…";
        try
        {
            ApplySessionCredentials();
            var runner = new ProductImportRunner(config, logger);
            var summary = await runner.RunAsync(selectedFile);
            if (!Visible && (summary.Errors > 0 || summary.ProviderFailures > 0))
                Notify("Importación con errores", $"Errores de filas: {summary.Errors}; fallos de proveedor: {summary.ProviderFailures}. Revisa el log.", ToolTipIcon.Warning);
        }
        catch (Exception exception)
        {
            logger.Error("Falló el ciclo de importación", exception);
            Notify("Error de importación", exception.Message, ToolTipIcon.Error);
        }
        finally
        {
            executing = false;
            SetEnabled(true);
            trayIcon.Text = "DamaProductD V2";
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
        trayRunItem.Enabled = enabled;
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
        if (logOutput.TextLength > MaxLogCharacters)
        {
            // Keeps the on-screen log bounded; the full history stays in the log file.
            logOutput.Text = logOutput.Text[^(MaxLogCharacters / 2)..];
        }
        logOutput.AppendText(line + Environment.NewLine);
    }
}