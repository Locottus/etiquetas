using System;

namespace DamaProductD
{
    public class FastPriceLoginResponse
    {
        public bool Success { get; set; }
        public FastPriceLoginData Data { get; set; }
        public FastPriceError Error { get; set; }
        public string RequestId { get; set; }
    }

    public class FastPriceLoginData
    {
        public string Token { get; set; }
        public FastPriceUser User { get; set; }
        public FastPriceEmpresa Empresa { get; set; }
        public DateTime FechaAutenticacion { get; set; } = DateTime.Now;

        public bool EsValido => !string.IsNullOrWhiteSpace(Token);
    }

    public class FastPriceUser
    {
        public string Id { get; set; }
        public string Usuario { get; set; }
        public string TipoUsuarioId { get; set; }
        public string TipoUsuarioDescripcion { get; set; }
        public bool? Activo { get; set; }
        public bool? EsAdministrador { get; set; }
        public string EmpresaId { get; set; }
        public string FechaCreacion { get; set; }
        public string FechaInicio { get; set; }
        public string FechaExpiracion { get; set; }
    }

    public class FastPriceEmpresa
    {
        public string Id { get; set; }
        public string Nombre { get; set; }
        public string Direccion { get; set; }
        public string Telefono { get; set; }
        public string PaginaWeb { get; set; }
        public bool? Activo { get; set; }
        public string FechaCreacion { get; set; }
        public string FechaInicio { get; set; }
        public string FechaExpiracion { get; set; }
        public string ZkongStoreId { get; set; }
        public string ExternalStoreId { get; set; }
        public string AgencyId { get; set; }
        public string MerchantId { get; set; }
        public string MerchantName { get; set; }
        public string FechaSincronizacion { get; set; }
    }

    public class FastPriceError
    {
        public string Code { get; set; }
        public string Message { get; set; }
    }
}
