# Prompt Maestro Copilot - Portal ESL (Version Ejecutable)

## 0) Proposito

Este documento define como construir, en esta carpeta, un proyecto nuevo de Portal de Administracion de Etiquetas Electronicas (ESL), reutilizando solo lo util de dos proyectos de referencia existentes.

Objetivo principal:
- Crear una solucion empresarial segura, mantenible y preparada para escalar.
- Eliminar por completo el dominio anterior de procesos migratorios.
- Mantener compatibilidad con evolucion futura hacia integraciones ESL/IoT reales.

Prioridad de calidad:
- Seguridad > mantenibilidad > escalabilidad > UX > simplicidad operativa.

---

## 1) Contexto y fuentes de referencia

Proyectos de referencia (solo para analisis y reutilizacion selectiva):
- Frontend Angular: C:/angular/proyecto-fullstack/frontend
- Backend Node.js: C:/angular/proyecto-fullstack/backend

Proyecto destino nuevo (este workspace):
- C:/angular/etiquetas

Regla:
- No copiar ni portar ciegamente.
- Reusar unicamente arquitectura, patrones y componentes tecnicamente sanos.

---

## 2) Resultado esperado en esta carpeta

Se debe dejar un proyecto nuevo funcional y versionable en esta carpeta, con estructura clara para frontend y backend.

Estructura objetivo sugerida:

text
etiquetas/
  frontend/
  backend/
  docs/
    ARCHITECTURE.md
    API.md
    SECURITY.md
    DATABASE.md
    AWS.md
    DOCKER.md
  PROMPT_COPILOT_PORTAL_ESL.md

Si alguna estructura distinta resulta mejor por razones tecnicas, documentar la decision en docs/ARCHITECTURE.md.

---

## 3) Regla operativa obligatoria

Antes de escribir codigo del nuevo sistema:

1. Analizar completamente ambos proyectos de referencia.
2. Entregar diagnostico tecnico inicial.
3. Definir plan de migracion/reuso por fases.
4. Solo despues iniciar implementacion.

No comenzar por cambios cosméticos ni por renombrar masivamente sin diseno de dominio.

---

## 4) Diagnostico inicial obligatorio (entregable)

Entregar un informe inicial con:

- Arquitectura frontend y backend actual.
- Versiones (Angular, Node.js, TypeScript, librerias clave).
- Dependencias vulnerables u obsoletas.
- Modulos reutilizables y por que.
- Componentes a eliminar por acoplamiento al dominio migratorio.
- Mapa de autenticacion/autorizacion existente.
- Estado de integracion S3 actual.
- Estado de acceso a base de datos.
- Riesgos de seguridad detectados.
- Deuda tecnica principal.

Formato minimo del informe:
- Hallazgo.
- Impacto.
- Recomendacion.
- Accion propuesta.

---

## 5) Eliminacion total del dominio anterior

Eliminar toda referencia a dominio migratorio en:
- Nombres de entidades.
- Endpoints.
- Rutas.
- Variables.
- Textos de UI.
- Tablas/modelos.
- Seeds.
- Tests.
- Documentacion.

Realizar busqueda global final para verificar residuos.

---

## 6) Dominio objetivo ESL (MVP)

Entidades iniciales recomendadas:
- User
- Role
- Permission
- Store
- Department
- Product
- ElectronicLabel
- LabelAssignment
- LabelTemplate
- LabelUpdate
- AuditLog
- File

No crear entidades sin necesidad real.

Capacidades MVP:
- Gestion de usuarios, roles y permisos.
- Gestion de tiendas, departamentos y productos.
- Alta y gestion de etiquetas electronicas.
- Asociacion producto-etiqueta.
- Carga de archivos con S3.
- Dashboard operativo con KPIs.
- Auditoria de cambios criticos.

---

## 7) Arquitectura objetivo

Frontend:
- Angular, arquitectura modular.
- Lazy loading.
- Formularios reactivos.
- Guards e interceptors.
- Manejo centralizado de errores.
- Estado de carga/empty/error consistente.
- Tipado fuerte y strict mode cuando sea viable.

Backend:
- Node.js con separacion Controller -> Service -> Repository.
- DTOs y validacion de entrada.
- Manejo centralizado de errores.
- Logging estructurado con requestId.
- Configuracion por entorno.

API:
- REST versionada, por ejemplo /api/v1.
- Respuestas consistentes.
- Paginacion, filtros, ordenamiento.
- Status codes correctos.

---

## 8) Seguridad minima obligatoria

Frontend:
- No secretos ni credenciales.
- No confiar autorizacion al cliente.
- Evitar almacenamiento inseguro de tokens.

Backend:
- Helmet.
- CORS restrictivo.
- Rate limiting.
- Validacion de input.
- Manejo seguro de errores.
- No exponer stack traces en produccion.
- No loggear secretos ni tokens.

