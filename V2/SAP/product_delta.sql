/* ============================================================================
   product_delta.sql  -  Deltas de productos/precios SAP B1 -> cola de etiquetas
   ----------------------------------------------------------------------------
   Ejecutar UNA vez (idempotente) en la BD de integración (ej. [fast-price]),
   NO en la BD de compañía SAP. SAP se lee con nombre completo [SBO_KAY_DAMAS].

   Reemplaza el MERGE de product.sql: desactive el job que ejecuta product.sql,
   si ambos corren contra el mismo snapshot se pierden cambios.

   Flujo (lo orquesta DamaProductD.V2 en cada ciclo):
     1. EXEC dbo.usp_Etiquetas_DetectarCambios          -> registra deltas
     2. EXEC dbo.usp_Etiquetas_TomarLote   @LoteId = ?   -> filas a enviar
     3. EXEC dbo.usp_Etiquetas_ConfirmarLote @LoteId = ? -> solo si el envío fue OK
   Requiere SQL Server 2017+.
   ========================================================================== */
SET ANSI_NULLS ON;
SET QUOTED_IDENTIFIER ON;
GO

/* ---------------------------------------------------------------------------
   1. Tablas
   ------------------------------------------------------------------------- */
-- Último estado conocido por artículo (compatible con product.sql: se reutiliza
-- el snapshot existente para que el primer ciclo no genere un volcado completo).
IF OBJECT_ID('dbo.EtiquetasSnapshot') IS NULL
CREATE TABLE dbo.EtiquetasSnapshot (
    ItemCode         NVARCHAR(50) NOT NULL PRIMARY KEY,
    ItemName         NVARCHAR(200),
    CodeBars         NVARCHAR(50),
    PrecioConImp     NVARCHAR(50),
    PctDesc3         DECIMAL(19,6),
    PctDesc6         DECIMAL(19,6),
    PrecioX3         NVARCHAR(50),
    TotalX3          NVARCHAR(50),
    PrecioX6         NVARCHAR(50),
    TotalX6          NVARCHAR(50),
    RowHash          BINARY(32) NOT NULL,
    FechaActualizado DATETIME NOT NULL DEFAULT GETDATE()
);
GO

-- Bitácora de cambios con valor anterior (_Ant) y nuevo.
-- Estado: 0 = pendiente, 1 = tomado en un lote (en envío), 2 = enviado.
IF OBJECT_ID('dbo.EtiquetasDelta') IS NULL
CREATE TABLE dbo.EtiquetasDelta (
    Id               BIGINT IDENTITY(1,1) NOT NULL CONSTRAINT PK_EtiquetasDelta PRIMARY KEY,
    FechaDeteccion   DATETIME2(0)     NOT NULL CONSTRAINT DF_EtiquetasDelta_Fecha DEFAULT SYSDATETIME(),
    Accion           VARCHAR(10)      NOT NULL,   -- INSERT | UPDATE | DELETE
    CamposCambiados  NVARCHAR(400)    NULL,
    ItemCode         NVARCHAR(50)     NOT NULL,
    ItemName_Ant     NVARCHAR(200)    NULL,
    ItemName         NVARCHAR(200)    NULL,
    CodeBars_Ant     NVARCHAR(50)     NULL,
    CodeBars         NVARCHAR(50)     NULL,
    PrecioConImp_Ant NVARCHAR(50)     NULL,
    PrecioConImp     NVARCHAR(50)     NULL,
    PctDesc3_Ant     DECIMAL(19,6)    NULL,
    PctDesc3         DECIMAL(19,6)    NULL,
    PctDesc6_Ant     DECIMAL(19,6)    NULL,
    PctDesc6         DECIMAL(19,6)    NULL,
    PrecioX3_Ant     NVARCHAR(50)     NULL,
    PrecioX3         NVARCHAR(50)     NULL,
    TotalX3_Ant      NVARCHAR(50)     NULL,
    TotalX3          NVARCHAR(50)     NULL,
    PrecioX6_Ant     NVARCHAR(50)     NULL,
    PrecioX6         NVARCHAR(50)     NULL,
    TotalX6_Ant      NVARCHAR(50)     NULL,
    TotalX6          NVARCHAR(50)     NULL,
    Estado           TINYINT          NOT NULL CONSTRAINT DF_EtiquetasDelta_Estado DEFAULT 0,
    LoteId           UNIQUEIDENTIFIER NULL,
    Intentos         INT              NOT NULL CONSTRAINT DF_EtiquetasDelta_Intentos DEFAULT 0,
    FechaEnvio       DATETIME2(0)     NULL
);
GO

IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_EtiquetasDelta_Estado' AND object_id = OBJECT_ID('dbo.EtiquetasDelta'))
    CREATE INDEX IX_EtiquetasDelta_Estado ON dbo.EtiquetasDelta (Estado) INCLUDE (ItemCode, LoteId);
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_EtiquetasDelta_Lote' AND object_id = OBJECT_ID('dbo.EtiquetasDelta'))
    CREATE INDEX IX_EtiquetasDelta_Lote ON dbo.EtiquetasDelta (LoteId) INCLUDE (ItemCode) WHERE LoteId IS NOT NULL;
IF NOT EXISTS (SELECT 1 FROM sys.indexes WHERE name = 'IX_EtiquetasDelta_Fecha' AND object_id = OBJECT_ID('dbo.EtiquetasDelta'))
    CREATE INDEX IX_EtiquetasDelta_Fecha ON dbo.EtiquetasDelta (FechaDeteccion) INCLUDE (Accion, ItemCode, CamposCambiados);
GO

-- Migración única: lo que quedó pendiente en la cola antigua pasa a la nueva.
IF OBJECT_ID('dbo.EtiquetasCambios') IS NOT NULL
   AND NOT EXISTS (SELECT 1 FROM dbo.EtiquetasDelta)
INSERT INTO dbo.EtiquetasDelta
    (FechaDeteccion, Accion, CamposCambiados, ItemCode, ItemName, CodeBars, PrecioConImp,
     PctDesc3, PctDesc6, PrecioX3, TotalX3, PrecioX6, TotalX6)
SELECT ISNULL(c.FechaDeteccion, GETDATE()), c.Accion, N'migrado_de_EtiquetasCambios', c.ItemCode,
       c.ItemName, c.CodeBars, c.PrecioConImp, c.PctDesc3, c.PctDesc6,
       c.PrecioX3, c.TotalX3, c.PrecioX6, c.TotalX6
FROM dbo.EtiquetasCambios c
WHERE c.Enviado = 0
  AND c.ItemCode IS NOT NULL;
GO

