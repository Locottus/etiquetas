using System;
using System.Collections.Generic;
using System.Linq;
using System.Net;
using System.Net.Http;
using System.Net.Http.Headers;
using System.Text;
using System.Threading.Tasks;
using System.Web.Script.Serialization;

namespace DamaProductD
{
    public class FastPriceApiClient
    {
        private static readonly HttpClient httpClient = CreateHttpClient();
        private readonly JavaScriptSerializer serializer = CreateSerializer();

        private static HttpClient CreateHttpClient()
        {
            ServicePointManager.SecurityProtocol |= SecurityProtocolType.Tls12;
            var handler = new HttpClientHandler
            {
                AutomaticDecompression = DecompressionMethods.GZip | DecompressionMethods.Deflate
            };
            var client = new HttpClient(handler);
            client.Timeout = TimeSpan.FromMinutes(5);
            return client;
        }

        private static JavaScriptSerializer CreateSerializer()
        {
            return new JavaScriptSerializer
            {
                MaxJsonLength = int.MaxValue,
                RecursionLimit = 100
            };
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

        public async Task<FastPriceSaveArticleResponse> SaveArticleAsync(
            string empresaId,
            Dictionary<string, object> row,
            string token,
            string endpointPath = "/articles")
        {
            if (string.IsNullOrWhiteSpace(empresaId))
            {
                throw new ArgumentException("El ID de la empresa no puede estar vacío.", nameof(empresaId));
            }

            if (string.IsNullOrWhiteSpace(token))
            {
                throw new ArgumentException("El token JWT de autenticación no puede estar vacío.", nameof(token));
            }

            if (row == null || row.Count == 0)
            {
                throw new ArgumentException("El artículo no contiene campos para guardar.", nameof(row));
            }

            var saveUrl = NormalizeEndpoint(BaseUrl, endpointPath);

            var payload = new Dictionary<string, object>(row, StringComparer.OrdinalIgnoreCase)
            {
                ["empresaId"] = empresaId.Trim()
            };

            if (!payload.ContainsKey("activo")) payload["activo"] = true;
            if (!payload.ContainsKey("source")) payload["source"] = "local";
            if (!payload.ContainsKey("syncStatus")) payload["syncStatus"] = "pendiente";
            if (!payload.ContainsKey("attrCategory") || payload["attrCategory"] == null) payload["attrCategory"] = "default";
            if (!payload.ContainsKey("attrName") || payload["attrName"] == null) payload["attrName"] = "default";

            var jsonContent = serializer.Serialize(payload);
            using (var request = new HttpRequestMessage(HttpMethod.Post, saveUrl))
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.Trim());
                request.Content = new StringContent(jsonContent, Encoding.UTF8, "application/json");

                HttpResponseMessage response;
                try
                {
                    response = await httpClient.SendAsync(request).ConfigureAwait(false);
                }
                catch (Exception ex)
                {
                    throw new InvalidOperationException($"Error de conexión al enviar artículo a '{saveUrl}': {ex.Message}", ex);
                }

                var responseBody = await response.Content.ReadAsStringAsync().ConfigureAwait(false);

                FastPriceSaveArticleResponse saveResponse = null;
                try
                {
                    saveResponse = serializer.Deserialize<FastPriceSaveArticleResponse>(responseBody);
                }
                catch (Exception ex)
                {
                    throw new InvalidOperationException($"Error al deserializar respuesta de guardado de artículo: {ex.Message}. Respuesta: {responseBody}", ex);
                }

                if (!response.IsSuccessStatusCode || saveResponse == null || !saveResponse.Success)
                {
                    var errorMessage = saveResponse?.Error?.Message ?? response.ReasonPhrase ?? "Error desconocido al guardar artículo.";
                    var errorCode = saveResponse?.Error?.Code ?? ((int)response.StatusCode).ToString();
                    var httpCode = (int)response.StatusCode;
                    throw new InvalidOperationException($"Fallo al guardar artículo (HTTP {httpCode}, código {errorCode}) en '{saveUrl}': {errorMessage}. Respuesta: {TruncateForLog(responseBody)}");
                }

                return saveResponse;
            }
        }

