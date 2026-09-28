/* ============================================================
   VERIFICACIÓN DE EJECUCIÓN SECUENCIAL DE QUERIES
   Para debuggear si los post-sync queries se ejecutan correctamente
   ============================================================ */

-- Conectarse a fast-price
USE [fast-price];
GO

-- 1. VER ESTADO ACTUAL
PRINT '===== ESTADO ACTUAL ====='
SELECT COUNT(*) AS [Total Registros] FROM dbo.EtiquetasCambios;
SELECT COUNT(*) AS [Pendientes (Enviado=0)] FROM dbo.EtiquetasCambios WHERE Enviado = 0;
SELECT COUNT(*) AS [Enviados (Enviado=1)] FROM dbo.EtiquetasCambios WHERE Enviado = 1;
GO

-- 2. MOSTRAR PRIMEROS 10 REGISTROS
PRINT ''
PRINT '===== PRIMEROS 10 REGISTROS ====='
SELECT TOP 10 
	Id, 
	ItemCode, 
	Accion, 
	FechaDeteccion, 
	Enviado
FROM dbo.EtiquetasCambios
ORDER BY Id DESC;
GO

-- 3. SIMULAR PRE-SYNC (SELECT)
PRINT ''
PRINT '===== SIMULANDO PRE-SYNC: SELECT Enviado = 0 ====='
SELECT ItemCode, ItemName, Enviado 
FROM dbo.EtiquetasCambios 
WHERE Enviado = 0 
ORDER BY Id;
GO

-- 4. SIMULAR POST-SYNC (UPDATE)
PRINT ''
PRINT '===== SIMULANDO POST-SYNC: UPDATE Enviado = 1 ====='
DECLARE @RowsAffected INT;

UPDATE dbo.EtiquetasCambios 
SET Enviado = 1 
WHERE Enviado = 0;

SET @RowsAffected = @@ROWCOUNT;
PRINT 'Filas afectadas por UPDATE: ' + CAST(@RowsAffected AS NVARCHAR(10));
GO

-- 5. VERIFICAR RESULTADO
PRINT ''
PRINT '===== RESULTADO DESPUÉS DE UPDATE ====='
SELECT Count(*) AS [Total Registros] FROM dbo.EtiquetasCambios;
SELECT Count(*) AS [Pendientes (Enviado=0)] FROM dbo.EtiquetasCambios WHERE Enviado = 0;
SELECT Count(*) AS [Enviados (Enviado=1)] FROM dbo.EtiquetasCambios WHERE Enviado = 1;
GO

-- 6. VER REGISTROS MARCADOS COMO ENVIADOS
PRINT ''
PRINT '===== REGISTROS MARCADOS COMO ENVIADOS ====='
SELECT TOP 10 
	Id, 
	ItemCode, 
	Accion, 
	FechaDeteccion, 
	Enviado
FROM dbo.EtiquetasCambios
WHERE Enviado = 1
ORDER BY Id DESC;
GO

-- ============================================================
-- INSTRUÇÕES PARA LIMPIAR (RESET para próxima prueba)
-- ============================================================
/*
-- SI NECESITAS RESETEAR LOS DATOS PARA OTRA PRUEBA:
DELETE FROM dbo.EtiquetasCambios WHERE Enviado = 1;

-- O TRUNCATE si quieres empezar desde 0:
-- TRUNCATE TABLE dbo.EtiquetasCambios;
-- TRUNCATE TABLE dbo.EtiquetasSnapshot;

-- Luego vuelve a ejecutar el MERGE query que genera datos.
*/
