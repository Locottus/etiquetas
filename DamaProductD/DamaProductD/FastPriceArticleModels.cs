using System;
using System.Collections.Generic;

namespace DamaProductD
{
    public class FastPriceImportResponse
    {
        public bool Success { get; set; }
        public FastPriceImportData Data { get; set; }
        public FastPriceError Error { get; set; }
        public string RequestId { get; set; }
    }

    public class FastPriceImportData
    {
        public string EmpresaId { get; set; }
        public int Processed { get; set; }
        public int Imported { get; set; }
        public int Synced { get; set; }
        public int Failed { get; set; }
        public int Skipped { get; set; }
        public List<FastPriceImportDetail> Details { get; set; }
    }

    public class FastPriceImportDetail
    {
        public string ProductCode { get; set; }
        public string Operation { get; set; }
        public string Status { get; set; }
        public object Code { get; set; }
        public string Message { get; set; }
    }

    public class FastPriceImportBatchSummary
    {
        public int TotalRows { get; set; }
        public int TotalBatches { get; set; }
        public int Processed { get; set; }
        public int Imported { get; set; }
        public int Synced { get; set; }
        public int Failed { get; set; }
        public int Skipped { get; set; }
        public List<string> BatchErrors { get; set; } = new List<string>();

        public bool TieneErrores => Failed > 0 || BatchErrors.Count > 0;
    }

    public class FastPriceSaveArticleResponse
    {
        public bool Success { get; set; }
        public Dictionary<string, object> Data { get; set; }
        public FastPriceSyncStatus Sync { get; set; }
        public FastPriceError Error { get; set; }
        public string RequestId { get; set; }
    }

    public class FastPriceSyncStatus
    {
        public bool Attempted { get; set; }
        public bool Success { get; set; }
        public string Message { get; set; }
        public string ErrorCode { get; set; }
    }
}
