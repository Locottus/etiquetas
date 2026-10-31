/* Scenario tests for product_delta.sql. Run in [fast-price] after:
   01_mock_sap.sql -> ../product.sql (legacy snapshot) -> ../product_delta.sql */
SET NOCOUNT ON;
SET XACT_ABORT ON;
GO
CREATE PROCEDURE #Assert @Condition BIT, @Name NVARCHAR(200)
AS
BEGIN
    IF ISNULL(@Condition, 0) = 0 BEGIN DECLARE @m NVARCHAR(300) = N'FAIL ' + @Name; THROW 50100, @m, 1; END;
    RAISERROR(N'OK   %s', 0, 1, @Name) WITH NOWAIT;
END;
GO
DECLARE @c BIT;

-- T1: pending rows of the legacy queue were migrated (A006 is frozen, never in the snapshot).
SET @c = IIF((SELECT COUNT(*) FROM dbo.EtiquetasDelta WHERE CamposCambiados = N'migrado_de_EtiquetasCambios') = 5, 1, 0);
EXEC #Assert @c, N'T1 migra 5 pendientes de EtiquetasCambios';

-- T2: first batch returns each item once and confirmation closes only that batch.
DECLARE @L1 UNIQUEIDENTIFIER = NEWID();
CREATE TABLE #Lote ([Codigo Articulo] NVARCHAR(50), [Descripcion] NVARCHAR(200), [Codigo de Barras] NVARCHAR(50),
    [Precio Unitario con Imp] NVARCHAR(50), [% Desc x3] DECIMAL(19,6), [% Desc x6] DECIMAL(19,6),
    [Precio Unitario x3 und] NVARCHAR(50), [Total x3 und] NVARCHAR(50), [Precio Unitario x6 und] NVARCHAR(50), [Total x6 und] NVARCHAR(50));
