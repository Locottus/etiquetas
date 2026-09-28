# 🔍 SISTEMA DE LOGGING MEJORADO - DamaProductD

## ¿Qué cambió?

Se implementó un **sistema de logging multi-nivel** que captura toda la actividad de la aplicación en:
1. **TextBox de la UI** (lo que ves en pantalla)
2. **Archivos de log** (persistentes en disco)
3. **Niveles de detalle** (DEBUG, INFO, WARNING, ERROR)

---

## 📁 Ubicación de los Logs

Los archivos de log se guardan en:
```
C:\angular\etiquetas\DamaProductD\DamaProductD\bin\Debug\Logs\
```

Formato de nombre: `DamaProductD_YYYY-MM-DD.log`

**Ejemplo:**
- `DamaProductD_2026-09-27.log` (log del 27 de septiembre)

Cada día se crea un archivo nuevo. Los archivos son acumulativos (no se sobreescriben).

---

## 📊 Niveles de Log

| Nivel | Símbolo | Cuando se usa | Ejemplo |
|-------|---------|--------------|---------|
| **DEBUG** | `[DEBUG]` | Información técnica detallada | Resolución de rutas, collation de BD |
| **INFO** | `[INFO]` | Eventos importantes | "Autenticación exitosa", "Query ejecutado" |
| **WARNING** | `[WARNING]` | Advertencias | "ContinueOnError=true, continuando..." |
| **ERROR** | `[ERROR]` | Errores y excepciones | "Falló consulta SQL", con StackTrace |

---

## 🔧 Cómo leer los logs

### En la UI (TextBox)
```
[2026-09-27 14:30:15.123] [INFO] ===============================================================================
[2026-09-27 14:30:15.234] [INFO] INICIANDO CICLO DE EJECUCIÓN - Origen: MANUAL - 2026-09-27 14:30:15
[2026-09-27 14:30:15.345] [INFO] ===============================================================================
[2026-09-27 14:30:16.456] [INFO] [PASO 1/5] Autenticación Fast-Price - URL: https://api.fast-price.com/api/v1, Usuario: admin
[2026-09-27 14:30:17.567] [INFO] ✓ Autenticación exitosa en Fast-Price. Token JWT obtenido (longitud: 245)
[2026-09-27 14:30:17.678] [DEBUG]   Usuario: admin (ID: 1, Rol: Administrator)
[2026-09-27 14:30:17.789] [DEBUG]   Empresa: DAMAS (ID: 123, MerchantId: MER001, ZKongStoreId: STORE001)
```

### En el archivo de log
El archivo contiene **toda la información** incluida durante la carrera, útil para debugging después.

---

## 🎯 Cuándo usar cada nivel

### INFO (recomendado por defecto)
Perfecto para:
- Ver el flujo general de ejecución
- Identificar dónde falla
- Registrar eventos importantes

**No incluye:** Detalles técnicos innecesarios

### DEBUG (para troubleshooting profundo)
Perfecto para:
- Investigar problemas raros
- Ver resolución de conexiones SQL
- Revisar transformaciones de datos

**Incluye:** INFO + detalles técnicos

Actualmente la app está configurada en **DEBUG** (máximo detalle).

---

## 📝 Ejemplos de logs reales

### ✅ Ejecución exitosa
```
[2026-09-27 14:30:15] [INFO] ========================================================================
[2026-09-27 14:30:15] [INFO] INICIANDO CICLO DE EJECUCIÓN - Origen: MANUAL - 2026-09-27 14:30:15
[2026-09-27 14:30:15] [INFO] ========================================================================
[2026-09-27 14:30:16] [INFO] [PASO 1/5] Autenticación Fast-Price - URL: https://..., Usuario: admin
[2026-09-27 14:30:17] [INFO] ✓ Autenticación exitosa en Fast-Price. Token JWT obtenido (longitud: 245)
[2026-09-27 14:30:18] [INFO] [PASO 2/5] Cargando archivo de mapeo: productMapping.json
[2026-09-27 14:30:19] [INFO] ✓ Parametrización cargada - Endpoint: /articles/import, Lote: 100, ZKong: True
[2026-09-27 14:30:20] [INFO] [PASO 3/5] Obtención de datos SQL
[2026-09-27 14:30:20] [INFO] Iniciando 1 consulta(s) de obtención de datos...
[2026-09-27 14:30:20] [DEBUG] [obtención de datos #1 (leer_cambios_pendientes)] Resolviendo conexión SQL...
[2026-09-27 14:30:20] [DEBUG] [obtención de datos #1 (leer_cambios_pendientes)] Servidor: localhost:1433, BD: fast-price, Timeout: 300s
[2026-09-27 14:30:20] [INFO] [obtención de datos #1 (leer_cambios_pendientes)] Ejecutando SELECT en [localhost:1433] base 'fast-price'...
[2026-09-27 14:30:21] [INFO] ✓ [obtención de datos #1 (leer_cambios_pendientes)] SELECT completado. Filas retornadas: 45, Columnas: 10
[2026-09-27 14:30:22] [INFO] Completadas 1 consulta(s) de obtención de datos.
```

