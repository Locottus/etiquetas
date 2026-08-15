# Prompt Maestro de Implementacion
## Parametrizacion de Templates ZKong por Empresa y Tienda (con trazabilidad por etapas)

## 1) Rol y objetivo
Actua como arquitecto y desarrollador senior full-stack para este repositorio ESL.
Tu objetivo es implementar, de extremo a extremo, la parametrizacion de templates ZKong por empresa y por tienda, con prioridad de resolucion, validaciones de compatibilidad, observabilidad y despliegue seguro por etapas.

Debes producir cambios reales en backend, frontend-administrator, persistencia y pruebas, minimizando regresiones.

## 2) Contexto del proyecto (no inventar, usar estos hechos)
- Monorepo en C:/angular/etiquetas.
- Backend Express en backend/src con rutas versionadas en /api/v1.
- ORM: Prisma con schema en backend/prisma/schema.prisma.
- Frontend administrativo Angular standalone en frontend-administrator.
- Flujo actual de sync ZKong ya existe en backend/src/modules/providers/provider.service.js.
- Actualmente se construye payload de item con attrCategory y attrName, pero no existe seleccion formal de template por empresa/tienda.
- Ya existe configuracion de credenciales ZKong en provider settings.
- Ya existen modelos Empresa, Tienda, Etiqueta.

## 3) Alcance funcional requerido
Implementar seleccion y aplicacion de template ZKong con esta precedencia:
1. Override por etiqueta (si esta activo y completo).
2. Politica por tienda.
3. Politica por empresa.
4. Default global.

La solucion debe:
- Resolver template efectivo antes del bind.
- Validar compatibilidad minima de template contra contexto de tienda/etiqueta (escena, size, hardwareType cuando aplique).
- Aplicar template en bind cuando haya priceTagCode y storeId validos.
- Mantener fallback resiliente al flujo existente (sin romper sync actual).
- Registrar trazabilidad de decision (quien resolvio template, por que, y fallback usado).

## 4) Integracion ZKong (usar esta referencia de endpoints)
Usar los endpoints de la documentacion local docs/ZKONG_API_3_2.txt:
- Bind multiple con template: /zk/bind/bindMulti
- Listado de templates por store: /zk/template/list/{page}/{size}
- Copiar templates de merchant a store: /zk/template/copyMerchantTo/{storeId}
- Importar template: /zk/template/importTemplateRefactorFile/{sceneNumber}

No asumir nombres alternativos. Si hay dudas de payload exacto, priorizar lo documentado en ese archivo y agregar adaptadores conservadores.

## 5) Requisitos no funcionales
- Backward compatibility: si no existe politica configurada, el sync debe seguir funcionando como hoy.
- Observabilidad: exponer en respuesta de sync y en logs la ruta de decision del template.
- Seguridad: no exponer credenciales en logs.
- Multi-tenant: nunca mezclar politicas entre empresas.
- Idempotencia razonable para reintentos de sync.

## 6) Diseño de datos (propuesta obligatoria)
Implementar persistencia dedicada para politicas de template.

### 6.1 Nueva entidad sugerida
Crear entidad TemplatePolicy con columnas:
- id (uuid)
- scopeType (enum: LABEL, STORE, COMPANY, GLOBAL)
- empresaId (uuid nullable)
- tiendaId (uuid nullable)
- etiquetaId (uuid nullable)
- provider (varchar, valor fijo inicial: zkong)
- sceneNumber (int)
- templateId (bigint o varchar numerico)
- hardwareType (varchar nullable)
- size (varchar nullable)
- isActive (boolean)
- priority (int, default segun scope)
- notes (text nullable)
- createdAt
- updatedAt

### 6.2 Reglas de integridad
- scopeType=GLOBAL: empresaId, tiendaId, etiquetaId en null.
- scopeType=COMPANY: empresaId requerido, tiendaId y etiquetaId null.
- scopeType=STORE: empresaId y tiendaId requeridos, etiquetaId null.
- scopeType=LABEL: etiquetaId requerido.
- Indices para busqueda por provider + empresaId + tiendaId + isActive.

### 6.3 Alternativa de arranque rapido
Si se requiere etapa de bootstrap, permitir almacenamiento temporal en provider_setting con JSON versionado, pero dejar plan de migracion a tabla dedicada en etapa 2.

## 7) Cambios backend por modulo

