using System;
using System.Collections.Generic;
using System.Data;
using System.Globalization;
using System.IO;
using System.IO.Compression;
using System.Text.RegularExpressions;
using System.Xml;

namespace DamaProductD
{
    public static class ExcelFileReader
    {
        public static DataTable ReadXlsxToDataTable(string filePath, Action<string> progressCallback = null)
        {
            if (!File.Exists(filePath))
            {
                throw new FileNotFoundException("No se encontró el archivo Excel especificado.", filePath);
            }

            var dataTable = new DataTable("ExcelData");

            progressCallback?.Invoke("Abriendo archivo Excel...");
            using (var zipStream = new FileStream(filePath, FileMode.Open, FileAccess.Read, FileShare.ReadWrite))
            using (var archive = new ZipArchive(zipStream, ZipArchiveMode.Read))
            {
                progressCallback?.Invoke("Cargando tabla de textos compartidos (sharedStrings)...");
                var sharedStrings = LoadSharedStrings(archive);
                progressCallback?.Invoke($"Textos compartidos cargados ({sharedStrings.Count} cadenas). Localizando hoja...");
                var worksheetEntry = FindFirstWorksheetEntry(archive);

                if (worksheetEntry == null)
                {
                    throw new InvalidOperationException("No se encontró ninguna hoja de trabajo en el archivo Excel.");
                }

                progressCallback?.Invoke("Procesando filas de la hoja de cálculo...");
                var rowCount = 0;

                using (var sheetStream = worksheetEntry.Open())
                using (var reader = XmlReader.Create(sheetStream))
                {
                    var isFirstRow = true;
                    var columnIndices = new Dictionary<int, string>();
                    var currentRowValues = new Dictionary<int, string>();
                    var currentCellReference = string.Empty;
                    var currentCellType = string.Empty;
                    var currentCellValue = string.Empty;
                    var inValue = false;
                    var inText = false;

                    while (reader.Read())
                    {
                        if (reader.NodeType == XmlNodeType.Element)
                        {
                            if (reader.LocalName == "row")
                            {
                                currentRowValues.Clear();
                            }
                            else if (reader.LocalName == "c")
                            {
                                currentCellReference = reader.GetAttribute("r") ?? string.Empty;
                                currentCellType = reader.GetAttribute("t") ?? string.Empty;
                                currentCellValue = string.Empty;
                            }
                            else if (reader.LocalName == "v")
                            {
                                inValue = true;
                            }
                            else if (reader.LocalName == "t" && currentCellType == "inlineStr")
                            {
                                inText = true;
                            }
                        }
                        else if (reader.NodeType == XmlNodeType.Text)
                        {
                            if (inValue || inText)
                            {
                                currentCellValue = reader.Value;
                            }
                        }
                        else if (reader.NodeType == XmlNodeType.EndElement)
                        {
                            if (reader.LocalName == "v")
                            {
                                inValue = false;
                            }
                            else if (reader.LocalName == "t")
                            {
                                inText = false;
                            }
                            else if (reader.LocalName == "c")
                            {
                                var colIndex = GetColumnIndexFromCellReference(currentCellReference);
                                string finalValue = string.Empty;

                                if (currentCellType == "s")
                                {
                                    int stringIndex;
                                    if (int.TryParse(currentCellValue, out stringIndex) && stringIndex >= 0 && stringIndex < sharedStrings.Count)
                                    {
                                        finalValue = sharedStrings[stringIndex];
                                    }
                                }
                                else
                                {
                                    finalValue = currentCellValue;
                                }

                                currentRowValues[colIndex] = finalValue;
                            }
                            else if (reader.LocalName == "row")
                            {
                                if (currentRowValues.Count == 0)
                                {
                                    continue;
                                }

                                if (isFirstRow)
                                {
                                    int maxCol = 0;
                                    foreach (var key in currentRowValues.Keys)
                                    {
                                        if (key > maxCol) maxCol = key;
                                    }

                                    for (int i = 0; i <= maxCol; i++)
                                    {
                                        string colName = currentRowValues.ContainsKey(i) ? currentRowValues[i]?.Trim() : string.Empty;
                                        if (string.IsNullOrWhiteSpace(colName))
                                        {
                                            colName = "Columna" + (i + 1);
                                        }

                                        var uniqueName = colName;
                                        int suffix = 1;
                                        while (dataTable.Columns.Contains(uniqueName))
                                        {
                                            uniqueName = colName + "_" + suffix++;
                                        }

                                        dataTable.Columns.Add(uniqueName, typeof(string));
                                        columnIndices[i] = uniqueName;
                                    }

                                    isFirstRow = false;
                                }
                                else
                                {
                                    var row = dataTable.NewRow();
                                    bool hasAnyData = false;

                                    for (int i = 0; i < dataTable.Columns.Count; i++)
                                    {
                                        var val = currentRowValues.ContainsKey(i) ? currentRowValues[i] : string.Empty;
                                        if (!string.IsNullOrWhiteSpace(val))
                                        {
                                            hasAnyData = true;
                                        }
                                        row[i] = string.IsNullOrWhiteSpace(val) ? (object)DBNull.Value : val;
                                    }

                                    if (hasAnyData)
                                    {
                                        dataTable.Rows.Add(row);
                                        rowCount++;

                                        if (rowCount % 2500 == 0)
                                        {
                                            progressCallback?.Invoke($"Lectura de Excel: {rowCount:N0} filas cargadas en memoria...");
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            progressCallback?.Invoke($"Lectura de Excel finalizada. Total filas leídas: {dataTable.Rows.Count:N0}.");
            return dataTable;
        }

        private static List<string> LoadSharedStrings(ZipArchive archive)
        {
            var list = new List<string>();
            var entry = archive.GetEntry("xl/sharedStrings.xml") ?? archive.GetEntry("xl/SharedStrings.xml");
            if (entry == null)
            {
                return list;
            }

            using (var stream = entry.Open())
            using (var reader = XmlReader.Create(stream))
            {
                var currentText = string.Empty;
                var insideSi = false;
                var insideT = false;

                while (reader.Read())
                {
                    if (reader.NodeType == XmlNodeType.Element)
                    {
                        if (reader.LocalName == "si")
                        {
                            insideSi = true;
                            currentText = string.Empty;
                        }
                        else if (reader.LocalName == "t" && insideSi)
                        {
                            insideT = true;
                        }
                    }
                    else if (reader.NodeType == XmlNodeType.Text && insideT)
                    {
                        currentText += reader.Value;
                    }
                    else if (reader.NodeType == XmlNodeType.EndElement)
                    {
                        if (reader.LocalName == "t")
                        {
                            insideT = false;
                        }
                        else if (reader.LocalName == "si")
                        {
                            insideSi = false;
                            list.Add(currentText);
                        }
                    }
                }
            }

            return list;
        }

        private static ZipArchiveEntry FindFirstWorksheetEntry(ZipArchive archive)
        {
            var entry = archive.GetEntry("xl/worksheets/sheet1.xml") ?? archive.GetEntry("xl/worksheets/Sheet1.xml");
            if (entry != null)
            {
                return entry;
            }

            foreach (var e in archive.Entries)
            {
                if (e.FullName.StartsWith("xl/worksheets/sheet", StringComparison.OrdinalIgnoreCase) && e.FullName.EndsWith(".xml", StringComparison.OrdinalIgnoreCase))
                {
                    return e;
                }
            }

            return null;
        }

        private static int GetColumnIndexFromCellReference(string cellReference)
        {
            if (string.IsNullOrWhiteSpace(cellReference))
            {
                return 0;
            }

            var colLetters = Regex.Replace(cellReference, @"[\d]", string.Empty).ToUpperInvariant();
            if (string.IsNullOrWhiteSpace(colLetters))
            {
                return 0;
            }

            int index = 0;
            foreach (char c in colLetters)
            {
                if (c >= 'A' && c <= 'Z')
                {
                    index = index * 26 + (c - 'A' + 1);
                }
            }

            return index - 1;
        }
    }
}
