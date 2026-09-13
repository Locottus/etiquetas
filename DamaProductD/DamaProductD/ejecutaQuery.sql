WITH DescuentoPRECIO AS (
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
)

SELECT 
    ItemCode                                            AS [Código Artículo],
    ItemName                                            AS [Descripción],
     COALESCE(NULLIF(LTRIM(RTRIM(CodeBars)), ''), ItemCode)   AS [Código de Barras],

    '1 UN ' + CONVERT(varchar(20), PrecioConImp) + ' HTG'   AS [Precio Unitario con Imp],

    PctDesc3                                             AS [% Desc x3],
    PctDesc6                                             AS [% Desc x6],

    CASE WHEN PrecioX3 IS NULL THEN ' ' 
         ELSE '1 UN ' + CONVERT(varchar(20), PrecioX3) + ' HTG' END AS [Precio Unitario x3 und],

    CASE WHEN TotalX3 IS NULL THEN ' ' 
         ELSE '3 UN ' + CONVERT(varchar(20), TotalX3) + ' HTG' END AS [Total x3 und],

    CASE WHEN PrecioX6 IS NULL THEN ' ' 
         ELSE '1 UN ' + CONVERT(varchar(20), PrecioX6) + ' HTG' END AS [Precio Unitario x6 und],

    CASE WHEN TotalX6 IS NULL THEN ' ' 
         ELSE '6 UN ' + CONVERT(varchar(20), TotalX6) + ' HTG' END AS [Total x6 und]

FROM Calculos
ORDER BY ItemName