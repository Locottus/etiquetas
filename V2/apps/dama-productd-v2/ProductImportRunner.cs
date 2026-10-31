using System.Data;
using ClosedXML.Excel;

namespace DamaProductD.V2;

public sealed class ProductImportRunner
{
    private readonly DaemonConfig config;
    private readonly DaemonLogger logger;

    public ProductImportRunner(DaemonConfig config, DaemonLogger logger)
    {
        this.config = config;
        this.logger = logger;
    }

    public async Task<ImportSummary> RunAsync(string? selectedExcelFile = null, bool? commitOverride = null, CancellationToken cancellationToken = default)
    {
        var commit = commitOverride ?? config.Target.Commit;
        logger.Info($"Iniciando importación V2 en modo {(commit ? "commit" : "preview")}.");
        logger.Info($"Destino: companyId={config.Target.CompanyId}, storeId={config.Target.StoreId}.");

        var source = new ProductSource(config, logger);
        logger.Info($"Ciclo {source.RunId}.");
        var queryResult = await source.ReadAsync(selectedExcelFile, cancellationToken);
        var exportDirectory = Path.GetFullPath(Path.Combine(Path.GetDirectoryName(config.ConfigPath)!, config.ExportDirectory));
        var exportPath = ProductSource.Export(queryResult, exportDirectory);
        var mapped = new ProductMapper().Map(queryResult, config.Mappings);
        logger.Info($"Filas obtenidas: {mapped.TotalRows:N0}; preparadas: {mapped.ValidRows.Count:N0}; omitidas sin código: {mapped.SkippedRows:N0}.");
        logger.Info($"Respaldo de consulta exportado: {exportPath}");

        if (mapped.ValidRows.Count == 0)
        {
            logger.Info("No hay productos con código para importar.");
            if (commit && config.Source.Type.Equals("sqlserver", StringComparison.OrdinalIgnoreCase))
            {
                // Batches holding only deletions or rows without code must still be acknowledged.
                await source.RunPostSyncAsync(cancellationToken);
            }
            return new ImportSummary();
        }

        using var api = new V2ApiClient(config.Api);
        var token = await api.LoginAsync(cancellationToken);
        logger.Info("Autenticación V2 completada.");
        var summary = new ImportSummary();
        var batches = mapped.ValidRows.Chunk(config.Target.BatchSize).ToArray();
        for (var index = 0; index < batches.Length; index++)
        {
            var workbook = BuildWorkbook(batches[index]);
            var preview = await api.ImportProductsFileAsync(config.Target, workbook, token, commit: false, sync: false, cancellationToken);
            var result = commit
                ? await api.ImportProductsFileAsync(config.Target, workbook, token, commit: true, sync: config.Target.Sync, cancellationToken)
                : preview;
            summary = summary.Add(result);
            logger.Info($"Lote {index + 1}/{batches.Length}: válidos={result.Valid}, nuevos={result.Created}, actualizados={result.Updated}, sin cambios={result.Unchanged}, errores={result.Errors}, destinos en cola={result.Queued}, fallos proveedor={result.ProviderFailures}.");
        }

        var successful = summary.Errors == 0 && summary.ProviderFailures == 0 && config.Target.Sync && summary.Queued > 0;
        if (commit && successful && config.Source.Type.Equals("sqlserver", StringComparison.OrdinalIgnoreCase))
        {
            await source.RunPostSyncAsync(cancellationToken);
        }
        else if (commit && !successful)
        {
            logger.Warning("Se omitieron las consultas SQL post-sync porque la importación o publicación reportó errores.");
        }

        logger.Info($"Ciclo finalizado: válidos={summary.Valid}, errores={summary.Errors}, destinos en cola={summary.Queued}, fallos proveedor={summary.ProviderFailures}.");
        return summary;
    }

    public async Task TestConnectionAsync(CancellationToken cancellationToken = default)
    {
        if (config.Source.Type.Equals("excel", StringComparison.OrdinalIgnoreCase))
        {
            _ = await new ProductSource(config, logger).ReadAsync(cancellationToken: cancellationToken);
            return;
        }
        await new ProductSource(config, logger).TestConnectionAsync(cancellationToken);
    }

    private static byte[] BuildWorkbook(IReadOnlyList<Dictionary<string, object?>> products)
    {
        var data = ProductMapper.ToDataTable(products);
        using var workbook = new XLWorkbook();
        workbook.Worksheets.Add(data, "productos");
        using var stream = new MemoryStream();
        workbook.SaveAs(stream);
        return stream.ToArray();
    }
}