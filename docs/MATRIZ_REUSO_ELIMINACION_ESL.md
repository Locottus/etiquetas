# Matriz de Reuso / Eliminacion / Refactor - Portal ESL

Fecha: 2026-08-08

## Reusar (con ajustes)

- Frontend auth guard/interceptor pattern.
- Frontend estructura de rutas lazy y componentes standalone.
- Backend middleware de seguridad (helmet, rate limiting, request id).
- Backend middleware JWT (validacion de token y manejo por codigo de error).
- Backend capa de DB (pool PostgreSQL + transacciones).
- Backend integracion AWS S3 con SDK v3.

## Refactorizar

- Frontend AuthService para quitar secretos embebidos y storage inseguro.
- Frontend control de permisos para RBAC ESL por recurso.
- Backend rutas para separar Controller/Service/Repository.
- Backend formato unificado de error y respuesta API.
- Backend upload de archivos: validaciones MIME/tamano/extension y limites por endpoint.
- Docker backend: multi-stage, non-root, healthcheck, dependencias productivas.

## Eliminar

- Todo modulo/endpoint/modelo/texto asociado a migracion, clientes migratorios, embajadas, DS160 y equivalentes.
- SQL, seeds y scripts exclusivos del dominio anterior.
- Nombres de variables y rutas con semantica del sistema previo.

## Crear desde cero (dominio ESL)

- Entidades: Store, Department, Product, ElectronicLabel, LabelAssignment, LabelTemplate, LabelUpdate, AuditLog, File.
- API REST versionada `api/v1` con paginacion/filtros/orden.
- Dashboard KPI ESL.
- Auditoria de operaciones criticas.
- Politicas RBAC por permisos granulares (`labels.assign`, `products.update`, etc.).

## Criterios para decidir reuso

- Reusar solo si cumple: seguridad, bajo acoplamiento de dominio, mantenibilidad.
- Si un componente requiere renombrado masivo + cambios lógicos, preferir reimplementación.
- No reusar código que exija conservar tablas o contratos del dominio antiguo.
