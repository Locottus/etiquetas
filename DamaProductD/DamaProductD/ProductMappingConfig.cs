using System;
using System.Collections.Generic;
using System.IO;
using System.Web.Script.Serialization;

namespace DamaProductD
{
    public class ProductMappingConfig
    {
        public class SqlQueryStepConfig
        {
            public string Name { get; set; }
            public string Type { get; set; } = "select";
            public string Query { get; set; }
            public string QueryFile { get; set; }
            public string MssqlSaPassword { get; set; }
            public string SqlServerUse { get; set; }
            public string SqlServerUser { get; set; }
            public string SqlServerPassword { get; set; }
            public string SqlServerDatabase { get; set; }
            public int? SqlServerPort { get; set; }
            public bool RunAfterSync { get; set; }
            public bool ContinueOnError { get; set; }
            public int TimeoutSeconds { get; set; } = 300;

            public bool IsSelect
            {
                get
                {
                    return string.Equals(Type, "select", StringComparison.OrdinalIgnoreCase);
                }
            }

            public string DisplayName
            {
                get
                {
                    return string.IsNullOrWhiteSpace(Name) ? "query" : Name.Trim();
                }
            }
        }

        public string ConfigFilePath { get; set; }
        public string ApiEndpoint { get; set; } = "/articles/import";
        public int BatchSize { get; set; } = 25;
        public bool SyncToZkong { get; set; } = true;
        public Dictionary<string, List<string>> Mappings { get; set; } = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase);
        public List<SqlQueryStepConfig> SqlQueries { get; set; } = new List<SqlQueryStepConfig>();

        public static ProductMappingConfig GetDefaultConfig()
        {
            var config = new ProductMappingConfig
            {
                ApiEndpoint = "/articles",
                BatchSize = 25,
                SyncToZkong = true,
                Mappings = new Dictionary<string, List<string>>(StringComparer.OrdinalIgnoreCase)
                {
                    { "Código Artículo", new List<string> { "productCode", "productSku" } },
                    { "Product Code", new List<string> { "productCode" } },
                    { "Codigo SAP", new List<string> { "productSku" } },
                    { "Código SAP", new List<string> { "productSku" } },
                    { "Descripción", new List<string> { "itemTitle" } },
                    { "Item Title", new List<string> { "itemTitle" } },
                    { "Código de Barras", new List<string> { "barCode" } },
                    { "BarCode", new List<string> { "barCode" } },
                    { "Etiqueta", new List<string> { "priceTagBarCode" } },
                    { "PriceTag BarCode", new List<string> { "priceTagBarCode" } },
                    { "Promocion", new List<string> { "promotionText" } },
                    { "Precio Unitario con Imp", new List<string> { "custFeature3" } },
                    { "Precio unidad", new List<string> { "custFeature3" } },
                    { "Precio Unitario x3 und", new List<string> { "custFeature4" } },
                    { "Precio 3 unidades", new List<string> { "custFeature4" } },
                    { "Total x3 und", new List<string> { "custFeature6" } },
                    { "Precio Unitario x6 und", new List<string> { "custFeature5" } },
                    { "Precio 6 unidades", new List<string> { "custFeature5" } },
                    { "Total x6 und", new List<string> { "custFeature7" } }
                }
            };

            return config;
        }

