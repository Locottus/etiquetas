using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.Json.Serialization;

namespace DamaProductD.V2;

public sealed class DaemonConfig
{
    public ApiConfig Api { get; set; } = new();
    public TargetConfig Target { get; set; } = new();
    public SourceConfig Source { get; set; } = new();
    public ScheduleConfig Schedule { get; set; } = new();
    public Dictionary<string, string[]> Mappings { get; set; } = new(StringComparer.OrdinalIgnoreCase);
    public List<SqlQueryStep> SqlQueries { get; set; } = [];
    public string ExportDirectory { get; set; } = "Exportaciones";
    // Days to keep logs and exported XLSX backups; 0 keeps them forever.
    public int RetentionDays { get; set; } = 30;
    [JsonIgnore] public string ConfigPath { get; private set; } = string.Empty;

    public static DaemonConfig Load(string? filePath = null)
    {
        var configPath = Path.GetFullPath(filePath ?? Path.Combine(AppContext.BaseDirectory, "appsettings.json"));
        if (!File.Exists(configPath)) throw new FileNotFoundException("Crea appsettings.json a partir de appsettings.json.example.", configPath);
        var config = JsonSerializer.Deserialize<DaemonConfig>(File.ReadAllText(configPath), new JsonSerializerOptions
        {
            PropertyNameCaseInsensitive = true
        }) ?? throw new InvalidOperationException("El archivo appsettings.json está vacío o no es válido.");
        config.ConfigPath = configPath;
        config.Api.Email = Environment.GetEnvironmentVariable(config.Api.EmailEnvironmentVariable) ?? string.Empty;
        config.Api.Password = Environment.GetEnvironmentVariable(config.Api.PasswordEnvironmentVariable) ?? string.Empty;
        if (string.Equals(config.Source.Type, "sqlserver", StringComparison.OrdinalIgnoreCase))
        {
            config.Source.Password = ReadEnvironment(config.Source.PasswordEnvironmentVariable, "SQL Server password");
        }
        config.Validate();
        return config;
    }

    public void SaveScheduleTime(TimeSpan time)
    {
        var root = JsonNode.Parse(File.ReadAllText(ConfigPath))?.AsObject()
            ?? throw new InvalidOperationException("appsettings.json is invalid.");
        root["schedule"] ??= new JsonObject();
        root["schedule"]!["time"] = time.ToString("hh\\:mm");
        File.WriteAllText(ConfigPath, root.ToJsonString(new JsonSerializerOptions { WriteIndented = true }));
        Schedule.Time = time.ToString("hh\\:mm");
    }

    private void Validate()
    {
        if (!Uri.TryCreate(Api.BaseUrl, UriKind.Absolute, out var apiUri) || apiUri.Scheme is not ("http" or "https"))
            throw new InvalidOperationException("api.baseUrl must be an HTTP(S) URL.");
        if (!Guid.TryParse(Target.CompanyId, out _) || !Guid.TryParse(Target.StoreId, out _))
            throw new InvalidOperationException("target.companyId and storeId must be explicit UUIDs.");
        if (Target.BatchSize is < 1 or > 5000) throw new InvalidOperationException("target.batchSize must be between 1 and 5000.");
        if (Target.Commit && Source.Type.Equals("excel", StringComparison.OrdinalIgnoreCase) && SqlQueries.Any(query => query.RunAfterSync))
            throw new InvalidOperationException("SQL post-sync steps require a SQL Server source.");
        if (!TimeSpan.TryParse(Schedule.Time, out _)) throw new InvalidOperationException("schedule.time must use HH:mm format.");
        if (RetentionDays is < 0 or > 3650) throw new InvalidOperationException("retentionDays must be between 0 and 3650.");

        if (Source.Type.Equals("sqlserver", StringComparison.OrdinalIgnoreCase))
        {
            if (string.IsNullOrWhiteSpace(Source.Server) || string.IsNullOrWhiteSpace(Source.Database) ||
                string.IsNullOrWhiteSpace(Source.User))
                throw new InvalidOperationException("SQL Server source server, database and user are required.");
            var hasSelectStep = SqlQueries.Any(step => !step.RunAfterSync && step.Type.Equals("select", StringComparison.OrdinalIgnoreCase));
            if (!hasSelectStep && string.IsNullOrWhiteSpace(Source.Query))
                throw new InvalidOperationException("source.query or a pre-sync sqlQueries step of type select is required.");
            if (SqlQueries.Any(step => !step.RunAfterSync) && !hasSelectStep)
                throw new InvalidOperationException("Pre-sync sqlQueries must include a step of type select.");
        }
        else if (Source.Type.Equals("excel", StringComparison.OrdinalIgnoreCase))
        {
            if (string.IsNullOrWhiteSpace(Source.File)) throw new InvalidOperationException("source.file is required for Excel.");
        }
        else
        {
            throw new InvalidOperationException("source.type must be sqlserver or excel.");
        }
    }

    private static string ReadEnvironment(string name, string label)
    {
        var value = Environment.GetEnvironmentVariable(name);
        if (string.IsNullOrWhiteSpace(value)) throw new InvalidOperationException($"Set {name} in the process environment for {label}.");
        return value;
    }
}

public sealed class ApiConfig
{
    public string BaseUrl { get; set; } = "http://localhost:5000/api/v2";
    public string EmailEnvironmentVariable { get; set; } = "DAMAPRODUCTD_API_EMAIL";
    public string PasswordEnvironmentVariable { get; set; } = "DAMAPRODUCTD_API_PASSWORD";
    public int TimeoutMs { get; set; } = 300000;
    [JsonIgnore] public string Email { get; set; } = string.Empty;
    [JsonIgnore] public string Password { get; set; } = string.Empty;
}

public sealed class TargetConfig
{
    public string CompanyId { get; set; } = string.Empty;
    public string ConnectionId { get; set; } = string.Empty;
    public string StoreId { get; set; } = string.Empty;
    public bool Commit { get; set; }
    public bool Sync { get; set; } = true;
    public int BatchSize { get; set; } = 1000;
}

public sealed class SourceConfig
{
    public string Type { get; set; } = "sqlserver";
    public string Server { get; set; } = string.Empty;
    public int Port { get; set; } = 1433;
    public string Database { get; set; } = string.Empty;
    public string User { get; set; } = string.Empty;
    public string PasswordEnvironmentVariable { get; set; } = "DAMAPRODUCTD_SQL_PASSWORD";
    public bool Encrypt { get; set; } = true;
    public bool TrustServerCertificate { get; set; }
    public string Query { get; set; } = string.Empty;
    public string File { get; set; } = string.Empty;
    public int TimeoutSeconds { get; set; } = 300;
    [JsonIgnore] public string Password { get; set; } = string.Empty;
}

public sealed class ScheduleConfig
{
    public bool Enabled { get; set; }
    public string Time { get; set; } = "02:00";
}

public sealed class SqlQueryStep
{
    public string Name { get; set; } = string.Empty;
    public string Type { get; set; } = "select";
    public string Query { get; set; } = string.Empty;
    public string Database { get; set; } = string.Empty;
    public bool RunAfterSync { get; set; }
    public bool ContinueOnError { get; set; }
    public int TimeoutSeconds { get; set; } = 300;
}