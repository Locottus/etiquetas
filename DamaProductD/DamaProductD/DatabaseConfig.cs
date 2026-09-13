using System;
using System.IO;
using System.Text.RegularExpressions;

namespace DamaProductD
{
    public class DatabaseConfig
    {
        public string ConfigFilePath { get; private set; }

        public string MssqlSaPassword { get; set; }

        public string SqlServerUse { get; set; }

        public string SqlServerUser { get; set; }

        public string SqlServerPassword { get; set; }

        public string SqlServerDatabase { get; set; }

        public int SqlServerPort { get; set; }

        public string TimerExecutionTime { get; set; }

        public string QueryFile { get; set; }

        public string MappingFile { get; set; }

        public bool UseExcelSourceFile { get; set; }

        public string ExcelSourceFile { get; set; }

        public string FastPriceUser { get; set; }

        public string FastPricePassword { get; set; }

        public string FastPriceApiUrl { get; set; }

        public static DatabaseConfig LoadFromDefaultPath()
        {
            var basePath = AppDomain.CurrentDomain.BaseDirectory;
            var candidates = new[]
            {
                Path.Combine(basePath, "dbsettings.json"),
                Path.GetFullPath(Path.Combine(basePath, @"..\..\dbsettings.json")),
                Path.GetFullPath(Path.Combine(basePath, @"..\..\..\dbsettings.json"))
            };

            foreach (var filePath in candidates)
            {
                if (File.Exists(filePath))
                {
                    return LoadFromFile(filePath);
                }
            }

            throw new FileNotFoundException("No se encontró el archivo dbsettings.json en las rutas esperadas.");
        }

        private static DatabaseConfig LoadFromFile(string filePath)
        {
            if (!File.Exists(filePath))
            {
                throw new FileNotFoundException("No se encontró el archivo de configuración.", filePath);
            }

            var json = File.ReadAllText(filePath);

            return new DatabaseConfig
            {
                ConfigFilePath = filePath,
                MssqlSaPassword = GetJsonString(json, "MSSQL_SA_PASSWORD"),
                SqlServerUse = GetJsonString(json, "SQLSERVER_USE"),
                SqlServerUser = GetJsonString(json, "SQLSERVER_USER"),
                SqlServerPassword = GetJsonString(json, "SQLSERVER_PASSWORD"),
                SqlServerDatabase = GetJsonString(json, "SQLSERVER_DATABASE"),
                SqlServerPort = GetJsonInt(json, "SQLSERVER_PORT"),
                TimerExecutionTime = GetJsonStringOptional(json, "TIMER_EXECUTION_TIME", "02:00"),
                QueryFile = GetJsonStringOptional(json, "QUERY_FILE", "ejecutaQuery.sql"),
                MappingFile = GetJsonStringOptional(json, "MAPPING_FILE", "productMapping.json"),
                UseExcelSourceFile = GetJsonBoolOptional(json, "USE_EXCEL_SOURCE_FILE", false),
                ExcelSourceFile = GetJsonStringOptional(json, "EXCEL_SOURCE_FILE", "itemsDAMAS.xlsx"),
                FastPriceUser = GetJsonStringOptional(json, "FAST_PRICE_USER", string.Empty),
                FastPricePassword = GetJsonStringOptional(json, "FAST_PRICE_PASSWORD", string.Empty),
                FastPriceApiUrl = GetJsonStringOptional(json, "FAST_PRICE_API_URL", "https://api.fast-price.com/api/v1")
            };
        }

        public void SaveTimerExecutionTime(string timeValue)
        {
            var filePath = ConfigFilePath;
            if (string.IsNullOrWhiteSpace(filePath))
            {
                throw new InvalidOperationException("No se pudo resolver la ruta del archivo de configuración.");
            }

            var json = File.ReadAllText(filePath);
            var updatedJson = SetJsonStringValue(json, "TIMER_EXECUTION_TIME", timeValue);
            File.WriteAllText(filePath, updatedJson);
            TimerExecutionTime = timeValue;
        }

        public void SaveFastPriceCredentials(string user, string password)
        {
            var filePath = ConfigFilePath;
            if (string.IsNullOrWhiteSpace(filePath))
            {
                throw new InvalidOperationException("No se pudo resolver la ruta del archivo de configuración.");
            }

            var json = File.ReadAllText(filePath);
            var updatedJson = SetJsonStringValue(json, "FAST_PRICE_USER", user ?? string.Empty);
            updatedJson = SetJsonStringValue(updatedJson, "FAST_PRICE_PASSWORD", password ?? string.Empty);
            File.WriteAllText(filePath, updatedJson);

            FastPriceUser = user ?? string.Empty;
            FastPricePassword = password ?? string.Empty;
        }

        private static bool GetJsonBoolOptional(string json, string key, bool defaultValue)
        {
            var match = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(?<value>true|false|\"true\"|\"false\")", RegexOptions.IgnoreCase);
            if (!match.Success)
            {
                return defaultValue;
            }

            var val = match.Groups["value"].Value.Replace("\"", string.Empty);
            bool result;
            if (bool.TryParse(val, out result))
            {
                return result;
            }

            return defaultValue;
        }

        private static string GetJsonString(string json, string key)
        {
            var match = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*\"(?<value>.*?)\"");
            if (!match.Success)
            {
                throw new InvalidOperationException("Falta la clave requerida: " + key);
            }

            return match.Groups["value"].Value;
        }

        private static int GetJsonInt(string json, string key)
        {
            var match = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*(?<value>\\d+)");
            if (!match.Success)
            {
                throw new InvalidOperationException("Falta la clave requerida: " + key);
            }

            return int.Parse(match.Groups["value"].Value);
        }

        private static string GetJsonStringOptional(string json, string key, string defaultValue)
        {
            var match = Regex.Match(json, "\"" + Regex.Escape(key) + "\"\\s*:\\s*\"(?<value>.*?)\"");
            if (!match.Success)
            {
                return defaultValue;
            }

            return match.Groups["value"].Value;
        }

        private static string SetJsonStringValue(string json, string key, string value)
        {
            var escapedValue = value.Replace("\\", "\\\\").Replace("\"", "\\\"");
            var pattern = "(\"" + Regex.Escape(key) + "\"\\s*:\\s*\")(.*?)(\")";

            if (Regex.IsMatch(json, pattern))
            {
                return new Regex(pattern).Replace(json, "$1" + escapedValue + "$3", 1);
            }

            var closingBraceIndex = json.LastIndexOf('}');
            if (closingBraceIndex < 0)
            {
                throw new InvalidOperationException("El archivo de configuración JSON no es válido.");
            }

            var prefix = json.Substring(0, closingBraceIndex).TrimEnd();
            var needsComma = !prefix.EndsWith("{");
            var suffix = json.Substring(closingBraceIndex);
            var newEntry = (needsComma ? "," : string.Empty) + Environment.NewLine + "  \"" + key + "\": \"" + escapedValue + "\"" + Environment.NewLine;

            return prefix + newEntry + suffix;
        }
    }
}