        public static ProductMappingConfig LoadFromFile(string filePath)
        {
            if (!File.Exists(filePath))
            {
                throw new FileNotFoundException("No se encontró el archivo de mapeo de productos.", filePath);
            }

            var json = File.ReadAllText(filePath);
            var serializer = new JavaScriptSerializer();
            var raw = serializer.Deserialize<Dictionary<string, object>>(json);

            var config = new ProductMappingConfig
            {
                ConfigFilePath = filePath
            };

            if (raw != null)
            {
                if (raw.ContainsKey("apiEndpoint") && raw["apiEndpoint"] != null)
                {
                    config.ApiEndpoint = raw["apiEndpoint"].ToString();
                }

                if (raw.ContainsKey("batchSize") && raw["batchSize"] != null)
                {
                    int batch;
                    if (int.TryParse(raw["batchSize"].ToString(), out batch) && batch > 0)
                    {
                        config.BatchSize = batch;
                    }
                }

                if (raw.ContainsKey("syncToZkong") && raw["syncToZkong"] != null)
                {
                    bool sync;
                    if (bool.TryParse(raw["syncToZkong"].ToString(), out sync))
                    {
                        config.SyncToZkong = sync;
                    }
                }

                if (raw.ContainsKey("mappings") && raw["mappings"] is Dictionary<string, object> mappingsDict)
                {
                    foreach (var kvp in mappingsDict)
                    {
                        var targetList = new List<string>();
                        if (kvp.Value is System.Collections.ArrayList list)
                        {
                            foreach (var item in list)
                            {
                                if (item != null && !string.IsNullOrWhiteSpace(item.ToString()))
                                {
                                    targetList.Add(item.ToString().Trim());
                                }
                            }
                        }
                        else if (kvp.Value is object[] arr)
                        {
                            foreach (var item in arr)
                            {
                                if (item != null && !string.IsNullOrWhiteSpace(item.ToString()))
                                {
                                    targetList.Add(item.ToString().Trim());
                                }
                            }
                        }
                        else if (kvp.Value != null && !string.IsNullOrWhiteSpace(kvp.Value.ToString()))
                        {
                            var parts = kvp.Value.ToString().Split(new[] { ',', ';' }, StringSplitOptions.RemoveEmptyEntries);
                            foreach (var part in parts)
                            {
                                targetList.Add(part.Trim());
                            }
                        }

                        if (targetList.Count > 0)
                        {
                            config.Mappings[kvp.Key] = targetList;
                        }
                    }
                }

                if (raw.ContainsKey("sqlQueries") && raw["sqlQueries"] is System.Collections.ArrayList sqlQueriesRaw)
                {
                    foreach (var stepRaw in sqlQueriesRaw)
                    {
                        if (!(stepRaw is Dictionary<string, object> stepDict))
                        {
                            continue;
                        }

                        var step = new SqlQueryStepConfig
                        {
                            Name = ReadString(stepDict, "name"),
                            Type = ReadString(stepDict, "type") ?? "select",
                            Query = ReadString(stepDict, "query"),
                            QueryFile = ReadString(stepDict, "queryFile"),
                            MssqlSaPassword = ReadString(stepDict, "MSSQL_SA_PASSWORD") ?? ReadString(stepDict, "mssqlSaPassword"),
                            SqlServerUse = ReadString(stepDict, "SQLSERVER_USE") ?? ReadString(stepDict, "sqlServerUse"),
                            SqlServerUser = ReadString(stepDict, "SQLSERVER_USER") ?? ReadString(stepDict, "sqlServerUser"),
                            SqlServerPassword = ReadString(stepDict, "SQLSERVER_PASSWORD") ?? ReadString(stepDict, "sqlServerPassword"),
                            SqlServerDatabase = ReadString(stepDict, "SQLSERVER_DATABASE") ?? ReadString(stepDict, "sqlServerDatabase"),
                            SqlServerPort = ReadNullableInt(stepDict, "SQLSERVER_PORT") ?? ReadNullableInt(stepDict, "sqlServerPort"),
                            RunAfterSync = ReadBool(stepDict, "runAfterSync", false),
                            ContinueOnError = ReadBool(stepDict, "continueOnError", false),
                            TimeoutSeconds = ReadInt(stepDict, "timeoutSeconds", 300)
                        };

                        var connectionDict = ReadDictionary(stepDict, "connection");
                        if (connectionDict != null)
                        {
                            step.MssqlSaPassword = step.MssqlSaPassword ?? ReadString(connectionDict, "MSSQL_SA_PASSWORD") ?? ReadString(connectionDict, "mssqlSaPassword");
                            step.SqlServerUse = step.SqlServerUse ?? ReadString(connectionDict, "SQLSERVER_USE") ?? ReadString(connectionDict, "sqlServerUse");
                            step.SqlServerUser = step.SqlServerUser ?? ReadString(connectionDict, "SQLSERVER_USER") ?? ReadString(connectionDict, "sqlServerUser");
                            step.SqlServerPassword = step.SqlServerPassword ?? ReadString(connectionDict, "SQLSERVER_PASSWORD") ?? ReadString(connectionDict, "sqlServerPassword");
                            step.SqlServerDatabase = step.SqlServerDatabase ?? ReadString(connectionDict, "SQLSERVER_DATABASE") ?? ReadString(connectionDict, "sqlServerDatabase");
                            if (!step.SqlServerPort.HasValue)
                            {
                                step.SqlServerPort = ReadNullableInt(connectionDict, "SQLSERVER_PORT") ?? ReadNullableInt(connectionDict, "sqlServerPort");
                            }
                        }

                        if (!string.IsNullOrWhiteSpace(step.Query) || !string.IsNullOrWhiteSpace(step.QueryFile))
                        {
                            config.SqlQueries.Add(step);
                        }
                    }
                }
            }

            if (config.Mappings.Count == 0)
            {
                config.Mappings = GetDefaultConfig().Mappings;
            }

            return config;
        }

