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
            try
            {
                config = DatabaseConfig.LoadFromDefaultPath();

                TimeSpan horaConfigurada;
                if (!TimeSpan.TryParse(config.TimerExecutionTime, out horaConfigurada))
                {
                    horaConfigurada = TimeSpan.FromHours(2);
                }

                cargandoHora = true;
                dtpHoraEjecucion.Value = DateTime.Today.Add(horaConfigurada);
                cargandoHora = false;

                timer1.Start();
            }
            catch (Exception ex)
            {
                MessageBox.Show($"Error al cargar configuración de base de datos: {ex.Message}", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
        }


        private void ejecutaQuery()
        {
            try
            {
                if (config == null)
                {
                    config = DatabaseConfig.LoadFromDefaultPath();
                }

                var connectionString = $"Data Source={config.SqlServerUse},{config.SqlServerPort};Initial Catalog={config.SqlServerDatabase};User ID={config.SqlServerUser};Password={config.SqlServerPassword};Encrypt=False;TrustServerCertificate=True";
                sqlConn = new SqlServerConnection(connectionString);
                var query = CargarQueryDesdeArchivo(config.QueryFile);

                var data = sqlConn.SelectLibre(query);
                foreach (DataRow row in data.Rows)
                {
                    var values = row.ItemArray.Select(v => v == null || v == DBNull.Value ? "NULL" : v.ToString());
                    Debug.WriteLine(string.Join(" | ", values));
                }
            }
            catch (Exception ex)
            {
                MessageBox.Show($"Error al cargar configuración de base de datos: {ex.Message}", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }

        }

        private void Form1_FormClosing(object sender, FormClosingEventArgs e)
        {
            sqlConn = null;
        }

        private void timer1_Tick(object sender, EventArgs e)
        {

        }

        private void ejecucionManual_Click(object sender, EventArgs e)
        {
            ejecutaQuery();
        }

        private void dtpHoraEjecucion_ValueChanged(object sender, EventArgs e)
        {
            if (cargandoHora || config == null)
            {
                return;
            }

            var hora = dtpHoraEjecucion.Value.ToString("HH:mm");
            config.SaveTimerExecutionTime(hora);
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
    }
}
