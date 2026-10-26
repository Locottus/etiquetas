using System.Data;
using System.Globalization;
using System.Text;

namespace DamaProductD.V2;

public sealed class ProductMapper
{
    private static readonly Dictionary<string, string[]> DefaultMappings = new(StringComparer.OrdinalIgnoreCase)
    {
        ["Código Artículo"] = ["sku"],
        ["Product Code"] = ["sku"],
        ["Codigo SAP"] = ["sku"],
        ["Código SAP"] = ["sku"],
        ["Descripción"] = ["title"],
        ["Item Title"] = ["title"],
        ["Código de Barras"] = ["gtin"],
        ["BarCode"] = ["gtin"],
        ["Precio Unitario con Imp"] = ["price", "custFeature3"],
        ["Precio unidad"] = ["price", "custFeature3"],
        ["Promocion"] = ["promotionText"],
        ["Promotion Text"] = ["promotionText"],
        ["Attr Category"] = ["attrCategory"],
        ["Attr Name"] = ["attrName"],
        ["Precio Unitario x3 und"] = ["custFeature4"],
        ["Precio Unitario x6 und"] = ["custFeature5"],
        ["Total x3 und"] = ["custFeature6"],
        ["Total x6 und"] = ["custFeature7"]
    };

    private static readonly HashSet<string> TargetFields = new(
        new[] { "gtin", "sku", "title", "price", "originalPrice", "promotionText", "unitName", "attrCategory", "attrName" }
            .Concat(Enumerable.Range(1, 12).Select(index => $"custFeature{index}")),
        StringComparer.Ordinal);

    public ProductMappingResult Map(DataTable table, IReadOnlyDictionary<string, string[]>? mappings = null)
    {
        ArgumentNullException.ThrowIfNull(table);
        var sourceMap = new Dictionary<string, string[]>(StringComparer.Ordinal);
        foreach (var entry in mappings ?? DefaultMappings)
        {
            var targets = entry.Value.Where(TargetFields.Contains).ToArray();
            if (targets.Length > 0)
            {
                sourceMap[NormalizeHeader(entry.Key)] = targets;
            }
        }

        var rows = new List<Dictionary<string, object?>>();
        var skipped = 0;
        foreach (DataRow row in table.Rows)
        {
            var mapped = new Dictionary<string, object?>(StringComparer.Ordinal);
            foreach (DataColumn column in table.Columns)
            {
                if (!sourceMap.TryGetValue(NormalizeHeader(column.ColumnName), out var targets)) continue;
                var value = CleanValue(row[column]);
                foreach (var target in targets) mapped[target] = value;
            }

            if (string.IsNullOrWhiteSpace(ValueAsString(mapped, "sku")) && !string.IsNullOrWhiteSpace(ValueAsString(mapped, "gtin")))
            {
                mapped["sku"] = ValueAsString(mapped, "gtin");
            }
            if (string.IsNullOrWhiteSpace(ValueAsString(mapped, "gtin")) && !string.IsNullOrWhiteSpace(ValueAsString(mapped, "sku")))
            {
                mapped["gtin"] = ValueAsString(mapped, "sku");
            }

            if (string.IsNullOrWhiteSpace(ValueAsString(mapped, "sku")) && string.IsNullOrWhiteSpace(ValueAsString(mapped, "gtin")))
            {
                skipped++;
                continue;
            }
            rows.Add(mapped);
        }

        return new ProductMappingResult(table.Rows.Count, rows, skipped);
    }

    public static DataTable ToDataTable(IEnumerable<Dictionary<string, object?>> products)
    {
        var table = new DataTable("Products");
        table.Columns.Add("gtin", typeof(string));
        table.Columns.Add("sku", typeof(string));
        table.Columns.Add("title", typeof(string));
        table.Columns.Add("price", typeof(string));
        table.Columns.Add("originalPrice", typeof(string));
        table.Columns.Add("promotionText", typeof(string));
        table.Columns.Add("unitName", typeof(string));
        table.Columns.Add("attrCategory", typeof(string));
        table.Columns.Add("attrName", typeof(string));
        for (var index = 1; index <= 12; index++) table.Columns.Add($"custFeature{index}", typeof(string));

        foreach (var product in products)
        {
            var row = table.NewRow();
            foreach (DataColumn column in table.Columns)
            {
                if (product.TryGetValue(column.ColumnName, out var value) && value is not null)
                {
                    row[column.ColumnName] = Convert.ToString(value, CultureInfo.InvariantCulture) ?? string.Empty;
                }
            }
            table.Rows.Add(row);
        }
        return table;
    }

    public static string NormalizeHeader(string value)
    {
        var decomposed = value.Normalize(NormalizationForm.FormD);
        var builder = new StringBuilder(decomposed.Length);
        foreach (var character in decomposed)
        {
            if (CharUnicodeInfo.GetUnicodeCategory(character) == UnicodeCategory.NonSpacingMark) continue;
            if (char.IsAsciiLetterOrDigit(character)) builder.Append(char.ToLowerInvariant(character));
        }
        return builder.ToString();
    }

    private static object? CleanValue(object value)
    {
        if (value == DBNull.Value) return null;
        var text = Convert.ToString(value, CultureInfo.InvariantCulture)?.Trim();
        return string.IsNullOrEmpty(text) || string.Equals(text, "NULL", StringComparison.OrdinalIgnoreCase) ? null : text;
    }

    private static string? ValueAsString(IReadOnlyDictionary<string, object?> values, string key)
    {
        return values.TryGetValue(key, out var value) ? Convert.ToString(value, CultureInfo.InvariantCulture) : null;
    }
}

public sealed record ProductMappingResult(int TotalRows, IReadOnlyList<Dictionary<string, object?>> ValidRows, int SkippedRows);