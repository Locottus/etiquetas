using System;
using System.Collections.Generic;
using System.ComponentModel;
using System.Data;
using System.Diagnostics;
using System.Drawing;
using System.IO;
using System.Linq;
using System.Text;
using System.Threading.Tasks;
using System.Windows.Forms;

namespace DamaProductD
{
    public partial class Form1 : Form
    {
        private SqlServerConnection sqlConn;
        private DatabaseConfig config;
        private DateTime ultimaEjecucion = DateTime.MinValue;
        private bool cargandoHora;

        public Form1()
        {
            InitializeComponent();
        }

        private void Form1_Load(object sender, EventArgs e)
        {
            AgregarLog("Iniciando aplicación.");
            try
            {
                config = DatabaseConfig.LoadFromDefaultPath();
                AgregarLog("Configuración JSON cargada correctamente.");

                TimeSpan horaConfigurada;
                if (!TimeSpan.TryParse(config.TimerExecutionTime, out horaConfigurada))
                {
                    horaConfigurada = TimeSpan.FromHours(2);
                    AgregarLog("TIMER_EXECUTION_TIME inválido. Se usará 02:00 por defecto.");
                }

                cargandoHora = true;
                dtpHoraEjecucion.Value = DateTime.Today.Add(horaConfigurada);
                cargandoHora = false;
                AgregarLog($"Hora programada configurada: {dtpHoraEjecucion.Value:HH:mm}.");

                timer1.Start();
                AgregarLog("Timer iniciado correctamente.");
            }
            catch (Exception ex)
            {
                AgregarLog("Error al inicializar aplicación: " + ex.Message);
                MessageBox.Show($"Error al cargar configuración de base de datos: {ex.Message}", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }


        private void ejecutaQuery(string origen)
        {
            try
            {
                AgregarLog($"Iniciando ejecución de query ({origen}).");
                if (config == null)
                {
                    config = DatabaseConfig.LoadFromDefaultPath();
                    AgregarLog("Configuración recargada para ejecutar query.");
                }

                var connectionString = $"Data Source={config.SqlServerUse},{config.SqlServerPort};Initial Catalog={config.SqlServerDatabase};User ID={config.SqlServerUser};Password={config.SqlServerPassword};Encrypt=False;TrustServerCertificate=True";
                sqlConn = new SqlServerConnection(connectionString);
                AgregarLog("Conexión SQL inicializada.");
                var query = CargarQueryDesdeArchivo(config.QueryFile);
                AgregarLog("Query cargado desde archivo.");

                var data = sqlConn.SelectLibre(query);
                AgregarLog($"Query ejecutado correctamente. Filas obtenidas: {data.Rows.Count}.");
                foreach (DataRow row in data.Rows)
                {
                    var values = row.ItemArray.Select(v => v == null || v == DBNull.Value ? "NULL" : v.ToString());
                    Debug.WriteLine(string.Join(" | ", values));
                }
            }
            catch (Exception ex)
            {
                AgregarLog("Error en ejecución de query: " + ex.Message);
                MessageBox.Show($"Error al cargar configuración de base de datos: {ex.Message}", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }

        }

        private void Form1_FormClosing(object sender, FormClosingEventArgs e)
        {
            timer1.Stop();
            AgregarLog("Timer detenido. Cerrando aplicación.");
            sqlConn = null;
        }

        private void timer1_Tick(object sender, EventArgs e)
        {
            var ahora = DateTime.Now;
            var horaProgramada = dtpHoraEjecucion.Value.TimeOfDay;

            if (ultimaEjecucion.Date == ahora.Date)
            {
                return;
            }

            if (ahora.TimeOfDay >= horaProgramada)
            {
                AgregarLog("Hora programada alcanzada. Ejecutando query automático.");
                ejecutaQuery("timer");
                ultimaEjecucion = ahora.Date;
                AgregarLog("Ejecución automática completada para el día actual.");
            }
        }

        private void ejecucionManual_Click(object sender, EventArgs e)
        {
            AgregarLog("Se solicitó ejecución manual.");
            ejecutaQuery("manual");
        }

        private void dtpHoraEjecucion_ValueChanged(object sender, EventArgs e)
        {
            if (cargandoHora || config == null)
            {
                return;
            }

            var hora = dtpHoraEjecucion.Value.ToString("HH:mm");
            try
            {
                config.SaveTimerExecutionTime(hora);
                AgregarLog("Nueva hora guardada en JSON: " + hora);
            }
            catch (Exception ex)
            {
                AgregarLog("Error guardando hora en JSON: " + ex.Message);
                MessageBox.Show($"No se pudo guardar la hora en configuración: {ex.Message}", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private string CargarQueryDesdeArchivo(string queryFile)
        {
            var fileName = string.IsNullOrWhiteSpace(queryFile) ? "ejecutaQuery.sql" : queryFile;
            var basePath = AppDomain.CurrentDomain.BaseDirectory;
            var candidates = new[]
            {
                Path.Combine(basePath, fileName),
                Path.GetFullPath(Path.Combine(basePath, @"..\..\" + fileName)),
                Path.GetFullPath(Path.Combine(basePath, @"..\..\..\" + fileName))
            };

            foreach (var path in candidates)
            {
                if (File.Exists(path))
                {
                    return File.ReadAllText(path);
                }
            }

            throw new FileNotFoundException("No se encontró el archivo de query.", fileName);
        }

        private void AgregarLog(string mensaje)
        {
            if (errorTextBox == null)
            {
                return;
            }

            var linea = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] {mensaje}{Environment.NewLine}";
            errorTextBox.AppendText(linea);
        }
    }
}