        private static string ReadString(Dictionary<string, object> values, string key)
        {
            if (values == null || string.IsNullOrWhiteSpace(key))
            {
                return null;
            }

            object rawValue;
            if (!TryGetValue(values, key, out rawValue) || rawValue == null)
            {
                return null;
            }

            var value = rawValue.ToString();
            return string.IsNullOrWhiteSpace(value) ? null : value.Trim();
        }

        private static int? ReadNullableInt(Dictionary<string, object> values, string key)
        {
            var text = ReadString(values, key);
            if (string.IsNullOrWhiteSpace(text))
            {
                return null;
            }

            int parsed;
            return int.TryParse(text, out parsed) && parsed > 0 ? parsed : (int?)null;
        }

        private static Dictionary<string, object> ReadDictionary(Dictionary<string, object> values, string key)
        {
            if (values == null || string.IsNullOrWhiteSpace(key))
            {
                return null;
            }

            object raw;
            if (!TryGetValue(values, key, out raw) || raw == null)
            {
                return null;
            }

            return raw as Dictionary<string, object>;
        }

        private static bool TryGetValue(Dictionary<string, object> values, string key, out object value)
        {
            if (values.TryGetValue(key, out value))
            {
                return true;
            }

            foreach (var kvp in values)
            {
                if (string.Equals(kvp.Key, key, StringComparison.OrdinalIgnoreCase))
                {
                    value = kvp.Value;
                    return true;
                }
            }

            value = null;
            return false;
        }

        private static bool ReadBool(Dictionary<string, object> values, string key, bool defaultValue)
        {
            var text = ReadString(values, key);
            if (string.IsNullOrWhiteSpace(text))
            {
                return defaultValue;
            }

            bool parsed;
            return bool.TryParse(text, out parsed) ? parsed : defaultValue;
        }

        private static int ReadInt(Dictionary<string, object> values, string key, int defaultValue)
        {
            var text = ReadString(values, key);
            if (string.IsNullOrWhiteSpace(text))
            {
                return defaultValue;
            }

            int parsed;
            return int.TryParse(text, out parsed) && parsed > 0 ? parsed : defaultValue;
        }

        public static ProductMappingConfig LoadFromDefaultPath(string fileName = "productMapping.json")
        {
            var targetFileName = string.IsNullOrWhiteSpace(fileName) ? "productMapping.json" : fileName;
            var basePath = AppDomain.CurrentDomain.BaseDirectory;
            var candidates = new[]
            {
                Path.Combine(basePath, targetFileName),
                Path.GetFullPath(Path.Combine(basePath, @"..\..\" + targetFileName)),
                Path.GetFullPath(Path.Combine(basePath, @"..\..\..\" + targetFileName))
            };

            foreach (var path in candidates)
            {
                if (File.Exists(path))
                {
                    return LoadFromFile(path);
                }
            }

            var defaultConfig = GetDefaultConfig();
            return defaultConfig;
        }
    }
}
