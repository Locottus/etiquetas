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
)

SELECT 
    itm.ItemCode                                        AS [Código Artículo],
    itm.ItemName                                        AS [Descripción],

    -- Indicamos qué lista de precios se está usando
    CASE 
        WHEN ipr2.Price IS NOT NULL AND ipr2.Price > 0 THEN 'Lista 2'
        ELSE 'Lista 1'
    END                                                 AS [Lista Precio Usada],

    -- Origen del descuento
    CASE 
        WHEN art.U_SO1_ARTICULO IS NOT NULL THEN 'Addon Descuento Vol.'
        WHEN itm.QryGroup39 = 'Y'           THEN 'Propiedad 39 (PRECIO)'
        ELSE 'Sin promoción'
    END                                                 AS [Origen Descuento],

    -- Precio base efectivo: Lista 2 si existe, sino Lista 1, siempre con 10% impuesto
    ROUND(COALESCE(NULLIF(ipr2.Price, 0), ipr1.Price) * 1.10, 2)   AS [Precio Unitario con Imp],

    -- % descuentos
    CASE 
        WHEN art.U_SO1_ARTICULO IS NOT NULL THEN es3.U_SO1_PORCENTAJEDESC
        WHEN itm.QryGroup39 = 'Y'           THEN dp.DescX3
        ELSE NULL 
    END                                                 AS [% Desc x3],

    CASE 
        WHEN art.U_SO1_ARTICULO IS NOT NULL THEN es6.U_SO1_PORCENTAJEDESC
        WHEN itm.QryGroup39 = 'Y'           THEN dp.DescX6
        ELSE NULL 
    END                                                 AS [% Desc x6],

    -- Precio unitario x3
    CASE 
        WHEN art.U_SO1_ARTICULO IS NOT NULL AND es3.U_SO1_PORCENTAJEDESC IS NOT NULL
            THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (es3.U_SO1_PORCENTAJEDESC / 100)), 2)
        WHEN itm.QryGroup39 = 'Y'
            THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (dp.DescX3 / 100)), 2)
        ELSE NULL 
    END                                                 AS [Precio Unitario x3 und],

    -- Total x3
    CASE 
        WHEN art.U_SO1_ARTICULO IS NOT NULL AND es3.U_SO1_PORCENTAJEDESC IS NOT NULL
            THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (es3.U_SO1_PORCENTAJEDESC / 100)) * 3, 2)
        WHEN itm.QryGroup39 = 'Y'
            THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (dp.DescX3 / 100)) * 3, 2)
        ELSE NULL 
    END                                                 AS [Total x3 und],

    -- Precio unitario x6
    CASE 
        WHEN art.U_SO1_ARTICULO IS NOT NULL AND es6.U_SO1_PORCENTAJEDESC IS NOT NULL
            THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (es6.U_SO1_PORCENTAJEDESC / 100)), 2)
        WHEN itm.QryGroup39 = 'Y'
            THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (dp.DescX6 / 100)), 2)
        ELSE NULL 
    END                                                 AS [Precio Unitario x6 und],

    -- Total x6
    CASE 
        WHEN art.U_SO1_ARTICULO IS NOT NULL AND es6.U_SO1_PORCENTAJEDESC IS NOT NULL
            THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (es6.U_SO1_PORCENTAJEDESC / 100)) * 6, 2)
        WHEN itm.QryGroup39 = 'Y'
            THEN ROUND(COALESCE(NULLIF(ipr2.Price,0), ipr1.Price) * 1.10 * (1 - (dp.DescX6 / 100)) * 6, 2)
        ELSE NULL 
    END                                                 AS [Total x6 und],

    -- Nombre promoción
    CASE 
        WHEN art.U_SO1_ARTICULO IS NOT NULL THEN promo.Name
        WHEN itm.QryGroup39 = 'Y'           THEN '01 - PRECIO'
        ELSE NULL 
    END                                                 AS [Promoción]

FROM [SBO_KAY_DAMAS].[dbo].OITM itm

CROSS JOIN DescuentoPRECIO dp

-- Lista 1 (respaldo obligatorio)
INNER JOIN [SBO_KAY_DAMAS].[dbo].ITM1 ipr1
    ON ipr1.ItemCode   = itm.ItemCode
    AND ipr1.PriceList = 1

-- Lista 2 (opcional, puede no tener precio)
LEFT JOIN [SBO_KAY_DAMAS].[dbo].ITM1 ipr2
    ON ipr2.ItemCode   = itm.ItemCode
    AND ipr2.PriceList = 2

-- LEFT JOIN addon
LEFT JOIN [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMOARTICULO] art
    ON art.U_SO1_ARTICULO = itm.ItemCode

-- LEFT JOIN cabecera promoción
LEFT JOIN [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMODESVOL] promo
    ON promo.U_SO1_PROMOCION    = art.U_SO1_PROMOCION
    AND promo.U_SO1_PROMOCADENA = art.U_SO1_PROMOCADENA

-- LEFT JOIN escalas tramo 3
LEFT JOIN [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMODESVOLES] es3
    ON es3.U_SO1_PROMOCION    = art.U_SO1_PROMOCION
    AND es3.U_SO1_PROMOCADENA = art.U_SO1_PROMOCADENA
    AND es3.U_SO1_CANTIDAD    = 3

-- LEFT JOIN escalas tramo 6
LEFT JOIN [SBO_KAY_DAMAS].[dbo].[@SO1_01PROMODESVOLES] es6
    ON es6.U_SO1_PROMOCION    = art.U_SO1_PROMOCION
    AND es6.U_SO1_PROMOCADENA = art.U_SO1_PROMOCADENA
    AND es6.U_SO1_CANTIDAD    = 6

WHERE itm.ItemType  = 'I'
  AND itm.frozenFor = 'N'
  AND ipr1.Price    > 0          -- Al menos debe tener precio en lista 1

ORDER BY 
    [Origen Descuento],
    itm.ItemName