        public async Task<FastPriceImportResponse> ImportArticlesAsync(
            string empresaId,
            List<Dictionary<string, object>> rows,
            bool syncToZkong,
            string token,
            string endpointPath = "/articles/import")
        {
            if (string.IsNullOrWhiteSpace(empresaId))
            {
                throw new ArgumentException("El ID de la empresa no puede estar vacío.", nameof(empresaId));
            }

            if (string.IsNullOrWhiteSpace(token))
            {
                throw new ArgumentException("El token JWT de autenticación no puede estar vacío.", nameof(token));
            }

            if (rows == null || rows.Count == 0)
            {
                return new FastPriceImportResponse
                {
                    Success = true,
                    Data = new FastPriceImportData
                    {
                        EmpresaId = empresaId,
                        Processed = 0,
                        Imported = 0,
                        Synced = 0,
                        Failed = 0,
                        Skipped = 0
                    }
                };
            }

            var importUrl = NormalizeEndpoint(BaseUrl, endpointPath);

            var payload = new
            {
                empresaId = empresaId.Trim(),
                rows = rows,
                syncToZkong = syncToZkong
            };

            var jsonContent = serializer.Serialize(payload);
            using (var request = new HttpRequestMessage(HttpMethod.Post, importUrl))
            {
                request.Headers.Authorization = new AuthenticationHeaderValue("Bearer", token.Trim());
                request.Content = new StringContent(jsonContent, Encoding.UTF8, "application/json");

                HttpResponseMessage response;
                try
                {
                    response = await httpClient.SendAsync(request).ConfigureAwait(false);
                }
                catch (Exception ex)
                {
                    throw new InvalidOperationException($"Error de conexión al enviar artículos al endpoint '{importUrl}': {ex.Message}", ex);
                }

                var responseBody = await response.Content.ReadAsStringAsync().ConfigureAwait(false);

                FastPriceImportResponse importResponse = null;
                try
                {
                    importResponse = serializer.Deserialize<FastPriceImportResponse>(responseBody);
                }
                catch (Exception ex)
                {
                    throw new InvalidOperationException($"Error al deserializar respuesta de importación de artículos: {ex.Message}. Respuesta recibida: {responseBody}", ex);
                }

                if (!response.IsSuccessStatusCode || importResponse == null || !importResponse.Success)
                {
                    var errorMessage = importResponse?.Error?.Message ?? response.ReasonPhrase ?? "Error desconocido en importación.";
                    var errorCode = importResponse?.Error?.Code ?? ((int)response.StatusCode).ToString();
                    var httpCode = (int)response.StatusCode;
                    throw new InvalidOperationException($"Fallo al importar artículos (HTTP {httpCode}, código {errorCode}) en '{importUrl}': {errorMessage}. Respuesta: {TruncateForLog(responseBody)}");
                }

                return importResponse;
            }
        }

