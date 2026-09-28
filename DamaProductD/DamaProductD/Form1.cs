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
        private Logger logger; // === NUEVO: Sistema de logging mejorado ===

        public FastPriceLoginData SesionFastPrice => sesionFastPrice;

        private bool procesoEnEjecucion;

        public Form1()
        {
            InitializeComponent();
        }

        private void Form1_Load(object sender, EventArgs e)
        {
            // === NUEVO: Inicializar logger ===
            logger = new Logger(errorTextBox, LogLevel.Debug); // Debug para máximo detalle
            logger.Info("========== INICIANDO APLICACIÓN ==========");
            logger.Debug($"Versión: {Application.ProductVersion}");
            logger.Debug($"Directorio: {AppDomain.CurrentDomain.BaseDirectory}");

            try
            {
                logger.Info("Cargando configuración de base de datos...");
                config = DatabaseConfig.LoadFromDefaultPath();
                logger.Info("✓ Configuración JSON cargada correctamente.");

                TimeSpan horaConfigurada;
                if (!TimeSpan.TryParse(config.TimerExecutionTime, out horaConfigurada))
                {
                    horaConfigurada = TimeSpan.FromHours(2);
                    logger.Warning("TIMER_EXECUTION_TIME inválido. Se usará 02:00 por defecto.");
                }

                cargandoHora = true;
                dtpHoraEjecucion.Value = DateTime.Today.Add(horaConfigurada);
                cargandoHora = false;
                logger.Info($"Hora programada configurada: {dtpHoraEjecucion.Value:HH:mm}");

                FAST_PRICE_USER.Text = config.FastPriceUser ?? string.Empty;
                FAST_PRICE_PASSWORD.Text = config.FastPricePassword ?? string.Empty;
                logger.Debug("Credenciales FAST_PRICE cargadas en formulario.");

                logger.Info("Iniciando timer...");
                timer1.Start();
                logger.Info("✓ Aplicación iniciada correctamente.");
                logger.Info($"Archivo de log: {logger.GetLogFilePath()}");
            }
            catch (Exception ex)
            {
                logger.Error("Error al inicializar aplicación", ex);
                MessageBox.Show($"Error al cargar configuración: {ex.Message}", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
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

        private async Task ejecutaQueryAsync(string origen)
        {
            if (procesoEnEjecucion)
            {
                logger?.Warning("Proceso de actualización ya está en ejecución. Operación rechazada.");
                AgregarLog("Ya existe un proceso de actualización en ejecución. Espere a que finalice.");
                return;
            }

            procesoEnEjecucion = true;
            HabilitarControlesUI(false);

            try
            {
                var fechaHoraEjecucion = DateTime.Now;

                if (errorTextBox != null)
                {
                    errorTextBox.Clear();
                }

                logger?.Info("=".PadRight(80, '='));
                logger?.Info($"INICIANDO CICLO DE EJECUCIÓN - Origen: {origen.ToUpper()} - {fechaHoraEjecucion:yyyy-MM-dd HH:mm:ss}");
                logger?.Info("=".PadRight(80, '='));

                if (config == null)
                {
                    logger?.Debug("Config nula, recargando desde arquivo...");
                    config = DatabaseConfig.LoadFromDefaultPath();
                    logger?.Info("✓ Configuración recargada.");
                }

                // 1. Conexión y login en el backend Fast-Price
                var user = !string.IsNullOrWhiteSpace(FAST_PRICE_USER.Text) ? FAST_PRICE_USER.Text.Trim() : config.FastPriceUser;
                var pass = !string.IsNullOrWhiteSpace(FAST_PRICE_PASSWORD.Text) ? FAST_PRICE_PASSWORD.Text : config.FastPricePassword;
                var apiUrl = !string.IsNullOrWhiteSpace(config.FastPriceApiUrl) ? config.FastPriceApiUrl : "https://api.fast-price.com/api/v1";

                if (string.IsNullOrWhiteSpace(user) || string.IsNullOrWhiteSpace(pass))
                {
                    throw new InvalidOperationException("Las credenciales FAST_PRICE_USER y FAST_PRICE_PASSWORD no están configuradas.");
                }

                logger?.Info($"[PASO 1/5] Autenticación Fast-Price - URL: {apiUrl}, Usuario: {user}");
                var apiClient = new FastPriceApiClient(apiUrl);
                var loginData = await apiClient.LoginAsync(user, pass).ConfigureAwait(true);
                sesionFastPrice = loginData;

                logger?.Info($"✓ Autenticación exitosa en Fast-Price. Token JWT obtenido (longitud: {loginData.Token.Length})");
                if (loginData.User != null)
                {
                    logger?.Debug($"  Usuario: {loginData.User.Usuario} (ID: {loginData.User.Id}, Rol: {loginData.User.TipoUsuarioDescripcion})");
                }
                if (loginData.Empresa != null)
                {
                    logger?.Debug($"  Empresa: {loginData.Empresa.Nombre} (ID: {loginData.Empresa.Id}, MerchantId: {loginData.Empresa.MerchantId ?? "N/A"}, ZKongStoreId: {loginData.Empresa.ZkongStoreId ?? "N/A"})");
                }

                var empresaId = loginData.Empresa?.Id ?? loginData.User?.EmpresaId;
                if (string.IsNullOrWhiteSpace(empresaId))
                {
                    throw new InvalidOperationException("La cuenta autenticada no tiene un ID de empresa asignado en Fast-Price.");
                }

                var mappingFileName = !string.IsNullOrWhiteSpace(config.MappingFile) ? config.MappingFile : "productMapping.json";
                logger?.Info($"[PASO 2/5] Cargando archivo de mapeo: {mappingFileName}");
                var mappingConfig = ProductMappingConfig.LoadFromDefaultPath(mappingFileName);
                logger?.Info($"✓ Parametrización cargada - Endpoint: {mappingConfig.ApiEndpoint}, Lote: {mappingConfig.BatchSize}, ZKong: {mappingConfig.SyncToZkong}");
                if (mappingConfig.SqlQueries.Count > 0)
                {
                    logger?.Debug($"  Detectadas {mappingConfig.SqlQueries.Count} consulta(s) SQL configuradas");
                }

                // 2. Obtener datos (desde SQL Server o desde archivo Excel de prueba)
                string excelPathSeleccionado = null;
                if (config.UseExcelSourceFile && origen == "manual")
                {
                    using (var ofd = new OpenFileDialog())
                    {
                        ofd.Title = "Seleccione el archivo Excel con los artículos a importar";
                        ofd.Filter = "Archivos Excel (*.xlsx)|*.xlsx|Todos los archivos (*.*)|*.*";
                        ofd.FilterIndex = 1;
                        ofd.RestoreDirectory = true;

                        try
                        {
                            var defaultPath = ResolverRutaArchivo(config.ExcelSourceFile, "itemsDAMAS.xlsx");
                            if (File.Exists(defaultPath))
                            {
                                ofd.InitialDirectory = Path.GetDirectoryName(defaultPath);
                                ofd.FileName = Path.GetFileName(defaultPath);
                            }
                        }
                        catch
                        {
                            // Si no se encuentra la ruta predeterminada, abre en el directorio actual
                        }

                        if (ofd.ShowDialog(this) != DialogResult.OK)
                        {
                            AgregarLog("[MODO PRUEBA EXCEL] Operación cancelada por el usuario (no se seleccionó archivo).");
                            return;
                        }

                        excelPathSeleccionado = ofd.FileName;
                    }
                }

                DataTable data = await Task.Run(() =>
                {
                    if (config.UseExcelSourceFile)
                    {
                        var excelPath = excelPathSeleccionado ?? ResolverRutaArchivo(config.ExcelSourceFile, "itemsDAMAS.xlsx");
                        AgregarLog($"[MODO PRUEBA EXCEL ACTIVO] Leyendo dataset desde: '{excelPath}'...");
                        var dt = ExcelFileReader.ReadXlsxToDataTable(excelPath, msg => AgregarLog(msg));
                        AgregarLog($"[MODO PRUEBA EXCEL ACTIVO] Filas cargadas correctamente: {dt.Rows.Count:N0}. Columnas: {dt.Columns.Count}.");
                        return dt;
                    }
                    else
                    {
                        var host = config.SqlServerUse;
                        var port = config.SqlServerPort;
                        var db = config.SqlServerDatabase;
                        var usr = config.SqlServerUser;

                        sqlConn = CrearConexionSql(
                            host,
                            port,
                            db,
                            usr,
                            config.SqlServerPassword,
                            "SQL global (dbsettings.json)");

                        var preSyncQueries = mappingConfig.SqlQueries.Where(q => !q.RunAfterSync).ToList();
                        if (preSyncQueries.Count == 0)
                        {
                            AgregarLog($"Conectando a SQL Server [{host}:{port}], Base de Datos: '{db}', Usuario: '{usr}'...");
                            try
                            {
                                sqlConn.TestConnection();
                                AgregarLog("Conexión con SQL Server establecida exitosamente.");
                            }
                            catch (Exception exConn)
                            {
                                AgregarLog($"[ERROR SQL CONNECTION] No se pudo conectar a SQL Server en '{host}:{port}'.");
                                AgregarLog($"[ERROR SQL DETAILS] {exConn.Message}");
                                throw;
                            }
                        }
                        else
                        {
                            AgregarLog("Modo sqlQueries activo: cada query puede usar su propia conexión SQL. Se usarán valores globales como fallback.");
                        }

                        try
                        {
                            var dt = EjecutarConsultasObtencionDatos(mappingConfig, db);
                            AgregarLog($"Consultas SQL de obtención de datos ejecutadas correctamente. Filas obtenidas: {dt.Rows.Count:N0}.");
                            return dt;
                        }
                        catch (Exception exQueryExec)
                        {
                            AgregarLog($"[ERROR SQL EXECUTION] Error al ejecutar consultas SQL en base de datos '{db}':");
                            AgregarLog($"[ERROR SQL DETAILS] {exQueryExec.Message}");
                            throw;
                        }
                    }
                }).ConfigureAwait(true);

                // 3. Exportación a Excel (respaldo)
                var configDirectory = !string.IsNullOrWhiteSpace(config.ConfigFilePath)
                    ? Path.GetDirectoryName(config.ConfigFilePath)
                    : AppDomain.CurrentDomain.BaseDirectory;
                var exportDirectory = Path.Combine(configDirectory, "Exportaciones");

                await Task.Run(() =>
                {
                    var exporter = new QueryResultExcelExporter();
                    var exportFile = exporter.Export(data, exportDirectory, fechaHoraEjecucion);
                    AgregarLog("Respaldo exportado a Excel: " + exportFile);
                }).ConfigureAwait(true);

                // 4. Mapear datos devueltos por el query a estructura JSON requerida por el API
                AgregarLog("Mapeando columnas del dataset a campos de la API de Fast-Price...");
                var mappingResult = await Task.Run(() =>
                    ProductDataMapper.MapDataTableToApiRows(data, mappingConfig, msg => AgregarLog(msg))
                ).ConfigureAwait(true);

                // Asignar Store ID de la empresa a las filas si no viene explícito
                var empresaStoreId = loginData.Empresa?.ZkongStoreId;
                if (!string.IsNullOrWhiteSpace(empresaStoreId))
                {
                    foreach (var rowDict in mappingResult.ValidRows)
                    {
                        if (!rowDict.ContainsKey("zkongStoreId") || rowDict["zkongStoreId"] == null || string.IsNullOrWhiteSpace(rowDict["zkongStoreId"].ToString()))
                        {
                            rowDict["zkongStoreId"] = empresaStoreId.Trim();
                        }
                    }
                }

                AgregarLog($"Columnas mapeadas activas: [{string.Join(", ", mappingResult.MappedColumns)}].");
                if (mappingResult.DiscardedColumns.Count > 0)
                {
                    AgregarLog($"Columnas descartadas (no incluidas en mapeo): [{string.Join(", ", mappingResult.DiscardedColumns)}].");
                }
                AgregarLog($"Filas preparadas para envío: {mappingResult.MappedRows:N0} (Omitidas sin productCode: {mappingResult.SkippedRows:N0}).");

                if (mappingResult.MappedRows == 0)
                {
                    AgregarLog("No hay artículos con código válido para enviar al backend.");
                    return;
                }

                // 5. Envío de artículos en lotes al API Backend con autenticación Bearer
                var batchSummary = await apiClient.ImportArticlesInBatchesAsync(
                    empresaId,
                    mappingResult.ValidRows,
                    mappingConfig.BatchSize,
                    mappingConfig.SyncToZkong,
                    loginData.Token,
                    mensaje => AgregarLog(mensaje),
                    mappingConfig.ApiEndpoint
                ).ConfigureAwait(true);

                if (mappingConfig.SqlQueries.Count > 0)
                {
                    var postSyncQueries = mappingConfig.SqlQueries.Where(q => q.RunAfterSync).ToList();
                    logger?.Info($"[PASO 5/5] Post-Sincronización - Detectadas {postSyncQueries.Count} consulta(s) post-envío");

                    if (postSyncQueries.Count > 0)
                    {
                        logger?.Debug($"  Detalles de post-sync queries:");
                        foreach (var pq in postSyncQueries)
                        {
                            logger?.Debug($"    - {pq.DisplayName}: runAfterSync={pq.RunAfterSync}, DB={pq.SqlServerDatabase ?? "default"}");
                        }

                        if (batchSummary.Failed > 0 || batchSummary.TieneErrores)
                        {
                            logger?.Warning($"Se omitieron las consultas SQL post-envío porque hubo errores en el proceso de importación (Fallidos: {batchSummary.Failed}, TieneErrores: {batchSummary.TieneErrores})");
                        }
                        else if (sqlConn == null)
                        {
                            logger?.Warning("Se omitieron las consultas SQL post-envío porque no hay conexión SQL activa (modo Excel).");
                        }
                        else
                        {
                            logger?.Info("Iniciando ejecución de consultas SQL post-envío...");
                            EjecutarConsultasSecuenciales(postSyncQueries, config.SqlServerDatabase, "post-envío");
                            logger?.Info("✓ Consultas SQL post-envío completadas");
                        }
                    }
                }

                // 6. Resumen de ejecución
                AgregarLog("================ RESUMEN DE ACTUALIZACIÓN ================");
                AgregarLog($"Total registros enviados: {batchSummary.TotalRows:N0} en {batchSummary.TotalBatches} lote(s).");
                AgregarLog($"Procesados: {batchSummary.Processed:N0} | Guardados localmente: {batchSummary.Imported:N0} | Sincronizados ZKong: {batchSummary.Synced:N0} | Fallidos: {batchSummary.Failed:N0} | Omitidos: {batchSummary.Skipped:N0}.");
                if (batchSummary.TieneErrores)
                {
                    AgregarLog($"AVISO: Se registraron inconsistencias o errores en {batchSummary.BatchErrors.Count} lote(s).");
                }
                else
                {
                    AgregarLog("Ciclo de actualización completado exitosamente con Fast-Price.");
                }
                AgregarLog("==========================================================");
            }
            catch (Exception ex)
            {
                AgregarLog("Error en ejecución: " + ex.Message);
                MessageBox.Show($"Error durante la ejecución: {ex.Message}", "Error", MessageBoxButtons.OK, MessageBoxIcon.Error);
            }
            finally
            {
                procesoEnEjecucion = false;
                HabilitarControlesUI(true);
            }
        }

        private void HabilitarControlesUI(bool habilitar)
        {
            if (InvokeRequired)
            {
                Invoke(new Action<bool>(HabilitarControlesUI), habilitar);
                return;
            }

            ejecucionManual.Enabled = habilitar;
            probarConexion.Enabled = habilitar;
            actualizarUsrPwd.Enabled = habilitar;
            dtpHoraEjecucion.Enabled = habilitar;
            FAST_PRICE_USER.Enabled = habilitar;
            FAST_PRICE_PASSWORD.Enabled = habilitar;

            Cursor = habilitar ? Cursors.Default : Cursors.WaitCursor;
        }

        private void Form1_FormClosing(object sender, FormClosingEventArgs e)
        {
            timer1.Stop();
            AgregarLog("Timer detenido. Cerrando aplicación.");
            sqlConn = null;
        }

        private async void timer1_Tick(object sender, EventArgs e)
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
                await ejecutaQueryAsync("timer");
                ultimaEjecucion = ahora.Date;
                AgregarLog("Ejecución automática completada para el día actual.");
            }
        }

        private async void ejecucionManual_Click(object sender, EventArgs e)
        {
            AgregarLog("Se solicitó ejecución manual.");
            await ejecutaQueryAsync("manual");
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
            return File.ReadAllText(ResolverRutaArchivo(fileName, "ejecutaQuery.sql"));
        }

        private string ResolverRutaArchivo(string fileName, string defaultName)
        {
            var target = string.IsNullOrWhiteSpace(fileName) ? defaultName : fileName;
            if (File.Exists(target))
            {
                return Path.GetFullPath(target);
            }

            var basePath = AppDomain.CurrentDomain.BaseDirectory;
            var candidates = new[]
            {
                Path.Combine(basePath, target),
                Path.GetFullPath(Path.Combine(basePath, @"..\..\" + target)),
                Path.GetFullPath(Path.Combine(basePath, @"..\..\..\" + target)),
                Path.GetFullPath(Path.Combine(basePath, @"..\..\..\fastprice\" + target)),
                Path.GetFullPath(Path.Combine(basePath, @"..\..\fastprice\" + target)),
                Path.GetFullPath(Path.Combine(basePath, @"fastprice\" + target))
            };

            foreach (var path in candidates)
            {
                if (File.Exists(path))
                {
                    return path;
                }
            }

            throw new FileNotFoundException($"No se encontró el archivo '{target}'.", target);
        }

        private DataTable EjecutarConsultasObtencionDatos(ProductMappingConfig mappingConfig, string databaseName)
        {
            if (mappingConfig != null && mappingConfig.SqlQueries != null && mappingConfig.SqlQueries.Count > 0)
            {
                var preSyncQueries = mappingConfig.SqlQueries.Where(q => !q.RunAfterSync).ToList();
                if (preSyncQueries.Count > 0)
                {
                    var data = EjecutarConsultasSecuenciales(preSyncQueries, databaseName, "obtención de datos");
                    if (data == null)
                    {
                        throw new InvalidOperationException("Las consultas SQL de obtención no devolvieron un SELECT con datos.");
                    }

                    return data;
                }
            }

            var query = CargarQueryDesdeArchivo(config.QueryFile);
            AgregarLog($"Query cargado desde archivo '{config.QueryFile}'. Ejecutando consulta SQL...");
            return sqlConn.SelectLibre(query, timeoutSeconds: 300);
        }

        private DataTable EjecutarConsultasSecuenciales(IEnumerable<ProductMappingConfig.SqlQueryStepConfig> queries, string databaseName, string etapa)
        {
            if (queries == null)
            {
                logger?.Debug($"EjecutarConsultasSecuenciales: queries nulo para etapa '{etapa}'");
                return null;
            }

            DataTable lastSelect = null;
            var queryList = queries.ToList();
            logger?.Info($"Iniciando {queryList.Count} consulta(s) de {etapa}...");

            for (var i = 0; i < queryList.Count; i++)
            {
                var step = queryList[i];
                if (step == null)
                {
                    logger?.Warning($"Paso #{i + 1} de {etapa} es nulo, se salta.");
                    continue;
                }

                var label = $"{etapa} #{i + 1} ({step.DisplayName})";
                string stepDatabase = databaseName;
                string stepServer = config.SqlServerUse + ":" + config.SqlServerPort;

                try
                {
                    logger?.Debug($"[{label}] Resolviendo conexión SQL...");
                    var stepConn = ResolverConexionSqlParaStep(step, out stepServer, out stepDatabase);
                    var sql = ResolverContenidoSql(step);

                    logger?.Debug($"[{label}] Servidor: {stepServer}, BD: {stepDatabase}, Timeout: {step.TimeoutSeconds}s");
                    logger?.Debug($"[{label}] SQL Length: {sql.Length} caracteres");

                    if (step.IsSelect)
                    {
                        logger?.Info($"[{label}] Ejecutando SELECT en [{stepServer}] base '{stepDatabase}'...");
                        lastSelect = stepConn.SelectLibre(sql, step.TimeoutSeconds);
                        logger?.Info($"✓ [{label}] SELECT completado. Filas retornadas: {lastSelect.Rows.Count:N0}, Columnas: {lastSelect.Columns.Count}");
                    }
                    else
                    {
                        logger?.Info($"[{label}] Ejecutando {step.Type.ToUpper()} en [{stepServer}] base '{stepDatabase}'...");
                        var affected = stepConn.ExecuteNonQuery(sql, step.TimeoutSeconds);
                        logger?.Info($"✓ [{label}] {step.Type.ToUpper()} completado. Filas afectadas: {affected:N0}");
                    }
                }
                catch (Exception ex)
                {
                    logger?.Error($"[{label}] Falló en [{stepServer}] base '{stepDatabase}'", ex);
                    if (!step.ContinueOnError)
                    {
                        logger?.Warning($"[{label}] ContinueOnError=false, propagando excepción...");
                        throw;
                    }
                    else
                    {
                        logger?.Warning($"[{label}] ContinueOnError=true, continuando con siguientes pasos...");
                    }
                }
            }

            logger?.Info($"Completadas {queryList.Count} consulta(s) de {etapa}.");
            return lastSelect;
        }

        private string ResolverContenidoSql(ProductMappingConfig.SqlQueryStepConfig step)
        {
            if (!string.IsNullOrWhiteSpace(step.Query))
            {
                return step.Query;
            }

            if (!string.IsNullOrWhiteSpace(step.QueryFile))
            {
                return File.ReadAllText(ResolverRutaArchivo(step.QueryFile, step.QueryFile));
            }

            throw new InvalidOperationException($"La consulta '{step.DisplayName}' no define 'query' ni 'queryFile'.");
        }

        private SqlServerConnection ResolverConexionSqlParaStep(ProductMappingConfig.SqlQueryStepConfig step, out string serverLabel, out string databaseName)
        {
            var host = !string.IsNullOrWhiteSpace(step?.SqlServerUse) ? step.SqlServerUse : config.SqlServerUse;
            var port = step != null && step.SqlServerPort.HasValue && step.SqlServerPort.Value > 0 ? step.SqlServerPort.Value : config.SqlServerPort;
            var user = !string.IsNullOrWhiteSpace(step?.SqlServerUser) ? step.SqlServerUser : config.SqlServerUser;
            var password = !string.IsNullOrWhiteSpace(step?.SqlServerPassword) ? step.SqlServerPassword : config.SqlServerPassword;
            var database = !string.IsNullOrWhiteSpace(step?.SqlServerDatabase) ? step.SqlServerDatabase : config.SqlServerDatabase;

            serverLabel = (host ?? "N/A") + ":" + port;
            databaseName = string.IsNullOrWhiteSpace(database) ? "N/A" : database;

            return CrearConexionSql(host, port, database, user, password, step?.DisplayName ?? "sqlQueries");
        }

        private SqlServerConnection CrearConexionSql(string host, int port, string database, string user, string password, string context)
        {
            if (string.IsNullOrWhiteSpace(host))
            {
                throw new InvalidOperationException($"No se definió SQLSERVER_USE para '{context}'.");
            }

            if (port <= 0)
            {
                throw new InvalidOperationException($"No se definió SQLSERVER_PORT válido para '{context}'.");
            }

            if (string.IsNullOrWhiteSpace(database))
            {
                throw new InvalidOperationException($"No se definió SQLSERVER_DATABASE para '{context}'.");
            }

            if (string.IsNullOrWhiteSpace(user))
            {
                throw new InvalidOperationException($"No se definió SQLSERVER_USER para '{context}'.");
            }

            if (string.IsNullOrWhiteSpace(password))
            {
                throw new InvalidOperationException($"No se definió SQLSERVER_PASSWORD para '{context}'.");
            }

            var connectionString = $"Data Source={host},{port};Initial Catalog={database};User ID={user};Password={password};Encrypt=False;TrustServerCertificate=True;Connect Timeout=30";
            return new SqlServerConnection(connectionString);
        }

        private void AgregarLog(string mensaje)
        {
            // Mantener compatibilidad: usar logger si existe, sino fallback a UI directo
            if (logger != null)
            {
                logger.Info(mensaje);
            }
            else if (errorTextBox != null)
            {
                var linea = $"[{DateTime.Now:yyyy-MM-dd HH:mm:ss}] {mensaje}{Environment.NewLine}";
                errorTextBox.AppendText(linea);
                errorTextBox.SelectionStart = errorTextBox.TextLength;
                errorTextBox.ScrollToCaret();
                Application.DoEvents();
            }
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
