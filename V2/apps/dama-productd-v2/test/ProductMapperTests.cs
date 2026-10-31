using System.Data;
using System.Text.Json;
using DamaProductD.V2;
using Xunit;

namespace DamaProductD.V2.Tests;

public sealed class ProductMapperTests
{
    [Fact]
    public void MapsLegacySpanishHeadersToNeutralV2Fields()
    {
        var table = new DataTable();
        table.Columns.Add("Código Artículo");
        table.Columns.Add("Descripción");
        table.Columns.Add("Código de Barras");
        table.Columns.Add("Precio Unitario con Imp");
        table.Columns.Add("Precio Unitario x3 und");
        table.Rows.Add(" SKU-001 ", "Arroz", "7506306244184", "12,50", "11,00");

        var result = new ProductMapper().Map(table);
        var product = Assert.Single(result.ValidRows);

        Assert.Equal("SKU-001", product["sku"]);
        Assert.Equal("Arroz", product["title"]);
        Assert.Equal("7506306244184", product["gtin"]);
        Assert.Equal("12,50", product["price"]);
        Assert.Equal("12,50", product["custFeature3"]);
        Assert.Equal("11,00", product["custFeature4"]);
    }

    [Fact]
    public void NormalizesHeadersAndOnlyMapsAllowedV2Fields()
    {
        var table = new DataTable();
        table.Columns.Add("Precio con Impuesto");
        table.Columns.Add("Codigo SAP");
        table.Rows.Add("9.5", "SKU-2");
        var mappings = new Dictionary<string, string[]>(StringComparer.OrdinalIgnoreCase)
        {
            ["PRECIO CON IMPUESTO"] = ["price"],
            ["Código SAP"] = ["sku", "providerSecret"]
        };

        var product = Assert.Single(new ProductMapper().Map(table, mappings).ValidRows);

        Assert.Equal("9.5", product["price"]);
        Assert.Equal("SKU-2", product["sku"]);
        Assert.Equal("SKU-2", product["gtin"]);
        Assert.DoesNotContain("providerSecret", product.Keys);
    }

    [Fact]
    public void SkipsRowsWithoutEitherProductIdentifier()
    {
        var table = new DataTable();
        table.Columns.Add("Descripción");
        table.Rows.Add("Sin código");

        var result = new ProductMapper().Map(table);

        Assert.Empty(result.ValidRows);
        Assert.Equal(1, result.SkippedRows);
    }

    [Fact]
    public void ParsesProviderFailuresFromV2ImportResponse()
    {
        using var json = JsonDocument.Parse("""
        {"valid":5,"errors":1,"providerSync":{"published":4,"failed":1,"errorCodes":["PROVIDER_UNAVAILABLE"]}}
        """);

        var summary = ImportSummary.Parse(json.RootElement);

        Assert.Equal(5, summary.Valid);
        Assert.Equal(1, summary.Errors);
        Assert.Equal(4, summary.Published);
        Assert.Equal(1, summary.ProviderFailures);
        Assert.Equal("PROVIDER_UNAVAILABLE", Assert.Single(summary.ErrorCodes));
    }

    [Fact]
    public void CountsDurablyQueuedTargetsWithoutClaimingProviderCompletion()
    {
        using var json = JsonDocument.Parse("""
        {"valid":2,"errors":0,"providerSync":{"published":0,"queued":4,"failed":0,"errorCodes":[]}}
        """);
        var summary = ImportSummary.Parse(json.RootElement);
        Assert.Equal(0, summary.Published);
        Assert.Equal(4, summary.Queued);
        Assert.Equal(8, summary.Add(summary).Queued);
    }
}