        public async Task<FastPriceImportBatchSummary> ImportArticlesInBatchesAsync(
            string empresaId,
            List<Dictionary<string, object>> allRows,
            int batchSize,
            bool syncToZkong,
            string token,
            Action<string> logCallback = null,
            string endpointPath = "/articles")
        {
            var summary = new FastPriceImportBatchSummary
            {
                TotalRows = allRows != null ? allRows.Count : 0
            };

            if (allRows == null || allRows.Count == 0)
            {
                logCallback?.Invoke("No hay artículos para enviar al backend.");
                return summary;
            }

            var isSingleItemEndpoint = string.Equals(endpointPath?.Trim(), "/articles", StringComparison.OrdinalIgnoreCase) ||
                                      string.Equals(endpointPath?.Trim(), "articles", StringComparison.OrdinalIgnoreCase);

            if (isSingleItemEndpoint)
            {
                logCallback?.Invoke($"Iniciando guardado/sincronización de {allRows.Count} artículos mediante endpoint '{endpointPath}' (modo directo - botón Guardar Cambios)...");

                for (var idx = 0; idx < allRows.Count; idx++)
                {
                    var row = allRows[idx];
                    var productCode = row.ContainsKey("productCode") ? row["productCode"]?.ToString() : $"Fila {idx + 1}";
                    summary.Processed++;

                    try
                    {
                        var saveRes = await SaveArticleAsync(empresaId, row, token, endpointPath).ConfigureAwait(false);
                        summary.Imported++;

                        if (saveRes.Sync != null && saveRes.Sync.Success)
                        {
                            summary.Synced++;
                            logCallback?.Invoke($"[{idx + 1}/{allRows.Count}] Artículo '{productCode}' guardado y sincronizado a ZKong: {saveRes.Sync.Message ?? "OK"}.");
                        }
                        else if (saveRes.Sync != null && saveRes.Sync.Attempted && !saveRes.Sync.Success)
                        {
                            summary.Failed++;
                            var msg = $"[{idx + 1}/{allRows.Count}] Artículo '{productCode}' guardado localmente, pero falló sincronización a ZKong: {saveRes.Sync.Message}";
                            summary.BatchErrors.Add(msg);
                            logCallback?.Invoke(msg);
                        }
                        else
                        {
                            logCallback?.Invoke($"[{idx + 1}/{allRows.Count}] Artículo '{productCode}' guardado correctamente.");
                        }
                    }
                    catch (Exception exItem)
                    {
                        summary.Failed++;
                        var msg = $"[{idx + 1}/{allRows.Count}] Error al procesar artículo '{productCode}': {exItem.Message}";
                        summary.BatchErrors.Add(msg);
                        logCallback?.Invoke(msg);
                    }
                }

                return summary;
            }

            var effectiveBatchSize = batchSize > 0 ? batchSize : 500;
            var totalBatches = (int)Math.Ceiling((double)allRows.Count / effectiveBatchSize);
            summary.TotalBatches = totalBatches;

            logCallback?.Invoke($"Iniciando envío de {allRows.Count} artículos en {totalBatches} lote(s) de hasta {effectiveBatchSize} registros (Endpoint: '{endpointPath}', SyncToZkong: {syncToZkong})...");

            for (var i = 0; i < totalBatches; i++)
            {
                var startIndex = i * effectiveBatchSize;
                var count = Math.Min(effectiveBatchSize, allRows.Count - startIndex);
                var batchRows = allRows.GetRange(startIndex, count);
                var batchNum = i + 1;
                var reintentoAutenticacionZkong = false;

                logCallback?.Invoke($"Enviando Lote {batchNum}/{totalBatches} (filas {startIndex + 1} a {startIndex + count} de {allRows.Count})...");

                try
                {
                    var response = await ImportArticlesAsync(empresaId, batchRows, syncToZkong, token, endpointPath).ConfigureAwait(false);
                    if (response != null && response.Data != null)
                    {
                        summary.Processed += response.Data.Processed;
                        summary.Imported += response.Data.Imported;
                        summary.Synced += response.Data.Synced;
                        summary.Failed += response.Data.Failed;
                        summary.Skipped += response.Data.Skipped;

                        var resultadoLote = response.Data.Failed > 0 ? "completado con errores" : "completado con éxito";
                        logCallback?.Invoke($"Lote {batchNum}/{totalBatches} {resultadoLote} -> Procesados: {response.Data.Processed}, Guardados: {response.Data.Imported}, Sincronizados ZKong: {response.Data.Synced}, Fallidos: {response.Data.Failed}, Omitidos: {response.Data.Skipped}.");

                        if (response.Data.Details != null)
                        {
                            var errores = response.Data.Details.FindAll(detail => string.Equals(detail.Status, "error", StringComparison.OrdinalIgnoreCase));
                            if (errores.Count > 0)
                            {
                                var resumenPorCodigo = errores
                                    .GroupBy(d => Convert.ToString(d.Code) ?? "N/A")
                                    .Select(g => g.Key + ": " + g.Count())
                                    .ToArray();

                                if (resumenPorCodigo.Length > 0)
                                {
                                    logCallback?.Invoke("  Resumen errores por código: " + string.Join(" | ", resumenPorCodigo));
                                }
                            }

                            var erroresAMostrar = Math.Min(errores.Count, 10);
                            for (var errorIndex = 0; errorIndex < erroresAMostrar; errorIndex++)
                            {
                                var detalle = errores[errorIndex];
                                logCallback?.Invoke($"  Error ZKong [{detalle.ProductCode}] Op:{detalle.Operation ?? "N/A"} Estado:{detalle.Status ?? "N/A"} Código:{detalle.Code ?? "N/A"}: {detalle.Message}");
                            }

                            if (errores.Count > erroresAMostrar)
                            {
                                logCallback?.Invoke($"  ... {errores.Count - erroresAMostrar} errores adicionales no mostrados en este lote.");
                            }

                            var loteRechazadoPorAutenticacion = response.Data.Failed == count && errores.Any(detail =>
                                (detail.Message ?? string.Empty).IndexOf("401", StringComparison.OrdinalIgnoreCase) >= 0 ||
                                string.Equals(Convert.ToString(detail.Code), "401", StringComparison.OrdinalIgnoreCase));
                            if (loteRechazadoPorAutenticacion)
                            {
                                if (!reintentoAutenticacionZkong)
                                {
                                    reintentoAutenticacionZkong = true;
                                    logCallback?.Invoke("  Reintentando el lote una vez para renovar la sesión ZKong...");

                                    try
                                    {
                                        await Task.Delay(TimeSpan.FromSeconds(1)).ConfigureAwait(false);
                                        var retryResponse = await ImportArticlesAsync(empresaId, batchRows, syncToZkong, token, endpointPath).ConfigureAwait(false);
                                        if (retryResponse?.Data != null)
                                        {
                                            summary.Synced += retryResponse.Data.Synced;
                                            summary.Failed += retryResponse.Data.Failed - response.Data.Failed;
                                            logCallback?.Invoke($"  Reintento -> Sincronizados ZKong: {retryResponse.Data.Synced}, Fallidos: {retryResponse.Data.Failed}.");

                                            if (retryResponse.Data.Failed == 0)
                                            {
                                                continue;
                                            }
                                        }
                                    }
                                    catch (Exception retryError)
                                    {
                                        logCallback?.Invoke($"  El reintento de autenticación ZKong falló: {retryError.Message}");
                                    }
                                }

                                var mensajeDetencion = $"Lote {batchNum}/{totalBatches} detenido: todas las filas fueron rechazadas por autenticación ZKong (401). Despliegue/reinicie el backend antes de reintentar.";
                                summary.BatchErrors.Add(mensajeDetencion);
                                logCallback?.Invoke("  " + mensajeDetencion);
                                break;
                            }
                        }
                    }
                    else
                    {
                        summary.Imported += count;
                        summary.Processed += count;
                        logCallback?.Invoke($"Lote {batchNum}/{totalBatches} procesado exitosamente.");
                    }
                }
                catch (Exception ex)
                {
                    summary.Failed += count;
                    var errorMsg = $"Error en Lote {batchNum}/{totalBatches} (filas {startIndex + 1}-{startIndex + count}): {ex.Message} [{ex.GetType().Name}]";
                    summary.BatchErrors.Add(errorMsg);
                    logCallback?.Invoke(errorMsg);
                }
            }

            return summary;
        }

