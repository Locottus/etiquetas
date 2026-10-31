--V1: Initial version of the product SQL script

/* ============================================================
   PASO 0 (ejecutar UNA sola vez): crear tablas
   ============================================================ */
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

IF OBJECT_ID('dbo.EtiquetasCambios') IS NULL
CREATE TABLE dbo.EtiquetasCambios (
    Id               INT IDENTITY PRIMARY KEY,
    Accion           VARCHAR(10),
    ItemCode         NVARCHAR(50),
    ItemName         NVARCHAR(200),
    CodeBars         NVARCHAR(50),
    PrecioConImp     NVARCHAR(50),
    PctDesc3         DECIMAL(19,6),
    PctDesc6         DECIMAL(19,6),
    PrecioX3         NVARCHAR(50),
    TotalX3          NVARCHAR(50),
    PrecioX6         NVARCHAR(50),
    TotalX6          NVARCHAR(50),
    FechaDeteccion   DATETIME DEFAULT GETDATE(),
    Enviado          BIT DEFAULT 0
);
GO

/* ============================================================
   PROCESO (ejecutar en cada corrida / SQL Agent Job)
   Nota: correr en el contexto de la BD donde estén las tablas
   Etiquetas*. Los objetos SAP se referencian con nombre completo.
   ============================================================ */
;WITH DescuentoPRECIO AS (
    SELECT 
        es3.U_SO1_PORCENTAJEDESC AS DescX3,
        es6.U_SO1_PORCENTAJEDESC AS DescX6
    FROM [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMODESVOLES] es3
    INNER JOIN [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMODESVOLES] es6
        ON es6.U_SO1_PROMOCION    = es3.U_SO1_PROMOCION
        AND es6.U_SO1_PROMOCADENA = es3.U_SO1_PROMOCADENA
        AND es6.U_SO1_CANTIDAD    = 6
    WHERE es3.U_SO1_PROMOCION = 1
      AND es3.U_SO1_CANTIDAD  = 3
),

Calculos AS (
    SELECT 
        itm.ItemCode,
        itm.ItemName,
        itm.CodeBars,
        itm.QryGroup39,
        art.U_SO1_ARTICULO,
        es3.U_SO1_PORCENTAJEDESC AS PctDesc3,
        es6.U_SO1_PORCENTAJEDESC AS PctDesc6,
        dp.DescX3,
        dp.DescX6,

        ROUND(COALESCE(NULLIF(ipr2.Price, 0), ipr1.Price) * 1.10, 2) AS PrecioConImp,

        CASE 
            WHEN art.U_SO1_ARTICULO IS NOT NULL AND es3.U_SO1_PORCENTAJEDESC IS NOT NULL
                THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (es3.U_SO1_PORCENTAJEDESC / 100)), 2)
            WHEN itm.QryGroup39 = 'Y'
                THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (dp.DescX3 / 100)), 2)
            ELSE NULL 
        END AS PrecioX3,

        CASE 
            WHEN art.U_SO1_ARTICULO IS NOT NULL AND es3.U_SO1_PORCENTAJEDESC IS NOT NULL
                THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (es3.U_SO1_PORCENTAJEDESC / 100)) * 3, 2)
            WHEN itm.QryGroup39 = 'Y'
                THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (dp.DescX3 / 100)) * 3, 2)
            ELSE NULL 
        END AS TotalX3,

        CASE 
            WHEN art.U_SO1_ARTICULO IS NOT NULL AND es6.U_SO1_PORCENTAJEDESC IS NOT NULL
                THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (es6.U_SO1_PORCENTAJEDESC / 100)), 2)
            WHEN itm.QryGroup39 = 'Y'
                THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (dp.DescX6 / 100)), 2)
            ELSE NULL 
        END AS PrecioX6,

        CASE 
            WHEN art.U_SO1_ARTICULO IS NOT NULL AND es6.U_SO1_PORCENTAJEDESC IS NOT NULL
                THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (es6.U_SO1_PORCENTAJEDESC / 100)) * 6, 2)
            WHEN itm.QryGroup39 = 'Y'
                THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (dp.DescX6 / 100)) * 6, 2)
            ELSE NULL 
        END AS TotalX6

    FROM [SBO_KAY_DAMAS].[dbo].OITM itm
    CROSS JOIN DescuentoPRECIO dp

    INNER JOIN [SBO_KAY_DAMAS].[dbo].ITM1 ipr1
        ON ipr1.ItemCode   = itm.ItemCode
        AND ipr1.PriceList = 1

    LEFT JOIN [SBO_KAY_DAMAS].[dbo].ITM1 ipr2
        ON ipr2.ItemCode   = itm.ItemCode
        AND ipr2.PriceList = 2

    LEFT JOIN [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMOARTICULO] art
        ON art.U_SO1_ARTICULO = itm.ItemCode

    LEFT JOIN [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMODESVOL] promo
        ON promo.U_SO1_PROMOCION    = art.U_SO1_PROMOCION
        AND promo.U_SO1_PROMOCADENA = art.U_SO1_PROMOCADENA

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
),

