# 📋 EJECUCIÓN SECUENCIAL DE QUERIES - Troubleshooting Guide

## Flujo de ejecución de queries en productMapping.json

```
INICIO (ejecutaQueryAsync)
  │
  ├─ PASO 1: Autenticación Fast-Price
  │          └─ logger.Info("[PASO 1/5] ...")
  │
  ├─ PASO 2: Cargar productMapping.json
  │          └─ logger.Info("[PASO 2/5] ...")
  │
  ├─ PASO 3: Obtener datos (PRE-SYNC)
  │          └─ Ejecuta queries donde runAfterSync = FALSE
  │          │  └─ EjecutarConsultasSecuenciales(preSyncQueries, ...)
  │          │
  │          └─ Ejemplo detallado:
  │             [PASO 3/5] Obtención de datos SQL
  │             Iniciando 1 consulta(s)...
  │             [obtención de datos #1 (leer_cambios_pendientes)]
  │               Ejecutando SELECT en [localhost:1433] base 'fast-price'...
  │             ✓ SELECT completado. Filas retornadas: 45
  │
  ├─ PASO 4: Importar a Fast-Price API
  │          └─ ImportArticlesInBatchesAsync()
  │
  ├─ PASO 5: Post-Sincronización (POST-SYNC)
  │          └─ Ejecuta queries donde runAfterSync = TRUE
  │          │  └─ EjecutarConsultasSecuenciales(postSyncQueries, ...)
  │          │
  │          └─ CONDICIONES (todas deben cumplirse):
  │             ✅ batchSummary.Failed = 0
  │             ✅ batchSummary.TieneErrores = FALSE
  │             ✅ sqlConn != null (NO es modo Excel)
  │             ✅ postSyncQueries.Count > 0
  │
  │          └─ Ejemplo detallado:
  │             [PASO 5/5] Post-Sincronización
  │             Detectadas 1 consulta(s) post-envío
  │             Iniciando ejecución de consultas SQL post-envío...
  │             [post-envío #1 (marcar_cambios_enviados)]
  │               Ejecutando UPDATE en [localhost:1433] base 'fast-price'...
  │             ✓ UPDATE completado. Filas afectadas: 45
  │
  └─ FIN: Resumen de actualización
			 Total registros: X, Procesados: Y, Guardados: Z, Fallidos: W
```

---

## Configuración en productMapping.json

```json
"sqlQueries": [
  {
	"name": "leer_cambios_pendientes",
	"type": "select",
	"SQLSERVER_DATABASE": "fast-price",
	"query": "SELECT ItemCode, ... FROM dbo.EtiquetasCambios WHERE Enviado = 0",
	"runAfterSync": false,              ← ❌ PRE-SYNC (se ejecuta ANTES)
	"timeoutSeconds": 300,
	"continueOnError": false
  },
  {
	"name": "marcar_cambios_enviados",
	"type": "update",
	"SQLSERVER_DATABASE": "fast-price",
	"query": "UPDATE dbo.EtiquetasCambios SET Enviado = 1 WHERE Enviado = 0",
	"runAfterSync": true,               ← ✅ POST-SYNC (se ejecuta DESPUÉS)
	"timeoutSeconds": 120,
	"continueOnError": false
  }
]
```

---

## ¿Por qué NO se ejecutan los post-sync queries?

### Causa 1: `batchSummary.Failed > 0`
Si hay fallos en la importación a Fast-Price, **NO se ejecutan** los post-sync.

**Log a buscar:**
```
[PASO 5/5] Post-Sincronización
Se omitieron las consultas SQL post-envío porque hubo errores 
en el proceso de importación (Fallidos: XX, TieneErrores: True)
```

**Solución:** Revisar los errores en PASO 4 (importación Fast-Price).

---

### Causa 2: `sqlConn == null` (Modo Excel)
Si la app está en **modo Excel** (`config.UseExcelSourceFile = true`), no hay conexión SQL activa.

**Log a buscar:**
```
[MODO PRUEBA EXCEL ACTIVO] Leyendo dataset desde: '...'
[MODO PRUEBA EXCEL ACTIVO] Filas cargadas correctamente: XX
...
Se omitieron las consultas SQL post-envío porque no hay conexión SQL activa (modo Excel).
```

**Solución:** Desactivar modo Excel o usar datos de SQL Server.

---

### Causa 3: `postSyncQueries.Count = 0`
No hay queries configuradas con `runAfterSync: true`.

**Log a buscar:**
```
[PASO 5/5] Post-Sincronización
Detectadas 0 consulta(s) post-envío
```

**Solución:** Verificar `productMapping.json` que tiene queries con `"runAfterSync": true`.