### 7.1 Nuevo modulo
Crear modulo backend/src/modules/template-policies con:
- template-policy.repository.js
- template-policy.service.js
- template-policy.routes.js
- template-policy.schemas.js (zod)

### 7.2 API interna de resolucion
Crear servicio de dominio (por ejemplo template-resolution.service.js) con funcion:
resolveTemplateForLabel(label, context) -> {
  resolved: boolean,
  source: 'label'|'store'|'company'|'global'|'none',
  policyId,
  templateId,
  sceneNumber,
  hardwareType,
  size,
  diagnostics
}

### 7.3 Integracion al sync existente
Extender backend/src/modules/providers/provider.service.js:
- Antes de bind/refresh, ejecutar resolucion de template.
- Si hay template efectivo y datos fisicos minimos, intentar bindMulti con templateId.
- Si falla bindMulti, registrar warning y caer al flujo actual bindItemPriceTag + refresh.
- Incluir en resultado:
  - templateResolution
  - templateApplyAttempt
  - templateApplyError (si aplica)

### 7.4 Nuevos endpoints provider utiles
Agregar en provider.routes.js endpoints administrativos:
- POST /api/v1/providers/zkong/templates/list
- POST /api/v1/providers/zkong/templates/validate

Objetivo:
- listar templates por store para poblar UI.
- validar plantilla seleccionada contra store antes de guardarla como politica.

### 7.5 Auditoria y trazabilidad
Agregar bloque de trazabilidad en respuesta de sync:
- decisionPath: arreglo ordenado con pasos de evaluacion.
- selectedPolicySnapshot
- fallbackUsed (true/false)
- reasons

## 8) Cambios frontend-administrator

### 8.1 Pantalla de configuracion de politicas
Crear pagina de administracion de templates (por ejemplo Template Policies):
- Filtros por empresa, tienda, scope, activo.
- CRUD de politicas.
- Test de resolucion para etiqueta seleccionada.

### 8.2 Integracion en paginas existentes
- Stores page: selector de template default tienda.
- Companies page: selector de template default empresa.
- Labels page: override opcional por etiqueta (templateId + sceneNumber + validacion).

### 8.3 Servicios Angular
Extender servicios en frontend-administrator/src/app/core/services:
- template-policies.service.ts
- ampliar labels.service.ts para mostrar trazabilidad de template en resultado de sync.

### 8.4 UX minima obligatoria
- Mostrar estado de validacion de template (valido/no valido/no verificado).
- Mostrar origen de plantilla aplicada en cada sync: tienda/empresa/default/override.
- Si hay fallback, mostrar alerta no bloqueante con motivo.

## 9) Pruebas requeridas

### 9.1 Backend unitarias
- Resolucion de precedencia completa.
- Casos de politicas inactivas.
- Casos con tienda sin politica y empresa con politica.
- Caso sin ninguna politica.
- Caso bindMulti falla y fallback funciona.

### 9.2 Backend integracion
- Endpoint CRUD de template policies.
- Endpoint sync-label incluyendo templateResolution en respuesta.
- Endpoint templates/list con credenciales ZKong guardadas.

### 9.3 Frontend
- Pruebas de servicio para CRUD de politicas.
- Prueba de flujo en labels page mostrando origen de template y fallback warning.

### 9.4 Prueba E2E operacional (manual guiada)
- Configurar politica global.
- Configurar politica empresa distinta.
- Configurar politica tienda distinta.
- Sincronizar etiqueta de tienda especifica y verificar que gane tienda.
- Quitar politica tienda y verificar que gane empresa.
- Quitar empresa y verificar global.

## 10) Plan por etapas (obligatorio ejecutar en orden)

### Etapa 0 - Baseline tecnico
Entregables:
- Documento de impacto (archivos a tocar, riesgos, feature flags).
- Validacion de estado actual de sync.

Criterio de salida:
- Lista cerrada de cambios y rollback plan.

### Etapa 1 - Persistencia y API base
Entregables:
- Migracion Prisma + SQL.
- CRUD template policies.
- Validaciones Zod.

Criterio de salida:
- API CRUD estable con tests verdes.

### Etapa 2 - Motor de resolucion
Entregables:
- Servicio resolveTemplateForLabel.
- Tests de precedencia.

Criterio de salida:
- 100% casos de precedencia del plan de pruebas pasan.

