using System.Net.Http.Headers;
using System.Text;
using System.Text.Json;

namespace DamaProductD.V2;

public sealed class V2ApiClient : IDisposable
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);
    private readonly HttpClient httpClient;
    private readonly string apiBase;
    private readonly string email;
    private readonly string password;

    public V2ApiClient(ApiConfig config)
    {
        apiBase = config.BaseUrl.TrimEnd('/');
        email = config.Email;
        password = config.Password;
        httpClient = new HttpClient { Timeout = TimeSpan.FromMilliseconds(config.TimeoutMs) };
    }

    public async Task<string> LoginAsync(CancellationToken cancellationToken = default)
    {
        if (string.IsNullOrWhiteSpace(email) || string.IsNullOrWhiteSpace(password))
            throw new InvalidOperationException("Configura las credenciales de un usuario administrador V2 en el entorno o en los campos de sesión.");
        using var content = new StringContent(JsonSerializer.Serialize(new { email, password }, JsonOptions), Encoding.UTF8, "application/json");
        using var response = await SendAsync(HttpMethod.Post, $"{apiBase}/auth/login", content, null, cancellationToken);
        using var document = await ReadJsonAsync(response, cancellationToken);
        if (!document.RootElement.TryGetProperty("accessToken", out var token) || string.IsNullOrWhiteSpace(token.GetString()))
            throw new InvalidOperationException("El login V2 no devolvió un accessToken.");
        return token.GetString()!;
    }

    public async Task<ImportSummary> ImportProductsFileAsync(
        TargetConfig target,
        byte[] workbook,
        string token,
        bool commit,
        bool sync,
        CancellationToken cancellationToken = default)
    {
        var query = $"storeId={Uri.EscapeDataString(target.StoreId)}&commit={commit.ToString().ToLowerInvariant()}&sync={sync.ToString().ToLowerInvariant()}";
        var url = $"{apiBase}/admin/companies/{Uri.EscapeDataString(target.CompanyId)}/import-file/products?{query}";
        using var content = new ByteArrayContent(workbook);
        content.Headers.ContentType = new MediaTypeHeaderValue("application/octet-stream");
        using var response = await SendAsync(HttpMethod.Post, url, content, token, cancellationToken);
        using var document = await ReadJsonAsync(response, cancellationToken);
        return ImportSummary.Parse(document.RootElement);
    }

    private async Task<HttpResponseMessage> SendAsync(HttpMethod method, string url, HttpContent content, string? token, CancellationToken cancellationToken)
    {
        using var request = new HttpRequestMessage(method, url) { Content = content };
        request.Headers.TryAddWithoutValidation("x-correlation-id", Guid.NewGuid().ToString("N"));
        if (!string.IsNullOrWhiteSpace(token)) request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token);
        try
        {
            return await httpClient.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, cancellationToken);
        }
        catch (HttpRequestException exception)
        {
            throw new InvalidOperationException($"No se pudo conectar con el API V2: {exception.Message}", exception);
        }
        catch (TaskCanceledException exception) when (!cancellationToken.IsCancellationRequested)
        {
            throw new TimeoutException("La solicitud al API V2 superó el tiempo límite configurado.", exception);
        }
    }

    private static async Task<JsonDocument> ReadJsonAsync(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        var payload = await response.Content.ReadAsStringAsync(cancellationToken);
        JsonDocument document;
        try
        {
            document = JsonDocument.Parse(payload);
        }
        catch (JsonException exception)
        {
            throw new InvalidOperationException($"El API V2 devolvió una respuesta JSON inválida (HTTP {(int)response.StatusCode}).", exception);
        }

        if (response.IsSuccessStatusCode) return document;
        using (document)
        {
            var root = document.RootElement;
            var code = ReadString(root, "code") ?? ReadNestedString(root, "error", "code") ?? "API_REQUEST_FAILED";
            var detail = ReadString(root, "detail") ?? ReadString(root, "title") ?? ReadNestedString(root, "error", "message") ?? response.ReasonPhrase;
            throw new InvalidOperationException($"Error API V2 (HTTP {(int)response.StatusCode}, {code}): {detail}");
        }
    }

    private static string? ReadNestedString(JsonElement root, string parent, string property) =>
        root.TryGetProperty(parent, out var nested) ? ReadString(nested, property) : null;

    private static string? ReadString(JsonElement root, string property) =>
        root.TryGetProperty(property, out var value) && value.ValueKind == JsonValueKind.String ? value.GetString() : null;

    public void Dispose() => httpClient.Dispose();
}

public sealed class ImportSummary
{
    public int Valid { get; private init; }
    public int Created { get; private init; }
    public int Updated { get; private init; }
    public int Unchanged { get; private init; }
    public int Errors { get; private init; }
    public int Published { get; private init; }
    public int Queued { get; private init; }
    public int ProviderFailures { get; private init; }
    public IReadOnlyList<string> ErrorCodes { get; private init; } = [];

    public static ImportSummary Parse(JsonElement root)
    {
        var providerSync = root.TryGetProperty("providerSync", out var sync) ? sync : default;
        return new ImportSummary
        {
            Valid = Number(root, "valid"),
            Created = Number(root, "created"),
            Updated = Number(root, "updated"),
            Unchanged = Number(root, "unchanged"),
            Errors = Number(root, "errors"),
            Published = Number(providerSync, "published"),
            Queued = Number(providerSync, "queued"),
            ProviderFailures = Number(providerSync, "failed"),
            ErrorCodes = Strings(providerSync, "errorCodes")
        };
    }

    public ImportSummary Add(ImportSummary other) => new()
    {
        Valid = Valid + other.Valid,
        Created = Created + other.Created,
        Updated = Updated + other.Updated,
        Unchanged = Unchanged + other.Unchanged,
        Errors = Errors + other.Errors,
        Published = Published + other.Published,
        Queued = Queued + other.Queued,
        ProviderFailures = ProviderFailures + other.ProviderFailures,
        ErrorCodes = ErrorCodes.Concat(other.ErrorCodes).Distinct(StringComparer.Ordinal).ToArray()
    };

    private static int Number(JsonElement element, string property) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(property, out var value) && value.TryGetInt32(out var number) ? number : 0;

    private static IReadOnlyList<string> Strings(JsonElement element, string property) =>
        element.ValueKind == JsonValueKind.Object && element.TryGetProperty(property, out var values) && values.ValueKind == JsonValueKind.Array
            ? values.EnumerateArray().Where(value => value.ValueKind == JsonValueKind.String).Select(value => value.GetString()!).ToArray()
            : [];
}