---

### Causa 4: Error durante POST-SYNC
Si hay excepción en el UPDATE, el error se registra pero puede no ser obvio.

**Log a buscar:**
```
[post-envío #1 (marcar_cambios_enviados)] Falló en [localhost:1433] base 'fast-price'
  Excepción: SqlException
  Mensaje: [...error details...]
  StackTrace: [...]
```

**Solución:** Revisar error SQL exacto (permisos, tabla no existe, etc).

---

## ✅ Señales de ejecución EXITOSA

```
[2026-09-27 14:30:40.123] [INFO] [PASO 5/5] Post-Sincronización
[2026-09-27 14:30:40.234] [INFO] Detectadas 1 consulta(s) post-envío
[2026-09-27 14:30:40.345] [DEBUG]   Detalles de post-sync queries:
[2026-09-27 14:30:40.456] [DEBUG]     - marcar_cambios_enviados: runAfterSync=True, DB=fast-price
[2026-09-27 14:30:40.567] [INFO] Iniciando ejecución de consultas SQL post-envío...
[2026-09-27 14:30:40.678] [INFO] Iniciando 1 consulta(s) de post-envío...
[2026-09-27 14:30:40.789] [DEBUG] [post-envío #1 (marcar_cambios_enviados)] Resolviendo conexión SQL...
[2026-09-27 14:30:40.890] [DEBUG] [post-envío #1 (marcar_cambios_enviados)] Servidor: localhost:1433, BD: fast-price, Timeout: 120s
[2026-09-27 14:30:41.001] [INFO] [post-envío #1 (marcar_cambios_enviados)] Ejecutando UPDATE en [localhost:1433] base 'fast-price'...
[2026-09-27 14:30:41.112] [INFO] ✓ [post-envío #1 (marcar_cambios_enviados)] UPDATE completado. Filas afectadas: 45
[2026-09-27 14:30:41.223] [INFO] Completadas 1 consulta(s) de post-envío.
[2026-09-27 14:30:41.334] [INFO] ✓ Consultas SQL post-envío completadas
```

---

## 📊 Checklist para verificar ejecución

- [ ] Logs muestran "Detectadas 1 consulta(s) post-envío"
- [ ] **NO hay** "Se omitieron..." en los logs
- [ ] Veo "Ejecutando UPDATE..." en logs
- [ ] Veo "✓ UPDATE completado" con "Filas afectadas: X"
- [ ] Verifico en BD que `EtiquetasCambios.Enviado = 1` para las filas procesadas

---

## 🔍 Pasos para debuggear

### 1. Ejecutar ciclo completo
- Cierra la app
- Ve a: `bin\Debug\Logs\`
- Borra archivos `.log` previos
- Ejecuta la app
- Haz clic en "Ejecutar Manual"

### 2. Revisar logs
Busca por orden:
```
1. [PASO 1/5] → ¿Autenticación exitosa?
2. [PASO 2/5] → ¿Mapeo cargado?
3. [PASO 3/5] → ¿Datos obtenidos? (Filas retornadas: X)
4. [PASO 4/5] → ¿Importación completada? (¿Fallidos: 0?)
5. [PASO 5/5] → ¿POST-SYNC ejecutado? (¿Filas afectadas: X?)
```

### 3. Si POST-SYNC NO aparece
Busca palabras clave:
- "Se omitieron" → Causas 1, 2 o 3
- "Falló" → Causa 4
- "Detectadas 0" → Causa 3

### 4. Verificar en BD
```sql
-- Conectarse a fast-price
SELECT TOP 5 ItemCode, Enviado FROM [fast-price].dbo.EtiquetasCambios 
ORDER BY FechaDeteccion DESC;

-- Si Enviado = 1, el UPDATE funcionó ✓
-- Si Enviado = 0, el UPDATE no se ejecutó ❌
```

---

## 📌 Resumen

| Fase | Nombre | runAfterSync | Condición | Típicamente ejecuta |
|------|--------|--------------|-----------|-------------------|
| **PRE** | `leer_cambios_pendientes` | `false` | Siempre | SELECT datos |
| **IMPORT** | API Fast-Price | N/A | Si PRE exitosa | Batch import |
| **POST** | `marcar_cambios_enviados` | `true` | Si IMPORT sin errores | UPDATE Enviado=1 |

**Clave:** POST-SYNC **SOLO** ejecuta si:
- ✅ Todos los artículos se importaron sin errores
- ✅ No está en modo Excel
- ✅ Hay queries con `runAfterSync: true`

---

**¡Usa los logs con niveles [INFO] y [DEBUG] para ver exactamente qué está pasando!** 🔍
