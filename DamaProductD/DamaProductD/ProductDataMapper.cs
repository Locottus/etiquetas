using System;
using System.Collections.Generic;
using System.Data;

namespace DamaProductD
{
    public class ProductMappingResult
    {
        public List<Dictionary<string, object>> ValidRows { get; set; } = new List<Dictionary<string, object>>();
        public int TotalQueryRows { get; set; }
        public int MappedRows => ValidRows.Count;
        public int SkippedRows { get; set; }
        public List<string> DiscardedColumns { get; set; } = new List<string>();
        public List<string> MappedColumns { get; set; } = new List<string>();
    }

    public static class ProductDataMapper
    {
        public static ProductMappingResult MapDataTableToApiRows(DataTable dataTable, ProductMappingConfig config, Action<string> progressCallback = null)
        {
            if (config == null)
            {
                config = ProductMappingConfig.GetDefaultConfig();
            }

            var result = new ProductMappingResult
            {
                TotalQueryRows = dataTable != null ? dataTable.Rows.Count : 0
            };

            if (dataTable == null || dataTable.Rows.Count == 0)
            {
                return result;
            }

            var activeMappings = config.Mappings ?? new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);

            // Identificar columnas mapeadas y descartadas
            foreach (DataColumn column in dataTable.Columns)
            {
                if (activeMappings.ContainsKey(column.ColumnName))
                {
                    result.MappedColumns.Add(column.ColumnName);
                }
                else
                {
                    result.DiscardedColumns.Add(column.ColumnName);
                }
            }

            var processedCount = 0;
            var totalRows = dataTable.Rows.Count;

            foreach (DataRow row in dataTable.Rows)
            {
                processedCount++;
                var rowDict = new Dictionary<string, object>(StringComparer.OrdinalIgnoreCase);

                foreach (DataColumn column in dataTable.Columns)
                {
                    if (!activeMappings.ContainsKey(column.ColumnName))
                    {
                        // Descartar campos que no están en la parametrización
                        continue;
                    }

                    var rawValue = row[column];
                    var cleanedValue = CleanValue(rawValue);

                    var targetFields = activeMappings[column.ColumnName];
                    foreach (var targetField in targetFields)
                    {
                        if (!string.IsNullOrWhiteSpace(targetField))
                        {
                            rowDict[targetField] = cleanedValue;
                        }
                    }
                }

                // Validar que exista productCode con valor
                object productCodeObj;
                var hasProductCode = rowDict.TryGetValue("productCode", out productCodeObj) &&
                                     productCodeObj != null &&
                                     !string.IsNullOrWhiteSpace(productCodeObj.ToString());

                if (hasProductCode)
                {
                    var productCodeStr = productCodeObj.ToString().Trim();
                    rowDict["productCode"] = productCodeStr;

                    // Asegurar consistencia de campos idéntica al formulario frontend
                    if (!rowDict.ContainsKey("productSku") || rowDict["productSku"] == null || string.IsNullOrWhiteSpace(rowDict["productSku"].ToString()))
                    {
                        rowDict["productSku"] = productCodeStr;
                    }

                    if (!rowDict.ContainsKey("barCode") || rowDict["barCode"] == null || string.IsNullOrWhiteSpace(rowDict["barCode"].ToString()))
                    {
                        rowDict["barCode"] = rowDict["productSku"] ?? productCodeStr;
                    }

                    if (!rowDict.ContainsKey("attrCategory") || rowDict["attrCategory"] == null || string.IsNullOrWhiteSpace(rowDict["attrCategory"].ToString()))
                    {
                        rowDict["attrCategory"] = "default";
                    }

                    if (!rowDict.ContainsKey("attrName") || rowDict["attrName"] == null || string.IsNullOrWhiteSpace(rowDict["attrName"].ToString()))
                    {
                        rowDict["attrName"] = "default";
                    }

                    if (!rowDict.ContainsKey("promotionText") || rowDict["promotionText"] == null || string.IsNullOrWhiteSpace(rowDict["promotionText"].ToString()))
                    {
                        rowDict["promotionText"] = "Promocion";
                    }

                    if (!rowDict.ContainsKey("source"))
                    {
                        rowDict["source"] = "local";
                    }

                    if (!rowDict.ContainsKey("activo"))
                    {
                        rowDict["activo"] = true;
                    }

                    result.ValidRows.Add(rowDict);
                }
                else
                {
                    result.SkippedRows++;
                }

                if (processedCount % 5000 == 0 || processedCount == totalRows)
                {
                    progressCallback?.Invoke($"Mapeo de datos: {processedCount:N0} de {totalRows:N0} filas procesadas...");
                }
            }

            return result;
        }

        private static object CleanValue(object rawValue)
        {
            if (rawValue == null || rawValue == DBNull.Value)
            {
                return null;
            }

            var text = rawValue.ToString().Trim();
            if (string.Equals(text, "NULL", StringComparison.OrdinalIgnoreCase) || text.Length == 0)
            {
                return null;
            }

            return text;
        }
    }
}