INSERT #Lote EXEC dbo.usp_Etiquetas_TomarLote @LoteId = @L1;
SET @c = IIF((SELECT COUNT(*) FROM #Lote) = 5 AND (SELECT COUNT(DISTINCT [Codigo Articulo]) FROM #Lote) = 5, 1, 0);
EXEC #Assert @c, N'T2 TomarLote devuelve 5 articulos sin duplicados';
EXEC dbo.usp_Etiquetas_ConfirmarLote @LoteId = @L1;
SET @c = IIF(NOT EXISTS (SELECT 1 FROM dbo.EtiquetasDelta WHERE Estado <> 2), 1, 0);
EXEC #Assert @c, N'T2 ConfirmarLote marca enviado';

-- T3: same SAP data as the legacy snapshot -> no delta (format compatibility, no full dump).
EXEC dbo.usp_Etiquetas_DetectarCambios;
SET @c = IIF((SELECT COUNT(*) FROM dbo.EtiquetasDelta) = 5, 1, 0);
EXEC #Assert @c, N'T3 sin cambios en SAP no genera deltas sobre snapshot legado';

-- T4: price change.
UPDATE SBO_KAY_DAMAS.dbo.ITM1 SET Price = 110 WHERE ItemCode = N'A001' AND PriceList = 1;
EXEC dbo.usp_Etiquetas_DetectarCambios;
SET @c = IIF(EXISTS (SELECT 1 FROM dbo.EtiquetasDelta WHERE ItemCode = N'A001' AND Accion = 'UPDATE'
    AND CamposCambiados = N'PrecioConImp' AND PrecioConImp_Ant LIKE N'1 UN 110.0%' AND PrecioConImp LIKE N'1 UN 121.0%' AND Estado = 0), 1, 0);
EXEC #Assert @c, N'T4 cambio de precio con valor anterior y nuevo';

-- T5: general promotion change only affects QryGroup39 items.
UPDATE SBO_KAY_DAMAS.dbo.[@SO1_01PROMODESVOLES] SET U_SO1_PORCENTAJEDESC = 7 WHERE U_SO1_PROMOCION = 1 AND U_SO1_CANTIDAD = 3;
EXEC dbo.usp_Etiquetas_DetectarCambios;
SET @c = IIF((SELECT COUNT(*) FROM dbo.EtiquetasDelta WHERE Estado = 0 AND Accion = 'UPDATE' AND CamposCambiados LIKE N'%PrecioX3%') = 1
    AND EXISTS (SELECT 1 FROM dbo.EtiquetasDelta WHERE ItemCode = N'A003' AND CamposCambiados = N'PrecioX3,TotalX3'), 1, 0);
EXEC #Assert @c, N'T5 promo general solo afecta articulos QryGroup39';

-- T6: item in two promotions -> one row, best discount, no MERGE-style failure.
INSERT SBO_KAY_DAMAS.dbo.[@SO1_01PROMOARTICULO] VALUES (N'A004', 7, N'P7');
EXEC dbo.usp_Etiquetas_DetectarCambios;
SET @c = IIF((SELECT PctDesc3 FROM dbo.EtiquetasSnapshot WHERE ItemCode = N'A004') = 15
    AND EXISTS (SELECT 1 FROM dbo.EtiquetasDelta WHERE ItemCode = N'A004' AND PctDesc3_Ant = 10 AND PctDesc3 = 15), 1, 0);
EXEC #Assert @c, N'T6 articulo en dos promociones se reduce a una fila';

-- T7: new item and removed (frozen) item.
INSERT SBO_KAY_DAMAS.dbo.OITM (ItemCode, ItemName, CodeBars) VALUES (N'A007', N'Sal 1kg', N'7501000000073');
INSERT SBO_KAY_DAMAS.dbo.ITM1 VALUES (N'A007', 1, 15);
UPDATE SBO_KAY_DAMAS.dbo.OITM SET frozenFor = 'Y' WHERE ItemCode = N'A002';
EXEC dbo.usp_Etiquetas_DetectarCambios;
SET @c = IIF(EXISTS (SELECT 1 FROM dbo.EtiquetasDelta WHERE ItemCode = N'A007' AND Accion = 'INSERT' AND CodeBars = N'7501000000073')
    AND EXISTS (SELECT 1 FROM dbo.EtiquetasDelta WHERE ItemCode = N'A002' AND Accion = 'DELETE' AND ItemName_Ant = N'Frijol 1kg')
    AND NOT EXISTS (SELECT 1 FROM dbo.EtiquetasSnapshot WHERE ItemCode = N'A002'), 1, 0);
EXEC #Assert @c, N'T7 alta y baja registradas';

-- T8: case-only rename is a change (binary comparison).
UPDATE SBO_KAY_DAMAS.dbo.OITM SET ItemName = N'CAFE 500g' WHERE ItemCode = N'A005';
EXEC dbo.usp_Etiquetas_DetectarCambios;
SET @c = IIF(EXISTS (SELECT 1 FROM dbo.EtiquetasDelta WHERE ItemCode = N'A005' AND CamposCambiados = N'ItemName' AND ItemName_Ant = N'Cafe 500g'), 1, 0);
EXEC #Assert @c, N'T8 cambio solo de mayusculas detectado';

-- T9: batch excludes deletions; changes detected while sending wait for the next cycle.
DECLARE @L2 UNIQUEIDENTIFIER = NEWID();
DELETE #Lote;
INSERT #Lote EXEC dbo.usp_Etiquetas_TomarLote @LoteId = @L2;
SET @c = IIF((SELECT COUNT(*) FROM #Lote) = 5 AND NOT EXISTS (SELECT 1 FROM #Lote WHERE [Codigo Articulo] = N'A002')
    AND (SELECT [Precio Unitario con Imp] FROM #Lote WHERE [Codigo Articulo] = N'A001') LIKE N'1 UN 121.0%', 1, 0);
EXEC #Assert @c, N'T9 lote con estado actual, sin bajas';
UPDATE SBO_KAY_DAMAS.dbo.ITM1 SET Price = 120 WHERE ItemCode = N'A001' AND PriceList = 1;
EXEC dbo.usp_Etiquetas_DetectarCambios;
EXEC dbo.usp_Etiquetas_ConfirmarLote @LoteId = @L2;
SET @c = IIF((SELECT COUNT(*) FROM dbo.EtiquetasDelta WHERE Estado = 0) = 1
    AND EXISTS (SELECT 1 FROM dbo.EtiquetasDelta WHERE Estado = 0 AND ItemCode = N'A001' AND PrecioConImp LIKE N'1 UN 132.0%'), 1, 0);
EXEC #Assert @c, N'T9 cambio durante el envio queda pendiente';

-- T10: an unconfirmed (failed) batch is reclaimed by the next cycle.
DECLARE @L3 UNIQUEIDENTIFIER = NEWID(), @L4 UNIQUEIDENTIFIER = NEWID();
DELETE #Lote;
INSERT #Lote EXEC dbo.usp_Etiquetas_TomarLote @LoteId = @L3;
DELETE #Lote;
INSERT #Lote EXEC dbo.usp_Etiquetas_TomarLote @LoteId = @L4;
SET @c = IIF((SELECT COUNT(*) FROM #Lote) = 1 AND EXISTS (SELECT 1 FROM dbo.EtiquetasDelta WHERE LoteId = @L4 AND Intentos = 2 AND Estado = 1), 1, 0);
EXEC #Assert @c, N'T10 lote fallido se reintenta';
EXEC dbo.usp_Etiquetas_ConfirmarLote @LoteId = @L3;
SET @c = IIF(EXISTS (SELECT 1 FROM dbo.EtiquetasDelta WHERE LoteId = @L4 AND Estado = 1), 1, 0);
EXEC #Assert @c, N'T10 confirmar un lote viejo no cierra el reintento';
EXEC dbo.usp_Etiquetas_ConfirmarLote @LoteId = @L4;

-- T11: SAP returning (almost) nothing aborts instead of wiping the snapshot.
DECLARE @Antes INT = (SELECT COUNT(*) FROM dbo.EtiquetasSnapshot), @DeltasAntes INT = (SELECT COUNT(*) FROM dbo.EtiquetasDelta), @Error INT = 0;
UPDATE SBO_KAY_DAMAS.dbo.OITM SET frozenFor = 'Y';
BEGIN TRY EXEC dbo.usp_Etiquetas_DetectarCambios; END TRY BEGIN CATCH SET @Error = ERROR_NUMBER(); END CATCH;
SET @c = IIF(@Error = 50001 AND (SELECT COUNT(*) FROM dbo.EtiquetasSnapshot) = @Antes AND (SELECT COUNT(*) FROM dbo.EtiquetasDelta) = @DeltasAntes, 1, 0);
EXEC #Assert @c, N'T11 proteccion contra borrado masivo';
UPDATE SBO_KAY_DAMAS.dbo.OITM SET frozenFor = 'N' WHERE ItemCode <> N'A006' AND ItemCode <> N'A002';

-- T12: missing general promotion no longer empties the result.
DELETE SBO_KAY_DAMAS.dbo.[@SO1_01PROMODESVOLES] WHERE U_SO1_PROMOCION = 1;
EXEC dbo.usp_Etiquetas_DetectarCambios;
SET @c = IIF((SELECT COUNT(*) FROM dbo.EtiquetasSnapshot) = @Antes
    AND (SELECT PrecioX3 FROM dbo.EtiquetasSnapshot WHERE ItemCode = N'A003') = N' '
    AND (SELECT COUNT(*) FROM dbo.EtiquetasDelta WHERE Estado = 0) = 1, 1, 0);
EXEC #Assert @c, N'T12 sin promo general no vacia el snapshot';

-- T13: idempotent re-run.
SET @DeltasAntes = (SELECT COUNT(*) FROM dbo.EtiquetasDelta);
EXEC dbo.usp_Etiquetas_DetectarCambios;
SET @c = IIF((SELECT COUNT(*) FROM dbo.EtiquetasDelta) = @DeltasAntes, 1, 0);
EXEC #Assert @c, N'T13 segunda ejecucion sin cambios no agrega filas';

RAISERROR(N'ALL PRODUCT_DELTA TESTS PASSED', 0, 1) WITH NOWAIT;
GO