### ❌ Error en consulta SQL
```
[2026-09-27 14:30:25] [INFO] [obtención de datos #1 (leer_cambios_pendientes)] Ejecutando SELECT en [localhost:1433] base 'fast-price'...
[2026-09-27 14:30:26] [ERROR] [obtención de datos #1 (leer_cambios_pendientes)] Falló en [localhost:1433] base 'fast-price'
  Excepción: SqlException
  Mensaje: Cannot open database 'fast-price' requested by the login. You may need to run the TSQL script to create the database.
  StackTrace:    en System.Data.SqlClient.SqlInternalConnectionTds..ctor(DbConnectionPoolIdentity identity, ...)
	 en System.Data.SqlClient.SqlConnectionFactory.CreateConnection(DbConnectionOptions options, ...)
	 ... (más líneas del stack)
[2026-09-27 14:30:26] [WARNING] [obtención de datos #1 (leer_cambios_pendientes)] ContinueOnError=false, propagando excepción...
```

### ⚠️ Autenticación fallida
```
[2026-09-27 14:30:17] [INFO] [PASO 1/5] Autenticación Fast-Price - URL: https://api.fast-price.com/api/v1, Usuario: wronguser
[2026-09-27 14:30:18] [ERROR] Error al inicializar aplicación
  Excepción: HttpRequestException
  Mensaje: 401 Unauthorized - Invalid credentials
  StackTrace: en FastPriceApiClient.LoginAsync(...)
```

---

## 🚀 Cambios en el código

### Clase nueva: `Logger.cs`
- Maneja escritura a UI y archivo simultáneamente
- Thread-safe (sincronización para entornos multi-thread)
- 4 métodos públicos: `Debug()`, `Info()`, `Warning()`, `Error()`

### Cambios en `Form1.cs`
- Nueva variable: `private Logger logger;`
- Inicialización en `Form1_Load()` con nivel DEBUG
- Métodos mejorados con logging detallado:
  - `EjecutarConsultasSecuenciales()` - Logging por paso SQL
  - `ejecutaQueryAsync()` - Estructura en 5 PASOS claros
  - Todos los catch ahora incluyen Exception completa

---

## 💡 Tips para troubleshooting

1. **¿Query SQL falla?**
   - Abre el archivo `.log` y busca `[ERROR]`
   - Verás el mensaje SQL exacto + error de SQL Server

2. **¿Timeout en query?**
   - Busca en logs: `Timeout: XXXs`
   - Verifica query time en SQL Server

3. **¿Datos no se sincronizan?**
   - Abre logs y busca `Filas retornadas:`
   - Si es 0, el problema está en el SELECT
   - Si es > 0 pero no se envían, problema en API

4. **¿Error de conexión a Fast-Price API?**
   - Busca `[PASO 1/5]` en logs
   - Verá URL, usuario, y error exacto

---

## 📌 Archivos relacionados

- **Logger.cs** - Nueva clase de logging (creada)
- **Form1.cs** - Actualizado con `Logger logger;` e improved calls
- **Logs/** - Carpeta de logs (se crea automáticamente)

---

## 🔄 Retrocompatibilidad

- El método `AgregarLog()` sigue funcionando
- Todas las llamadas existentes a `AgregarLog()` son automáticamente reenrutadas a `logger.Info()`
- Sin cambios en otros archivos

---

**¡Listo!** Ahora tienes máxima visibilidad en qué falla y por qué. 🎯
