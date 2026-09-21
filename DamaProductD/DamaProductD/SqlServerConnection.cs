using System;
using System.Data;
using System.Data.SqlClient;
using System.Linq;

namespace DamaProductD
{
    public class SqlServerConnection
    {
        private readonly string _connectionString;

        public SqlServerConnection(string connectionString)
        {
            _connectionString = connectionString;
        }

        public void TestConnection()
        {
            try
            {
                using (var connection = new SqlConnection(_connectionString))
                {
                    connection.Open();
                }
            }
            catch (SqlException ex)
            {
                throw new InvalidOperationException($"Error de conexión a SQL Server (Código {ex.Number}): {DescribirErrorSql(ex)}", ex);
            }
            catch (Exception ex)
            {
                throw new InvalidOperationException($"Error al intentar conectar a SQL Server: {ex.Message}", ex);
            }
        }

        public DataTable SelectFromTable(string tableName)
        {
            if (string.IsNullOrWhiteSpace(tableName) || tableName.Any(c => !char.IsLetterOrDigit(c) && c != '_'))
            {
                throw new ArgumentException("Nombre de tabla inválido.", nameof(tableName));
            }

            var result = new DataTable();

            try
            {
                using (var connection = new SqlConnection(_connectionString))
                using (var command = new SqlCommand($"SELECT * FROM [{tableName}]", connection))
                using (var adapter = new SqlDataAdapter(command))
                {
                    connection.Open();
                    adapter.Fill(result);
                }
            }
            catch (SqlException ex)
            {
                throw new InvalidOperationException($"Error SQL al consultar tabla '{tableName}' (Código {ex.Number}): {DescribirErrorSql(ex)}", ex);
            }
            catch (Exception ex)
            {
                throw new InvalidOperationException($"Error general al consultar tabla '{tableName}': {ex.Message}", ex);
            }

            return result;
        }

        public DataTable SelectLibre(string query, int timeoutSeconds = 120)
        {
            if (string.IsNullOrWhiteSpace(query))
            {
                throw new ArgumentException("El query SQL no puede estar vacío.", nameof(query));
            }

            var result = new DataTable();

            try
            {
                using (var connection = new SqlConnection(_connectionString))
                using (var command = new SqlCommand(query, connection))
                using (var adapter = new SqlDataAdapter(command))
                {
                    command.CommandTimeout = timeoutSeconds;
                    connection.Open();
                    adapter.Fill(result);
                }
            }
            catch (SqlException ex)
            {
                throw new InvalidOperationException($"Error SQL al ejecutar consulta (Código {ex.Number}, Severidad {ex.Class}, Estado {ex.State}): {DescribirErrorSql(ex)}", ex);
            }
            catch (Exception ex)
            {
                throw new InvalidOperationException($"Error inesperado al ejecutar consulta en SQL Server: {ex.Message}", ex);
            }

            return result;
        }

        public int ExecuteNonQuery(string query, int timeoutSeconds = 120)
        {
            if (string.IsNullOrWhiteSpace(query))
            {
                throw new ArgumentException("El query SQL no puede estar vacío.", nameof(query));
            }

            try
            {
                using (var connection = new SqlConnection(_connectionString))
                using (var command = new SqlCommand(query, connection))
                {
                    command.CommandTimeout = timeoutSeconds;
                    connection.Open();
                    return command.ExecuteNonQuery();
                }
            }
            catch (SqlException ex)
            {
                throw new InvalidOperationException($"Error SQL al ejecutar comando (Código {ex.Number}, Severidad {ex.Class}, Estado {ex.State}): {DescribirErrorSql(ex)}", ex);
            }
            catch (Exception ex)
            {
                throw new InvalidOperationException($"Error inesperado al ejecutar comando en SQL Server: {ex.Message}", ex);
            }
        }

        private static string DescribirErrorSql(SqlException ex)
        {
            switch (ex.Number)
            {
                case 18456:
                    return $"Error de inicio de sesión: Usuario o contraseña incorrectos. Detalle: {ex.Message}";
                case 4060:
                    return $"Base de datos no encontrada o sin permisos de acceso. Detalle: {ex.Message}";
                case -1:
                case -2:
                    return $"Tiempo de espera agotado (Timeout) al conectar o ejecutar consulta en el servidor. Detalle: {ex.Message}";
                case 53:
                case 11001:
                    return $"No se pudo encontrar el servidor SQL Server en la dirección/puerto especificado. Verifique que el servicio esté activo y el puerto/firewall abierto. Detalle: {ex.Message}";
                default:
                    return ex.Message;
            }
        }
    }
}
