# Diagnostico Inicial - Portal ESL

Fecha: 2026-08-08
Alcance: Analisis de proyectos de referencia para iniciar el proyecto nuevo en `C:/angular/etiquetas`.

## 1. Resumen ejecutivo

- Frontend de referencia: Angular 21.1.x con enfoque standalone y routing lazy por componente.
- Backend de referencia: Node.js (Express 5 + PostgreSQL `pg`) con JWT, middleware de seguridad y S3 (AWS SDK v3).
- Acoplamiento al dominio migratorio: alto.
  - Frontend: 2969 coincidencias por palabras de dominio previo.
  - Backend: 381 coincidencias por palabras de dominio previo.
- Dependencias con vulnerabilidades (produccion):
  - Frontend: 32 (11 moderadas, 17 altas, 4 criticas).
  - Backend: 39 (1 baja, 24 moderadas, 12 altas, 2 criticas).

Conclusion: el proyecto base aporta piezas reutilizables, pero no es recomendable clonar directo. Conviene construir un nuevo baseline en esta carpeta y migrar selectivamente.

## 2. Tecnologias detectadas

### Frontend

- Angular: `^21.1.1`
- TypeScript: `^5.7.3`
- RxJS: `~7.8.0`
- UI/Data: Angular Material, AG Grid, FullCalendar

### Backend

- Node engine declarado: `24.13.0`
- Express: `^5.1.0`
- PostgreSQL: `pg ^8.13.3`
- Auth: `jsonwebtoken ^9.0.2`, `bcryptjs`
- Seguridad: `helmet`, `cors`, `express-rate-limit`, `validator`, `xss`
- Archivos: `multer`, `@aws-sdk/client-s3`, `@aws-sdk/lib-storage`

## 3. Hallazgos de arquitectura

### Reutilizable con buena relacion costo/beneficio

- Patrón de guards e interceptor en frontend para auth/refresh.
- Uso de lazy loading por ruta en Angular.
- Middleware de seguridad backend con rate limiting + helmet.
- Middleware JWT con validaciones de formato y errores diferenciados.
- Capa de DB con pool PostgreSQL y helper de transacciones.
- Integracion S3 con AWS SDK v3 y uso de UUID para nombres.

### Debe rediseñarse o descartarse

- Módulos y rutas de negocio atados a clientes, embajadas, DS160, etc.
- Naming global del sistema anterior en UI, servicios, tablas y rutas.
- Parte del backend con SQL y respuestas de error heterogeneas por ruta.
- Docker backend actual (single-stage, usuario root implícito, `npm install` sin endurecimiento).

## 4. Riesgos de seguridad detectados

1. Exposicion de secretos en frontend por diseño
- Existe `ENCRYPTION_KEY` hardcodeada en `environment.ts` del proyecto de referencia.
- Riesgo: falsa sensacion de seguridad; cualquier key en bundle es recuperable.

2. Persistencia de token en almacenamiento accesible por JS
- Arquitectura actual orientada a token + refresh en storage cliente.
- Riesgo: superficie XSS.

3. Respuestas de error no unificadas en backend
- Varias rutas devuelven `err.message` directo.
- Riesgo: filtracion de detalles internos.

4. Carga de archivos S3 mejorable
- No se observan controles robustos centralizados de tipo/tamano en toda la superficie de upload.
- Riesgo: abuso de almacenamiento y tipos inseguros.

5. Vulnerabilidades de dependencias
- Críticas/altas presentes en frontend y backend.
- Riesgo: exposición a CVEs conocidas.

## 5. Deuda tecnica

- Dominio antiguo profundamente incrustado en frontend/back.
- Acoplamiento alto entre rutas de negocio y modelo de datos previo.
- Estandar de errores y contratos API inconsistente.
- Falta de capa de dominio ESL explícita.

## 6. Recomendacion de estrategia

- Construir proyecto nuevo en esta carpeta con arquitectura limpia y dominio ESL nativo.
- Migrar solo componentes transversales probados (auth patterns, seguridad middleware, utilidades DB, estrategia S3).
- No portar entidades/rutas de negocio del dominio migratorio.
- Corregir dependencias vulnerables antes de salida a produccion.

## 7. Estado del entregable de Fase 0

Completado:
- Diagnostico tecnico inicial.
- Cuantificacion de acoplamiento al dominio previo.
- Identificacion de tecnologias y riesgos.

Siguiente paso:
- Matriz detallada de Reusar/Eliminar/Refactorizar y bootstrap de Fase 1.
