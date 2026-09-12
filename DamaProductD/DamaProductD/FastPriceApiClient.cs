using System;
using System.Net;
using System.Net.Http;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace DamaProductD
{
    public class FastPriceApiClient
    {
        private static readonly HttpClient httpClient = CreateHttpClient();
        private readonly JavaScriptSerializer serializer = new JavaScriptSerializer();

        private static HttpClient CreateHttpClient()
        {
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            var handler = new HttpClientHandler
            {
                AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate
            };
            var client = new HttpClient(handler);
            client.Timeout = TimeSpan.FromSeconds(30);
            return client;
        }

        public string BaseUrl { get; set; }

        public FastPriceApiClient(string baseUrl = "https://api.fast-price.com/api/v1")
        {
            BaseUrl = string.IsNullOrWhiteSpace(baseUrl) ? "https://api.fast-price.com/api/v1" : baseUrl.TrimEnd('/');
        }

        public async Task<FastPriceLoginData> LoginAsync(string email, string password)
        {
            if (string.IsNullOrWhiteSpace(email))
            {
                throw new ArgumentException("El usuario/email de Fast-Price no puede estar vacío.", nameof(email));
            }

            if (string.IsNullOrWhiteSpace(password))
            {
                throw new ArgumentException("La contraseña de Fast-Price no puede estar vacía.", nameof(password));
            }

            var loginUrl = NormalizeLoginEndpoint(BaseUrl);

            var payload = new
            {
                email = email.Trim(),
                password = password
            };

            var jsonContent = serializer.Serialize(payload);
            using (var content = new StringContent(jsonContent, Encoding.UTF8, "application/json"))
            {
                HttpResponseMessage response;
                try
                {
                    response = await httpClient.PostAsync(loginUrl, content).ConfigureAwait(false);
                }
                catch (Exception ex)
                {
                    throw new InvalidOperationException($"Error de conexión al intentar autenticar con el backend en '{loginUrl}': {ex.Message}", ex);
                }

                var responseBody = await response.Content.ReadAsStringAsync().ConfigureAwait(false);

                FastPriceLoginResponse loginResponse = null;
                try
                {
                    loginResponse = serializer.Deserialize<FastPriceLoginResponse>(responseBody);
                }
                catch (Exception ex)
                {
                    throw new InvalidOperationException($"Error al procesar la respuesta del backend: {ex.Message}. Respuesta recibida: {responseBody}", ex);
                }

                if (!response.IsSuccessStatusCode || loginResponse == null || !loginResponse.Success)
                {
                    var errorMessage = loginResponse?.Error?.Message ?? response.ReasonPhrase ?? "Error desconocido en login.";
                    var errorCode = loginResponse?.Error?.Code ?? ((int)response.StatusCode).ToString();
                    throw new InvalidOperationException($"Fallo en la autenticación con Fast-Price ({errorCode}): {errorMessage}");
                }

                if (loginResponse.Data == null || string.IsNullOrWhiteSpace(loginResponse.Data.Token))
                {
                    throw new InvalidOperationException("La respuesta de autenticación de Fast-Price no contiene un token válido.");
                }

                loginResponse.Data.FechaAutenticacion = DateTime.Now;
                return loginResponse.Data;
            }
        }

        public FastPriceLoginData Login(string email, string password)
        {
            return Task.Run(() => LoginAsync(email, password)).GetAwaiter().GetResult();
        }

        private string NormalizeLoginEndpoint(string baseUrl)
        {
            var clean = (baseUrl ?? string.Empty).Trim().TrimEnd('/');
            if (clean.EndsWith("/auth/login", StringComparison.OrdinalIgnoreCase))
            {
                return clean;
            }

            if (clean.EndsWith("/api/v1", StringComparison.OrdinalIgnoreCase))
            {
                return clean + "/auth/login";
            }

            return clean + "/api/v1/auth/login";
        }
    }
}
