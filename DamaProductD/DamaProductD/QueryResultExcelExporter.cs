using System;
using System.Data;
using System.Globalization;
using System.IO;
using System.Text;

namespace DamaProductD
{
    public class QueryResultExcelExporter
    {
        public string Export(DataTable data, string outputDirectory, DateTime executionDateTime)
        {
            if (data == null)
            {
                throw new ArgumentNullException(nameof(data));
            }

            if (string.IsNullOrWhiteSpace(outputDirectory))
            {
                throw new ArgumentException("La carpeta de salida no puede ser vacía.", nameof(outputDirectory));
            }

            Directory.CreateDirectory(outputDirectory);

            var fileName = "resultado_query_" + executionDateTime.ToString("yyyyMMdd_HHmmss", CultureInfo.InvariantCulture) + ".xls";
            var fullPath = Path.Combine(outputDirectory, fileName);

            var sb = new StringBuilder();
            sb.AppendLine("<?xml version=\"1.0\"?>");
            sb.AppendLine("<?mso-application progid=\"Excel.Sheet\"?>");
            sb.AppendLine("<Workbook xmlns=\"urn:schemas-microsoft-com:office:spreadsheet\"");
            sb.AppendLine(" xmlns:o=\"urn:schemas-microsoft-com:office:office\"");
            sb.AppendLine(" xmlns:x=\"urn:schemas-microsoft-com:office:excel\"");
            sb.AppendLine(" xmlns:ss=\"urn:schemas-microsoft-com:office:spreadsheet\"");
            sb.AppendLine(" xmlns:html=\"http://www.w3.org/TR/REC-html40\">");
            sb.AppendLine(" <Worksheet ss:Name=\"Resultados\">");
            sb.AppendLine("  <Table>");

            sb.AppendLine("   <Row>");
            foreach (DataColumn column in data.Columns)
            {
                sb.AppendLine("    <Cell><Data ss:Type=\"String\">" + EscapeXml(column.ColumnName) + "</Data></Cell>");
            }
            sb.AppendLine("   </Row>");

            foreach (DataRow row in data.Rows)
            {
                sb.AppendLine("   <Row>");
                foreach (DataColumn column in data.Columns)
                {
                    var value = row[column];
                    if (value == null || value == DBNull.Value)
                    {
                        sb.AppendLine("    <Cell><Data ss:Type=\"String\"></Data></Cell>");
                    }
                    else if (value is bool)
                    {
                        sb.AppendLine("    <Cell><Data ss:Type=\"Boolean\">" + ((bool)value ? "1" : "0") + "</Data></Cell>");
                    }
                    else if (value is DateTime)
                    {
                        var dateValue = ((DateTime)value).ToString("yyyy-MM-ddTHH:mm:ss.fff", CultureInfo.InvariantCulture);
                        sb.AppendLine("    <Cell><Data ss:Type=\"DateTime\">" + dateValue + "</Data></Cell>");
                    }
                    else if (IsNumericType(value))
                    {
                        sb.AppendLine("    <Cell><Data ss:Type=\"Number\">" + Convert.ToString(value, CultureInfo.InvariantCulture) + "</Data></Cell>");
                    }
                    else
                    {
                        sb.AppendLine("    <Cell><Data ss:Type=\"String\">" + EscapeXml(Convert.ToString(value, CultureInfo.InvariantCulture)) + "</Data></Cell>");
                    }
                }
                sb.AppendLine("   </Row>");
            }

            sb.AppendLine("  </Table>");
            sb.AppendLine(" </Worksheet>");
            sb.AppendLine("</Workbook>");

            File.WriteAllText(fullPath, sb.ToString(), Encoding.UTF8);
            return fullPath;
        }

        private static bool IsNumericType(object value)
        {
            return value is byte ||
                   value is sbyte ||
                   value is short ||
                   value is ushort ||
                   value is int ||
                   value is uint ||
                   value is long ||
                   value is ulong ||
                   value is float ||
                   value is double ||
                   value is decimal;
        }

        private static string EscapeXml(string value)
        {
            if (string.IsNullOrEmpty(value))
            {
                return string.Empty;
            }

            return value
                .Replace("&", "&amp;")
                .Replace("<", "&lt;")
                .Replace(">", "&gt;")
                .Replace("\"", "&quot;")
                .Replace("'", "&apos;");
        }
    }
}
