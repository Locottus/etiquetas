using System;
using System.IO;
using System.Text;
using System.Windows.Forms;

namespace DamaProductD
{
    public enum LogLevel
    {
        Debug = 0,
        Info = 1,
        Warning = 2,
        Error = 3
    }

    public class Logger
    {
        private readonly string _logDirectory;
        private readonly string _logFilePath;
        private readonly TextBox _uiTextBox;
        private readonly LogLevel _minimumLevel;

        public Logger(TextBox uiTextBox, LogLevel minimumLevel = LogLevel.Info)
        {
            _uiTextBox = uiTextBox;
            _minimumLevel = minimumLevel;

            // Crear carpeta Logs en la carpeta de ejecución
            _logDirectory = Path.Combine(AppDomain.CurrentDomain.BaseDirectory, "Logs");
            if (!Directory.Exists(_logDirectory))
            {
                Directory.CreateDirectory(_logDirectory);
            }

            // Archivo de log diario: Logs/DamaProductD_2026-09-27.log
            string fileName = $"DamaProductD_{DateTime.Now:yyyy-MM-dd}.log";
            _logFilePath = Path.Combine(_logDirectory, fileName);
        }

        public void Log(string mensaje, LogLevel level = LogLevel.Info)
        {
            // Filtrar por nivel mínimo configurado
            if (level < _minimumLevel)
                return;

            string timestamp = DateTime.Now.ToString("yyyy-MM-dd HH:mm:ss.fff");
            string levelStr = level.ToString().ToUpper();
            string linea = $"[{timestamp}] [{levelStr}] {mensaje}";

            // Escribir en UI (TextBox)
            AppendToUI(linea);

            // Escribir en archivo
            AppendToFile(linea);
        }

        public void Debug(string mensaje)
        {
            Log(mensaje, LogLevel.Debug);
        }

        public void Info(string mensaje)
        {
            Log(mensaje, LogLevel.Info);
        }

        public void Warning(string mensaje)
        {
            Log(mensaje, LogLevel.Warning);
        }

        public void Error(string mensaje, Exception ex = null)
        {
            if (ex != null)
            {
                string detalleError = $"{mensaje}\n  Excepción: {ex.GetType().Name}\n  Mensaje: {ex.Message}\n  StackTrace: {ex.StackTrace}";
                Log(detalleError, LogLevel.Error);
            }
            else
            {
                Log(mensaje, LogLevel.Error);
            }
        }

        private void AppendToUI(string linea)
        {
            if (_uiTextBox == null)
                return;

            if (_uiTextBox.InvokeRequired)
            {
                _uiTextBox.Invoke(new Action<string>(AppendToUI), linea);
                return;
            }

            linea += Environment.NewLine;
            _uiTextBox.AppendText(linea);
            _uiTextBox.SelectionStart = _uiTextBox.TextLength;
            _uiTextBox.ScrollToCaret();
            Application.DoEvents();
        }

        private void AppendToFile(string linea)
        {
            try
            {
                // Usar encoding UTF-8 y append mode para no sobrescribir
                lock (this) // Sincronización para entornos multi-thread
                {
                    File.AppendAllText(_logFilePath, linea + Environment.NewLine, Encoding.UTF8);
                }
            }
            catch (Exception ex)
            {
                // Si falla escribir en archivo, al menos intentar mostrar en UI
                if (_uiTextBox != null && !_uiTextBox.IsDisposed)
                {
                    try
                    {
                        AppendToUI($"[ERROR] No se pudo escribir en log file: {ex.Message}");
                    }
                    catch { }
                }
            }
        }

        /// <summary>
        /// Retorna la ruta del archivo de log actual
        /// </summary>
        public string GetLogFilePath()
        {
            return _logFilePath;
        }

        /// <summary>
        /// Retorna la carpeta de logs
        /// </summary>
        public string GetLogDirectory()
        {
            return _logDirectory;
        }
    }
}