        public FastPriceImportBatchSummary ImportArticlesInBatches(
            string empresaId,
            List<Dictionary<string, object>> allRows,
            int batchSize,
            bool syncToZkong,
            string token,
            Action<string> logCallback = null,
            string endpointPath = "/articles/import")
        {
            return Task.Run(() => ImportArticlesInBatchesAsync(empresaId, allRows, batchSize, syncToZkong, token, logCallback, endpointPath)).GetAwaiter().GetResult();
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

        private string NormalizeEndpoint(string baseUrl, string path)
        {
            var cleanBase = (baseUrl ?? string.Empty).Trim().TrimEnd('/');
            var cleanPath = (path ?? string.Empty).Trim();

            if (cleanPath.StartsWith("http://", StringComparison.OrdinalIgnoreCase) || cleanPath.StartsWith("https://", StringComparison.OrdinalIgnoreCase))
            {
                return cleanPath;
            }

            if (!cleanPath.StartsWith("/"))
            {
                cleanPath = "/" + cleanPath;
            }

            if (cleanBase.EndsWith("/api/v1", StringComparison.OrdinalIgnoreCase) && cleanPath.StartsWith("/api/v1/", StringComparison.OrdinalIgnoreCase))
            {
                cleanPath = cleanPath.Substring(7);
            }

            return cleanBase + cleanPath;
        }

        private static string TruncateForLog(string value, int maxLength = 600)
        {
            if (string.IsNullOrWhiteSpace(value))
            {
                return string.Empty;
            }

            var normalized = value.Replace("\r", " ").Replace("\n", " ").Trim();
            if (normalized.Length <= maxLength)
            {
                return normalized;
            }

            return normalized.Substring(0, maxLength) + "...";
        }
    }
}
