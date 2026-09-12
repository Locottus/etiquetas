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

        public DataTable SelectFromTable(string tableName)
        {
            if (string.IsNullOrWhiteSpace(tableName) || tableName.Any(c => !char.IsLetterOrDigit(c) && c != '_'))
            {
                throw new ArgumentException("Nombre de tabla inválido.", nameof(tableName));
            }

            var result = new DataTable();

            using (var connection = new SqlConnection(_connectionString))
            using (var command = new SqlCommand($"SELECT * FROM [{tableName}]", connection))
            using (var adapter = new SqlDataAdapter(command))
            {
                connection.Open();
                adapter.Fill(result);
            }

            return result;
        }



        public DataTable SelectLibre(string query)
        {
            if (string.IsNullOrWhiteSpace(query) )
            {
                throw new ArgumentException("query inválido.", nameof(query));
            }

            var result = new DataTable();

            using (var connection = new SqlConnection(_connectionString))
            using (var command = new SqlCommand(query, connection))
            using (var adapter = new SqlDataAdapter(command))
            {
                connection.Open();
                adapter.Fill(result);
            }

            return result;
        }


    }
}
