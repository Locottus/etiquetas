using System.Data;
using Microsoft.Data.SqlClient;
using ClosedXML.Excel;

namespace DamaProductD.V2;

public sealed class ProductSource
{
    private readonly DaemonConfig config;
    private readonly DaemonLogger logger;

    public ProductSource(DaemonConfig config, DaemonLogger logger)
    {
        this.config = config;
        this.logger = logger;
    }

    // Shared by pre- and post-sync steps so a batch is confirmed only by the cycle that took it.
    public Guid RunId { get; } = Guid.NewGuid();

    public async Task<DataTable> ReadAsync(string? selectedExcelFile = null, CancellationToken cancellationToken = default)
    {
        if (config.Source.Type.Equals("excel", StringComparison.OrdinalIgnoreCase))
        {
            var file = selectedExcelFile ?? Path.GetFullPath(config.Source.File);
            logger.Info($"Leyendo archivo Excel: {file}");
            return await Task.Run(() => ReadWorkbook(file), cancellationToken);
        }

        var preSync = config.SqlQueries.Where(step => !step.RunAfterSync).ToList();
        if (preSync.Count == 0)
        {
            logger.Info($"Ejecutando consulta SQL en {config.Source.Server}:{config.Source.Port}/{config.Source.Database}.");
            return await ExecuteSelectAsync(config.Source.Query, config.Source.Database, config.Source.TimeoutSeconds, cancellationToken);
        }

        DataTable? lastSelect = null;
        foreach (var step in preSync)
        {
            try
            {
                if (step.Type.Equals("select", StringComparison.OrdinalIgnoreCase))
                {
                    lastSelect = await ExecuteSelectAsync(step.Query, EffectiveDatabase(step), step.TimeoutSeconds, cancellationToken);
                    logger.Info($"Consulta '{step.Name}' completada: {lastSelect.Rows.Count:N0} filas.");
                }
                else
                {
                    var affected = await ExecuteNonQueryAsync(step.Query, EffectiveDatabase(step), step.TimeoutSeconds, cancellationToken);
                    logger.Info($"Consulta previa '{step.Name}' completada{AffectedText(affected)}.");
                }
            }
            catch (Exception exception) when (step.ContinueOnError)
            {
                logger.Warning($"Consulta previa '{step.Name}' falló y se continuará: {exception.Message}");
            }
        }

        return lastSelect ?? throw new InvalidOperationException("Las consultas previas no devolvieron un SELECT.");
    }

    public async Task RunPostSyncAsync(CancellationToken cancellationToken = default)
    {
        foreach (var step in config.SqlQueries.Where(query => query.RunAfterSync))
        {
            try
            {
                var affected = await ExecuteNonQueryAsync(step.Query, EffectiveDatabase(step), step.TimeoutSeconds, cancellationToken);
                logger.Info($"Consulta post-sync '{step.Name}' completada{AffectedText(affected)}.");
            }
            catch (Exception exception) when (step.ContinueOnError)
            {
                logger.Warning($"Consulta post-sync '{step.Name}' falló y se continuará: {exception.Message}");
            }
        }
    }

    public async Task TestConnectionAsync(CancellationToken cancellationToken = default)
    {
        await using var connection = new SqlConnection(BuildConnectionString(config.Source.Database));
        await connection.OpenAsync(cancellationToken);
    }

    public static string Export(DataTable data, string directory)
    {
        Directory.CreateDirectory(directory);
        var filePath = Path.Combine(directory, $"resultado_query_{DateTime.Now:yyyyMMdd_HHmmss}.xlsx");
        using var workbook = new XLWorkbook();
        workbook.Worksheets.Add(data, "Resultados");
        workbook.SaveAs(filePath);
        return filePath;
    }

    private static DataTable ReadWorkbook(string filePath)
    {
        if (!File.Exists(filePath)) throw new FileNotFoundException("No se encontró el archivo Excel.", filePath);
        using var workbook = new XLWorkbook(filePath);
        var worksheet = workbook.Worksheets.FirstOrDefault() ?? throw new InvalidOperationException("El archivo Excel no contiene hojas.");
        var used = worksheet.RangeUsed() ?? throw new InvalidOperationException("El archivo Excel no contiene datos.");
        var rows = used.RowsUsed().ToList();
        var table = new DataTable();
        var headers = rows[0].Cells().Select(cell => cell.GetFormattedString().Trim()).ToArray();
        for (var index = 0; index < headers.Length; index++)
        {
            var name = string.IsNullOrWhiteSpace(headers[index]) ? $"Column{index + 1}" : headers[index];
            var uniqueName = name;
            var suffix = 1;
            while (table.Columns.Contains(uniqueName)) uniqueName = $"{name}_{suffix++}";
            table.Columns.Add(uniqueName, typeof(string));
        }

        foreach (var sourceRow in rows.Skip(1))
        {
            var row = table.NewRow();
            var hasValue = false;
            for (var index = 0; index < table.Columns.Count; index++)
            {
                var value = sourceRow.Cell(index + 1).GetFormattedString().Trim();
                if (value.Length > 0) hasValue = true;
                row[index] = value;
            }
            if (hasValue) table.Rows.Add(row);
        }
        return table;
    }

    private async Task<DataTable> ExecuteSelectAsync(string query, string database, int timeoutSeconds, CancellationToken cancellationToken)
    {
        await using var connection = new SqlConnection(BuildConnectionString(database));
        await connection.OpenAsync(cancellationToken);
        await using var command = CreateCommand(query, connection, timeoutSeconds);
        await using var reader = await command.ExecuteReaderAsync(cancellationToken);
        var table = new DataTable();
        table.Load(reader);
        return table;
    }

    private async Task<int> ExecuteNonQueryAsync(string query, string database, int timeoutSeconds, CancellationToken cancellationToken)
    {
        await using var connection = new SqlConnection(BuildConnectionString(database));
        await connection.OpenAsync(cancellationToken);
        await using var command = CreateCommand(query, connection, timeoutSeconds);
        return await command.ExecuteNonQueryAsync(cancellationToken);
    }

    private SqlCommand CreateCommand(string query, SqlConnection connection, int timeoutSeconds)
    {
        var command = new SqlCommand(query, connection) { CommandTimeout = timeoutSeconds };
        if (query.Contains("@RunId", StringComparison.OrdinalIgnoreCase))
        {
            command.Parameters.Add("@RunId", SqlDbType.UniqueIdentifier).Value = RunId;
        }
        return command;
    }

    private string EffectiveDatabase(SqlQueryStep step) => string.IsNullOrWhiteSpace(step.Database) ? config.Source.Database : step.Database;

    // Procedures with SET NOCOUNT ON report -1.
    private static string AffectedText(int affected) => affected < 0 ? string.Empty : $": {affected:N0} filas afectadas";

    private string BuildConnectionString(string database) => new SqlConnectionStringBuilder
    {
        DataSource = $"{config.Source.Server},{config.Source.Port}",
        InitialCatalog = database,
        UserID = config.Source.User,
        Password = config.Source.Password,
        Encrypt = config.Source.Encrypt ? SqlConnectionEncryptOption.Mandatory : SqlConnectionEncryptOption.Optional,
        TrustServerCertificate = config.Source.TrustServerCertificate,
        ConnectTimeout = 30
    }.ConnectionString;
}