/* ---------------------------------------------------------------------------
   2. Detección de cambios
   ------------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.usp_Etiquetas_DetectarCambios
    @MaxPctBajas DECIMAL(5,2) = 20,   -- aborta si desaparece más de este % del catálogo
    @Forzar      BIT          = 0
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    CREATE TABLE #Actual (
        ItemCode     NVARCHAR(50)  COLLATE DATABASE_DEFAULT NOT NULL PRIMARY KEY,
        ItemName     NVARCHAR(200) COLLATE DATABASE_DEFAULT NULL,
        CodeBars     NVARCHAR(50)  COLLATE DATABASE_DEFAULT NULL,
        PrecioConImp NVARCHAR(50)  COLLATE DATABASE_DEFAULT NULL,
        PctDesc3     DECIMAL(19,6) NULL,
        PctDesc6     DECIMAL(19,6) NULL,
        PrecioX3     NVARCHAR(50)  COLLATE DATABASE_DEFAULT NULL,
        TotalX3      NVARCHAR(50)  COLLATE DATABASE_DEFAULT NULL,
        PrecioX6     NVARCHAR(50)  COLLATE DATABASE_DEFAULT NULL,
        TotalX6      NVARCHAR(50)  COLLATE DATABASE_DEFAULT NULL
    );

    /* Mismos cálculos y formato que product.sql (para no marcar todo como cambiado),
       con dos correcciones:
       - El descuento general (promo 1) va por LEFT JOIN: si no existe ya no vacía
         el resultado (antes el CROSS JOIN vaciaba y el MERGE borraba todo el snapshot).
       - Un artículo en varias promociones se reduce a una fila (antes rompía el MERGE). */
    ;WITH Calculos AS (
        SELECT
            itm.ItemCode,
            itm.ItemName,
            itm.CodeBars,
            es3.U_SO1_PORCENTAJEDESC AS PctDesc3,
            es6.U_SO1_PORCENTAJEDESC AS PctDesc6,

            ROUND(COALESCE(NULLIF(ipr2.Price, 0), ipr1.Price) * 1.10, 2) AS PrecioConImp,

            CASE
                WHEN art.U_SO1_ARTICULO IS NOT NULL AND es3.U_SO1_PORCENTAJEDESC IS NOT NULL
                    THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (es3.U_SO1_PORCENTAJEDESC / 100)), 2)
                WHEN itm.QryGroup39 = 'Y'
                    THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (dp.DescX3 / 100)), 2)
            END AS PrecioX3,

            CASE
                WHEN art.U_SO1_ARTICULO IS NOT NULL AND es3.U_SO1_PORCENTAJEDESC IS NOT NULL
                    THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (es3.U_SO1_PORCENTAJEDESC / 100)) * 3, 2)
                WHEN itm.QryGroup39 = 'Y'
                    THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (dp.DescX3 / 100)) * 3, 2)
            END AS TotalX3,

            CASE
                WHEN art.U_SO1_ARTICULO IS NOT NULL AND es6.U_SO1_PORCENTAJEDESC IS NOT NULL
                    THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (es6.U_SO1_PORCENTAJEDESC / 100)), 2)
                WHEN itm.QryGroup39 = 'Y'
                    THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (dp.DescX6 / 100)), 2)
            END AS PrecioX6,

            CASE
                WHEN art.U_SO1_ARTICULO IS NOT NULL AND es6.U_SO1_PORCENTAJEDESC IS NOT NULL
                    THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (es6.U_SO1_PORCENTAJEDESC / 100)) * 6, 2)
                WHEN itm.QryGroup39 = 'Y'
                    THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (dp.DescX6 / 100)) * 6, 2)
            END AS TotalX6,

            ROW_NUMBER() OVER (
                PARTITION BY itm.ItemCode
                ORDER BY es3.U_SO1_PORCENTAJEDESC DESC, es6.U_SO1_PORCENTAJEDESC DESC, art.U_SO1_PROMOCION
            ) AS rn

        FROM [SBO_KAY_DAMAS].[dbo].OITM itm

        INNER JOIN [SBO_KAY_DAMAS].[dbo].ITM1 ipr1
            ON ipr1.ItemCode   = itm.ItemCode
            AND ipr1.PriceList = 1

        LEFT JOIN [SBO_KAY_DAMAS].[dbo].ITM1 ipr2
            ON ipr2.ItemCode   = itm.ItemCode
            AND ipr2.PriceList = 2

        LEFT JOIN (
            SELECT TOP (1)
                g3.U_SO1_PORCENTAJEDESC AS DescX3,
                g6.U_SO1_PORCENTAJEDESC AS DescX6
            FROM [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMODESVOLES] g3
            INNER JOIN [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMODESVOLES] g6
                ON g6.U_SO1_PROMOCION    = g3.U_SO1_PROMOCION
                AND g6.U_SO1_PROMOCADENA = g3.U_SO1_PROMOCADENA
                AND g6.U_SO1_CANTIDAD    = 6
            WHERE g3.U_SO1_PROMOCION = 1
              AND g3.U_SO1_CANTIDAD  = 3
            ORDER BY g3.U_SO1_PROMOCADENA
        ) dp ON 1 = 1

        LEFT JOIN [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMOARTICULO] art
            ON art.U_SO1_ARTICULO = itm.ItemCode

        LEFT JOIN [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMODESVOLES] es3
            ON es3.U_SO1_PROMOCION    = art.U_SO1_PROMOCION
            AND es3.U_SO1_PROMOCADENA = art.U_SO1_PROMOCADENA
            AND es3.U_SO1_CANTIDAD    = 3

        LEFT JOIN [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMODESVOLES] es6
            ON es6.U_SO1_PROMOCION    = art.U_SO1_PROMOCION
            AND es6.U_SO1_PROMOCADENA = art.U_SO1_PROMOCADENA
            AND es6.U_SO1_CANTIDAD    = 6

        WHERE itm.ItemType  = 'I'
          AND itm.frozenFor = 'N'
          AND ipr1.Price    > 0
    )
    INSERT INTO #Actual (ItemCode, ItemName, CodeBars, PrecioConImp, PctDesc3, PctDesc6,
                         PrecioX3, TotalX3, PrecioX6, TotalX6)
    SELECT
        c.ItemCode COLLATE DATABASE_DEFAULT,
        c.ItemName COLLATE DATABASE_DEFAULT,
        COALESCE(NULLIF(LTRIM(RTRIM(c.CodeBars)), ''), c.ItemCode) COLLATE DATABASE_DEFAULT,
        '1 UN ' + CONVERT(varchar(20), c.PrecioConImp) + ' HTG',
        c.PctDesc3,
        c.PctDesc6,
        CASE WHEN c.PrecioX3 IS NULL THEN ' ' ELSE '1 UN ' + CONVERT(varchar(20), c.PrecioX3) + ' HTG' END,
        CASE WHEN c.TotalX3  IS NULL THEN ' ' ELSE '3 UN ' + CONVERT(varchar(20), c.TotalX3)  + ' HTG' END,
        CASE WHEN c.PrecioX6 IS NULL THEN ' ' ELSE '1 UN ' + CONVERT(varchar(20), c.PrecioX6) + ' HTG' END,
        CASE WHEN c.TotalX6  IS NULL THEN ' ' ELSE '6 UN ' + CONVERT(varchar(20), c.TotalX6)  + ' HTG' END
    FROM Calculos c
    WHERE c.rn = 1;

    DECLARE @Actuales   INT = (SELECT COUNT(*) FROM #Actual);
    DECLARE @EnSnapshot INT = (SELECT COUNT(*) FROM dbo.EtiquetasSnapshot);
    DECLARE @Bajas      INT = (SELECT COUNT(*) FROM dbo.EtiquetasSnapshot s
                               WHERE NOT EXISTS (SELECT 1 FROM #Actual a WHERE a.ItemCode = s.ItemCode));

    IF @Forzar = 0 AND @EnSnapshot > 0
       AND (@Actuales = 0 OR @Bajas * 100.0 / @EnSnapshot > @MaxPctBajas)
    BEGIN
        DECLARE @Msg NVARCHAR(400) = CONCAT(
            N'Detección abortada: SAP devolvió ', @Actuales, N' artículos y desaparecerían ', @Bajas,
            N' de ', @EnSnapshot, N'. Revise SAP o ejecute con @Forzar = 1.');
        THROW 50001, @Msg, 1;
    END;

    CREATE TABLE #Aplicar (ItemCode NVARCHAR(50) COLLATE DATABASE_DEFAULT NOT NULL PRIMARY KEY, Accion VARCHAR(10) NOT NULL);

    BEGIN TRANSACTION;

    DECLARE @Lock INT;
    EXEC @Lock = sp_getapplock @Resource = N'Etiquetas_Delta', @LockMode = N'Exclusive',
                               @LockOwner = N'Transaction', @LockTimeout = 60000;
    IF @Lock < 0 THROW 50002, N'Otro proceso está detectando o tomando cambios de etiquetas.', 1;

    -- Altas y modificaciones (comparación binaria y NULL-safe por campo).
    INSERT INTO dbo.EtiquetasDelta
        (Accion, CamposCambiados, ItemCode,
         ItemName_Ant, ItemName, CodeBars_Ant, CodeBars, PrecioConImp_Ant, PrecioConImp,
         PctDesc3_Ant, PctDesc3, PctDesc6_Ant, PctDesc6,
         PrecioX3_Ant, PrecioX3, TotalX3_Ant, TotalX3, PrecioX6_Ant, PrecioX6, TotalX6_Ant, TotalX6)
    OUTPUT inserted.ItemCode, inserted.Accion INTO #Aplicar (ItemCode, Accion)
    SELECT
        CASE WHEN s.ItemCode IS NULL THEN 'INSERT' ELSE 'UPDATE' END,
        CASE WHEN s.ItemCode IS NULL THEN NULL ELSE f.Campos END,
        a.ItemCode,
        s.ItemName, a.ItemName, s.CodeBars, a.CodeBars, s.PrecioConImp, a.PrecioConImp,
        s.PctDesc3, a.PctDesc3, s.PctDesc6, a.PctDesc6,
        s.PrecioX3, a.PrecioX3, s.TotalX3, a.TotalX3, s.PrecioX6, a.PrecioX6, s.TotalX6, a.TotalX6
    FROM #Actual a
    LEFT JOIN dbo.EtiquetasSnapshot s ON s.ItemCode = a.ItemCode
    CROSS APPLY (SELECT CONCAT_WS(',',
        CASE WHEN EXISTS (SELECT a.ItemName     COLLATE Latin1_General_BIN2 EXCEPT SELECT s.ItemName     COLLATE Latin1_General_BIN2) THEN 'ItemName' END,
        CASE WHEN EXISTS (SELECT a.CodeBars     COLLATE Latin1_General_BIN2 EXCEPT SELECT s.CodeBars     COLLATE Latin1_General_BIN2) THEN 'CodeBars' END,
        CASE WHEN EXISTS (SELECT a.PrecioConImp COLLATE Latin1_General_BIN2 EXCEPT SELECT s.PrecioConImp COLLATE Latin1_General_BIN2) THEN 'PrecioConImp' END,
        CASE WHEN EXISTS (SELECT a.PctDesc3 EXCEPT SELECT s.PctDesc3) THEN 'PctDesc3' END,
        CASE WHEN EXISTS (SELECT a.PctDesc6 EXCEPT SELECT s.PctDesc6) THEN 'PctDesc6' END,
        CASE WHEN EXISTS (SELECT a.PrecioX3 COLLATE Latin1_General_BIN2 EXCEPT SELECT s.PrecioX3 COLLATE Latin1_General_BIN2) THEN 'PrecioX3' END,
        CASE WHEN EXISTS (SELECT a.TotalX3  COLLATE Latin1_General_BIN2 EXCEPT SELECT s.TotalX3  COLLATE Latin1_General_BIN2) THEN 'TotalX3' END,
        CASE WHEN EXISTS (SELECT a.PrecioX6 COLLATE Latin1_General_BIN2 EXCEPT SELECT s.PrecioX6 COLLATE Latin1_General_BIN2) THEN 'PrecioX6' END,
        CASE WHEN EXISTS (SELECT a.TotalX6  COLLATE Latin1_General_BIN2 EXCEPT SELECT s.TotalX6  COLLATE Latin1_General_BIN2) THEN 'TotalX6' END
    ) AS Campos) f
    WHERE s.ItemCode IS NULL OR f.Campos <> '';

    -- Bajas (artículo congelado, sin precio en lista 1, eliminado o cambiado de tipo).
    INSERT INTO dbo.EtiquetasDelta
        (Accion, CamposCambiados, ItemCode,
         ItemName_Ant, CodeBars_Ant, PrecioConImp_Ant, PctDesc3_Ant, PctDesc6_Ant,
         PrecioX3_Ant, TotalX3_Ant, PrecioX6_Ant, TotalX6_Ant)
    SELECT 'DELETE', NULL, s.ItemCode,
           s.ItemName, s.CodeBars, s.PrecioConImp, s.PctDesc3, s.PctDesc6,
           s.PrecioX3, s.TotalX3, s.PrecioX6, s.TotalX6
    FROM dbo.EtiquetasSnapshot s
    WHERE NOT EXISTS (SELECT 1 FROM #Actual a WHERE a.ItemCode = s.ItemCode);

    DELETE s
    FROM dbo.EtiquetasSnapshot s
    WHERE NOT EXISTS (SELECT 1 FROM #Actual a WHERE a.ItemCode = s.ItemCode);

    UPDATE s SET
        ItemName         = a.ItemName,
        CodeBars         = a.CodeBars,
        PrecioConImp     = a.PrecioConImp,
        PctDesc3         = a.PctDesc3,
        PctDesc6         = a.PctDesc6,
        PrecioX3         = a.PrecioX3,
        TotalX3          = a.TotalX3,
        PrecioX6         = a.PrecioX6,
        TotalX6          = a.TotalX6,
        RowHash          = HASHBYTES('SHA2_256', CONCAT_WS('|', a.ItemName, a.CodeBars, a.PrecioConImp,
                               a.PctDesc3, a.PctDesc6, a.PrecioX3, a.TotalX3, a.PrecioX6, a.TotalX6)),
        FechaActualizado = GETDATE()
    FROM dbo.EtiquetasSnapshot s
    INNER JOIN #Aplicar p ON p.ItemCode = s.ItemCode AND p.Accion = 'UPDATE'
    INNER JOIN #Actual a  ON a.ItemCode = s.ItemCode;

    INSERT INTO dbo.EtiquetasSnapshot
        (ItemCode, ItemName, CodeBars, PrecioConImp, PctDesc3, PctDesc6,
         PrecioX3, TotalX3, PrecioX6, TotalX6, RowHash, FechaActualizado)
    SELECT a.ItemCode, a.ItemName, a.CodeBars, a.PrecioConImp, a.PctDesc3, a.PctDesc6,
           a.PrecioX3, a.TotalX3, a.PrecioX6, a.TotalX6,
           HASHBYTES('SHA2_256', CONCAT_WS('|', a.ItemName, a.CodeBars, a.PrecioConImp,
               a.PctDesc3, a.PctDesc6, a.PrecioX3, a.TotalX3, a.PrecioX6, a.TotalX6)),
           GETDATE()
    FROM #Actual a
    INNER JOIN #Aplicar p ON p.ItemCode = a.ItemCode AND p.Accion = 'INSERT';

    COMMIT TRANSACTION;
END;
GO

/* ---------------------------------------------------------------------------
   3. Tomar lote pendiente
   Reclama todo lo pendiente (0) y lo que quedó en envío (1) de un ciclo fallido,
   y devuelve el estado ACTUAL de cada artículo una sola vez (sin duplicados).
   Las bajas quedan registradas pero no se envían (no hay producto que publicar).
   Los alias se normalizan en ProductMapper (sin acentos ni espacios).
   ------------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.usp_Etiquetas_TomarLote
    @LoteId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT ON;
    SET XACT_ABORT ON;

    IF @LoteId IS NULL THROW 50003, N'@LoteId es obligatorio.', 1;

    BEGIN TRANSACTION;

    DECLARE @Lock INT;
    EXEC @Lock = sp_getapplock @Resource = N'Etiquetas_Delta', @LockMode = N'Exclusive',
                               @LockOwner = N'Transaction', @LockTimeout = 60000;
    IF @Lock < 0 THROW 50002, N'Otro proceso está detectando o tomando cambios de etiquetas.', 1;

    UPDATE dbo.EtiquetasDelta
    SET Estado = 1, LoteId = @LoteId, Intentos = Intentos + 1
    WHERE Estado IN (0, 1);

    COMMIT TRANSACTION;

    SELECT
        s.ItemCode     AS [Codigo Articulo],
        s.ItemName     AS [Descripcion],
        s.CodeBars     AS [Codigo de Barras],
        s.PrecioConImp AS [Precio Unitario con Imp],
        s.PctDesc3     AS [% Desc x3],
        s.PctDesc6     AS [% Desc x6],
        s.PrecioX3     AS [Precio Unitario x3 und],
        s.TotalX3      AS [Total x3 und],
        s.PrecioX6     AS [Precio Unitario x6 und],
        s.TotalX6      AS [Total x6 und]
    FROM dbo.EtiquetasSnapshot s
    WHERE EXISTS (SELECT 1 FROM dbo.EtiquetasDelta d WHERE d.LoteId = @LoteId AND d.ItemCode = s.ItemCode)
    ORDER BY s.ItemCode;
END;
GO

/* ---------------------------------------------------------------------------
   4. Confirmar lote (solo filas de ESTE lote: lo detectado mientras se enviaba
      queda pendiente para el siguiente ciclo).
   ------------------------------------------------------------------------- */
CREATE OR ALTER PROCEDURE dbo.usp_Etiquetas_ConfirmarLote
    @LoteId UNIQUEIDENTIFIER
AS
BEGIN
    SET NOCOUNT OFF;

    UPDATE dbo.EtiquetasDelta
    SET Estado = 2, FechaEnvio = SYSDATETIME()
    WHERE LoteId = @LoteId
      AND Estado = 1;
END;
GO

/* ---------------------------------------------------------------------------
   Consultas de apoyo
   ---------------------------------------------------------------------------
   -- Qué cambió hoy (precio y/o producto), con valor anterior y nuevo:
   SELECT FechaDeteccion, Accion, ItemCode, CamposCambiados,
          ItemName_Ant, ItemName, PrecioConImp_Ant, PrecioConImp,
          PrecioX3_Ant, PrecioX3, PrecioX6_Ant, PrecioX6, Estado, FechaEnvio
   FROM dbo.EtiquetasDelta
   WHERE FechaDeteccion >= CAST(GETDATE() AS date)
   ORDER BY Id;

   -- Solo cambios de precio de hoy:
   SELECT * FROM dbo.EtiquetasDelta
   WHERE FechaDeteccion >= CAST(GETDATE() AS date)
     AND (CamposCambiados LIKE '%Precio%' OR CamposCambiados LIKE '%Total%' OR CamposCambiados LIKE '%PctDesc%');

   -- Resumen por día:
   SELECT CAST(FechaDeteccion AS date) AS Dia, Accion, COUNT(*) AS Cantidad
   FROM dbo.EtiquetasDelta GROUP BY CAST(FechaDeteccion AS date), Accion ORDER BY Dia DESC;

   -- Pendientes / en envío:
   SELECT Estado, COUNT(*) FROM dbo.EtiquetasDelta WHERE Estado < 2 GROUP BY Estado;

   -- Depuración de historial enviado (> 180 días):
   DELETE FROM dbo.EtiquetasDelta WHERE Estado = 2 AND FechaEnvio < DATEADD(DAY, -180, SYSDATETIME());
   ------------------------------------------------------------------------- */