ResultadoActual AS (
    SELECT
        c.ItemCode COLLATE DATABASE_DEFAULT                              AS ItemCode,
        c.ItemName COLLATE DATABASE_DEFAULT                              AS ItemName,
        COALESCE(NULLIF(LTRIM(RTRIM(c.CodeBars)), ''), c.ItemCode) COLLATE DATABASE_DEFAULT AS CodeBars,
        '1 UN ' + CONVERT(varchar(20), c.PrecioConImp) + ' HTG'          AS PrecioConImp,
        c.PctDesc3,
        c.PctDesc6,
        CASE WHEN c.PrecioX3 IS NULL THEN ' ' ELSE '1 UN ' + CONVERT(varchar(20), c.PrecioX3) + ' HTG' END AS PrecioX3,
        CASE WHEN c.TotalX3  IS NULL THEN ' ' ELSE '3 UN ' + CONVERT(varchar(20), c.TotalX3)  + ' HTG' END AS TotalX3,
        CASE WHEN c.PrecioX6 IS NULL THEN ' ' ELSE '1 UN ' + CONVERT(varchar(20), c.PrecioX6) + ' HTG' END AS PrecioX6,
        CASE WHEN c.TotalX6  IS NULL THEN ' ' ELSE '6 UN ' + CONVERT(varchar(20), c.TotalX6)  + ' HTG' END AS TotalX6
    FROM Calculos c
),

ResultadoConHash AS (
    SELECT *,
        HASHBYTES('SHA2_256',
            CONCAT_WS('|',
                ItemName, CodeBars, PrecioConImp,
                PctDesc3, PctDesc6,
                PrecioX3, TotalX3, PrecioX6, TotalX6
            )
        ) AS RowHash
    FROM ResultadoActual
)

MERGE dbo.EtiquetasSnapshot AS destino
USING ResultadoConHash AS origen
    ON destino.ItemCode = origen.ItemCode

WHEN MATCHED AND destino.RowHash <> origen.RowHash THEN
    UPDATE SET
        ItemName = origen.ItemName,
        CodeBars = origen.CodeBars,
        PrecioConImp = origen.PrecioConImp,
        PctDesc3 = origen.PctDesc3,
        PctDesc6 = origen.PctDesc6,
        PrecioX3 = origen.PrecioX3,
        TotalX3 = origen.TotalX3,
        PrecioX6 = origen.PrecioX6,
        TotalX6 = origen.TotalX6,
        RowHash = origen.RowHash,
        FechaActualizado = GETDATE()

WHEN NOT MATCHED BY TARGET THEN
    INSERT (ItemCode, ItemName, CodeBars, PrecioConImp, PctDesc3, PctDesc6,
            PrecioX3, TotalX3, PrecioX6, TotalX6, RowHash, FechaActualizado)
    VALUES (origen.ItemCode, origen.ItemName, origen.CodeBars, origen.PrecioConImp,
            origen.PctDesc3, origen.PctDesc6, origen.PrecioX3, origen.TotalX3,
            origen.PrecioX6, origen.TotalX6, origen.RowHash, GETDATE())

WHEN NOT MATCHED BY SOURCE THEN
    DELETE

OUTPUT
    $action                                        AS Accion,
    COALESCE(inserted.ItemCode, deleted.ItemCode)  AS ItemCode,
    inserted.ItemName, inserted.CodeBars, inserted.PrecioConImp,
    inserted.PctDesc3, inserted.PctDesc6,
    inserted.PrecioX3, inserted.TotalX3, inserted.PrecioX6, inserted.TotalX6
INTO dbo.EtiquetasCambios
    (Accion, ItemCode, ItemName, CodeBars, PrecioConImp,
     PctDesc3, PctDesc6, PrecioX3, TotalX3, PrecioX6, TotalX6);
GO

/* Consultar lo pendiente de enviar a la interfaz:
   SELECT * FROM dbo.EtiquetasCambios WHERE Enviado = 0;
   Tras confirmar el envío:
   UPDATE dbo.EtiquetasCambios SET Enviado = 1 WHERE Enviado = 0;
*/