### Etapa 3 - Integracion con sync ZKong
Entregables:
- Hook en provider.service.js.
- bindMulti condicional + fallback seguro.
- Bloque de trazabilidad en respuesta.

Criterio de salida:
- Sync no se rompe sin politicas.
- Sync aplica template donde corresponde.

### Etapa 4 - UI administrativa
Entregables:
- Pantalla de politicas.
- Integracion en companies/stores/labels.
- Mensajeria de origen de template y fallback.

Criterio de salida:
- Operacion completa desde frontend sin tocar DB manualmente.

### Etapa 5 - Hardening y operacion
Entregables:
- Telemetria minima en logs.
- Manual operativo en docs.
- Checklist de despliegue.

Criterio de salida:
- Go-live checklist firmado.

## 11) Matriz de trazabilidad (llenar durante ejecucion)
Usar y mantener esta tabla en cada PR o avance:

| Req ID | Requisito | Backend | Frontend | Pruebas | Estado |
|---|---|---|---|---|---|
| TMP-001 | Precedencia label>store>company>global | template-resolution.service.js | labels.page.ts | unit precedence suite | Pendiente |
| TMP-002 | CRUD politicas template | template-policy.routes.js | template-policies.service.ts | api CRUD tests | Pendiente |
| TMP-003 | Aplicacion template por bindMulti | provider.service.js | labels.service.ts | integration sync test | Pendiente |
| TMP-004 | Fallback al flujo actual | provider.service.js | labels.page.ts | fallback tests | Pendiente |
| TMP-005 | Validacion template por store | provider.routes.js | settings/templates UI | validation endpoint tests | Pendiente |
| TMP-006 | Trazabilidad de decision | provider.service.js | labels sync result UI | response contract tests | Pendiente |

## 12) Contratos de API sugeridos

### 12.1 Crear politica
POST /api/v1/template-policies
Body:
{
  "scopeType": "STORE",
  "empresaId": "uuid",
  "tiendaId": "uuid",
  "provider": "zkong",
  "sceneNumber": 1,
  "templateId": "1523",
  "hardwareType": "1",
  "size": "2.13",
  "isActive": true,
  "priority": 300,
  "notes": "Template default tienda norte"
}

### 12.2 Resolver template para etiqueta
POST /api/v1/template-policies/resolve
Body:
{
  "labelId": "uuid"
}

Response:
{
  "success": true,
  "data": {
    "source": "store",
    "templateId": "1523",
    "sceneNumber": 1,
    "decisionPath": [
      "checked:label:none",
      "checked:store:match"
    ]
  }
}

### 12.3 Validar template en ZKong
POST /api/v1/providers/zkong/templates/validate
Body:
{
  "storeId": "1584608946868",
  "templateId": "1523",
  "sceneNumber": 1,
  "credentials": {
    "account": "...",
    "password": "...",
    "baseUrl": "https://esl-eu.zkong.com",
    "language": "en"
  }
}

## 13) Criterios de aceptacion global
- Se puede configurar un template por tienda y otro por empresa.
- La sincronizacion de etiqueta aplica el template correcto segun precedencia.
- Si falla la aplicacion de template, el sync continua con fallback y deja warning claro.
- La UI muestra el origen de template aplicado.
- Existen pruebas automaticas de precedencia y fallback.
- Existe guia operativa en docs para soporte.

## 14) Restricciones y guardrails de implementacion
- No romper endpoints actuales de labels ni providers.
- No exponer secretos en responses.
- No depender de valores hardcodeados de merchant/agency/store.
- Siempre usar tenant efectivo resuelto por login ZKong cuando exista.

## 15) Entregables finales esperados
1. Código implementado por etapas, con PRs pequenos y testeables.
2. Migraciones aplicables en ambientes actuales.
3. Pruebas pasando en backend.
4. Build de frontend-administrator exitoso.
5. Documento final en docs con:
   - arquitectura final
   - decisiones tecnicas
   - limites conocidos
   - playbook operativo.

## 16) Instruccion de ejecucion para el agente
Implementa Etapa 0 y Etapa 1 primero. Al finalizar cada etapa:
- muestra diff de archivos tocados,
- lista riesgos residuales,
- actualiza la matriz de trazabilidad,
- propone el siguiente lote minimo de cambios.

No avances a la siguiente etapa si la anterior no cumple su criterio de salida.