Auth/RBAC:
- Login/logout.
- Proteccion de endpoints.
- Permisos evaluados en backend.
- Hash de passwords con algoritmo moderno (sin criptografia propia).

---

## 9) AWS y datos

Base de datos:
- Preparar para AWS RDS.
- Migraciones, indices, constraints, transacciones.
- Connection pooling.
- Sin credenciales hardcodeadas.

S3:
- Mantener funcionalidad de archivos.
- Bucket privado, cifrado, validacion de tipo/tamanio.
- IAM least privilege.
- Presigned URLs cuando corresponda.

Secretos:
- Preferir AWS Secrets Manager o Parameter Store.
- Mantener .env.example sin valores reales.

---

## 10) Docker y despliegue

Backend dockerizado con:
- Dockerfile (multi-stage).
- .dockerignore.
- docker-compose para desarrollo cuando aplique.
- Ejecucion non-root.
- Healthcheck.
- Cierre graceful.
- Sin secretos en imagen.

Preparado para evolucion a ECS/Fargate, App Runner o EKS.

---

## 11) UX/UI portal empresarial ESL

La interfaz debe comunicar:
- Tecnologia.
- Precision operativa.
- Contexto retail e inventario.
- Confiabilidad.

Requisitos UX:
- Dashboard con KPIs.
- Sidebar + breadcrumbs.
- Tablas con busqueda/filtros/orden/paginacion.
- Formularios claros y validaciones.
- Confirmacion en acciones destructivas.
- Feedback inmediato (toast/snackbar).
- Responsive y accesibilidad razonable.

Navegacion sugerida:
- Dashboard
- Etiquetas (todas, activas, sin conexion, con error, asignaciones)
- Productos
- Tiendas (tiendas, departamentos)
- Usuarios (usuarios, roles, permisos)
- Archivos
- Auditoria
- Configuracion

---

## 12) Fases de ejecucion recomendadas

Fase 0 - Descubrimiento
- Analisis completo de los proyectos fuente.
- Informe de diagnostico.
- Matriz reusar/eliminar/refactorizar.

Fase 1 - Bootstrap del proyecto nuevo en esta carpeta
- Crear estructura frontend/backend/docs.
- Definir estandares base (lint, format, scripts).
- Definir .env.example.

Fase 2 - Nucleo tecnico
- Auth + RBAC.
- Base de API versionada.
- Manejo de errores y logging.
- Base de datos y migraciones.

Fase 3 - Dominio ESL MVP
- Stores, departments, products, labels, assignments.
- Dashboard y flujos principales.

Fase 4 - Archivos y auditoria
- Integracion S3 segura.
- Audit log para operaciones criticas.

Fase 5 - Endurecimiento
- Seguridad, dependencia hygiene, pruebas, performance basica.

Fase 6 - Cierre
- Lint, tests, build, documentacion final.
- Busqueda residual de dominio migratorio.

---

## 13) Criterios de aceptacion (Definition of Done)

Funcional:
- Portal ESL operativo en flujos MVP.
- RBAC aplicado en backend.
- Asociacion producto-etiqueta funcionando.

Seguridad:
- Sin secretos en codigo.
- Endpoints protegidos.
- Errores controlados sin filtracion interna.

Calidad:
- Lint en verde.
- Build en verde.
- Tests criticos en verde.

Operacion:
- Backend ejecutable en Docker.
- Variables de entorno documentadas.
- Documentacion tecnica actualizada y consistente con lo implementado.

---

## 14) Lista de verificacion final obligatoria

Frontend:
- Sin referencias al dominio migratorio.
- Guards/interceptors funcionando.
- UI responsive y accesible.

Backend:
- Validaciones activas.
- Autorizacion en backend.
- Logging con requestId.
- CORS/rate limiting/helmet configurados.

Infra:
- Docker non-root y multi-stage.
- Configuracion por entorno.
- Integracion S3 segura.
- Preparacion para RDS.

Gobierno tecnico:
- README + docs tecnicos al dia.
- ADRs para decisiones relevantes.

---

## 15) Forma de trabajo esperada para Copilot

Para cada bloque importante:
1. Explicar que se encontro.
2. Definir que se conserva.
3. Definir que se elimina.
4. Implementar incrementalmente.
5. Ejecutar validaciones.
6. Corregir desviaciones.
7. Documentar decisiones importantes.

No inventar infraestructura AWS innecesaria.
No priorizar velocidad sobre seguridad.

---

## 16) Primera accion concreta

Antes de crear funcionalidades nuevas:

1. Analizar C:/angular/proyecto-fullstack/frontend.
2. Analizar C:/angular/proyecto-fullstack/backend.
3. Entregar diagnostico inicial y matriz de reuso/eliminacion.
4. Proponer estructura final dentro de C:/angular/etiquetas.
5. Iniciar implementacion por fases.

Fin del prompt ejecutable.
