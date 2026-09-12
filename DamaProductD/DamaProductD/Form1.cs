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
        private FastPriceLoginData sesionFastPrice;

        public FastPriceLoginData SesionFastPrice => sesionFastPrice;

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

                FAST_PRICE_USER.Text = config.FastPriceUser ?? string.Empty;
                FAST_PRICE_PASSWORD.Text = config.FastPricePassword ?? string.Empty;
                AgregarLog("Credenciales FAST_PRICE cargadas en formulario.");

                timer1.Start();
                AgregarLog("Timer iniciado correctamente.");
            }
            catch (Exception ex)
            {
                AgregarLog("Error al inicializar aplicación: " + ex.Message);
                MessageBox.Show($"Error al cargar configuración de base de datos: {ex.Message}", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        public FastPriceLoginData ConectarBackendFastPrice()
        {
            try
            {
                {
                    config = DatabaseConfig.LoadFromDefaultPath();
                }

                var user = !string.IsNullOrWhiteSpace(FAST_PRICE_USER.Text) ? FAST_PRICE_USER.Text.Trim() : config.FastPriceUser;
                var pass = !string.IsNullOrWhiteSpace(FAST_PRICE_PASSWORD.Text) ? FAST_PRICE_PASSWORD.Text : config.FastPricePassword;
                var apiUrl = !string.IsNullOrWhiteSpace(config.FastPriceApiUrl) ? config.FastPriceApiUrl : "https://api.fast-price.com/api/v1";

                if (string.IsNullOrWhiteSpace(user) || string.IsNullOrWhiteSpace(pass))
                {
                    throw new InvalidOperationException("Las credenciales FAST_PRICE_USER y FAST_PRICE_PASSWORD no están configuradas.");
                }

                AgregarLog($"Iniciando autenticación en backend Fast-Price ({apiUrl}) con usuario '{user}'...");
                var client = new FastPriceApiClient(apiUrl);
                var loginData = client.Login(user, pass);

                sesionFastPrice = loginData;
                AgregarLog($"Autenticación exitosa en Fast-Price. Token JWT obtenido (longitud: {loginData.Token.Length}).");
                if (loginData.User != null)
                {
                    AgregarLog($"Usuario autenticado: {loginData.User.Usuario} (ID: {loginData.User.Id}, Rol: {loginData.User.TipoUsuarioDescripcion}).");
                }
                if (loginData.Empresa != null)
                {
                    AgregarLog($"Empresa asociada: {loginData.Empresa.Nombre} (ID: {loginData.Empresa.Id}, MerchantId: {loginData.Empresa.MerchantId ?? "N/A"}, StoreId: {loginData.Empresa.ZkongStoreId ?? "N/A"}).");
                }

                return loginData;
            }
            catch (Exception ex)
            {
                AgregarLog("Error en autenticación con Fast-Price: " + ex.Message);
                throw;
            }
        }

        private void ejecutaQuery(string origen)
        {
            try
            {
                var fechaHoraEjecucion = DateTime.Now;

                if (errorTextBox != null)
                {
                    errorTextBox.Clear();
                }

                AgregarLog($"Iniciando ciclo de ejecución ({origen}).");
                if (config == null)
                {
                    config = DatabaseConfig.LoadFromDefaultPath();
                    AgregarLog("Configuración recargada para ejecutar query.");
                }

                // 1. Conexión y login en el backend Fast-Price con almacenamiento del objeto de credenciales
                ConectarBackendFastPrice();

                // 2. Conexión a SQL Server y ejecución del query configurado
                var connectionString = $"Data Source={config.SqlServerUse},{config.SqlServerPort};Initial Catalog={config.SqlServerDatabase};User ID={config.SqlServerUser};Password={config.SqlServerPassword};Encrypt=False;TrustServerCertificate=True";
                sqlConn = new SqlServerConnection(connectionString);
                AgregarLog("Conexión SQL inicializada.");
                var query = CargarQueryDesdeArchivo(config.QueryFile);
                AgregarLog("Query cargado desde archivo.");

                var data = sqlConn.SelectLibre(query);
                AgregarLog($"Query ejecutado correctamente. Filas obtenidas: {data.Rows.Count}.");

                var configDirectory = !string.IsNullOrWhiteSpace(config.ConfigFilePath)
                    ? Path.GetDirectoryName(config.ConfigFilePath)
                    : AppDomain.CurrentDomain.BaseDirectory;
                var exportDirectory = Path.Combine(configDirectory, "Exportaciones");
                var exporter = new QueryResultExcelExporter();
                var exportFile = exporter.Export(data, exportDirectory, fechaHoraEjecucion);
                AgregarLog("Resultado exportado a Excel: " + exportFile);

                foreach (DataRow row in data.Rows)
                {
                    var values = row.ItemArray.Select(v => v == null || v == DBNull.Value ? "NULL" : v.ToString());
                    Debug.WriteLine(string.Join(" | ", values));
                }
            }
            catch (Exception ex)
            {
                AgregarLog("Error en ejecución: " + ex.Message);
                MessageBox.Show($"Error durante la ejecución: {ex.Message}", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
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

        private void label2_Click(object sender, EventArgs e)
        {

        }

        private void probarConexion_Click(object sender, EventArgs e)
        {
            try
            {
                ConectarBackendFastPrice();
                MessageBox.Show("Login a Fast-Price exitoso.", "Conexión exitosa", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            catch (Exception ex)
            {
                MessageBox.Show("Error al hacer login en Fast-Price: " + ex.Message, "Error de conexión", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

        private void actualizarUsrPwd_Click(object sender, EventArgs e)
        {
            try
            {
                if (config == null)
                {
                    config = DatabaseConfig.LoadFromDefaultPath();
                }

                config.SaveFastPriceCredentials(FAST_PRICE_USER.Text, FAST_PRICE_PASSWORD.Text);
                AgregarLog("Credenciales FAST_PRICE actualizadas en dbsettings.json.");
                MessageBox.Show("Credenciales actualizadas correctamente.", "Información", MessageBoxButtons.OK, MessageBoxIcon.Information);
            }
            catch (Exception ex)
            {
                AgregarLog("Error actualizando credenciales FAST_PRICE: " + ex.Message);
                MessageBox.Show($"No se pudieron actualizar las credenciales: {ex.Message}", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }

    }
}
