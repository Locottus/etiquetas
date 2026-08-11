# Requerimiento para GitHub Copilot — Plataforma Multi-Tenant de Gestión de Etiquetas Electrónicas (ESL)

## 1. Objetivo general

Evolucionar el proyecto existente hacia una **plataforma SaaS multi-tenant para administración y gestión de etiquetas electrónicas (ESL)**, utilizando ZKONG como proveedor/proveedor tecnológico de ESL, pero **sin exponer la plataforma ZKONG directamente a los clientes finales**.

La plataforma debe permitir que el propietario/administrador de la solución gestione múltiples empresas/clientes y que cada cliente administre exclusivamente sus propias:

- sucursales/localizaciones;
- etiquetas electrónicas (ESL);
- access points (AP);
- productos;
- templates;
- vinculaciones producto ↔ etiqueta;
- operaciones de actualización/refresco;
- usuarios y permisos.

La solución debe construirse sobre el proyecto existente y **no debe reiniciarse desde cero**. Antes de modificar código, Copilot debe realizar una auditoría técnica del estado actual del repositorio, identificar qué ya existe y continuar la implementación respetando la arquitectura, convenciones y componentes existentes cuando sean adecuados.

---

# 2. Estructura actual esperada del proyecto

El repositorio contiene o contendrá como mínimo:

```text
/
├── frontend-customer/
├── frontend-administrator/
├── backend/
├── encriptar/
└── ...
```

### `frontend-customer`

Portal web para los clientes finales.

Responsabilidades:

- login;
- dashboard;
- administración de productos;
- administración de etiquetas;
- asignación de etiquetas;
- consulta de estado;
- administración de sucursales;
- templates disponibles;
- operaciones sobre etiquetas;
- visualización de errores y operaciones pendientes;
- auditoría de las operaciones que correspondan al cliente.

### `frontend-administrator`

Portal interno del propietario de la plataforma.

Responsabilidades:

- administrar empresas/clientes;
- administrar usuarios;
- administrar sucursales;
- administrar inventario global de ESL;
- asignar ESL a empresas;
- administrar proveedores;
- administrar integración ZKONG;
- administrar templates;
- monitorear APs/ESLs;
- consultar logs y auditoría;
- administrar configuración;
- monitorear jobs y operaciones;
- controlar límites y capacidad contratada.

### `backend`

API principal Node.js.

Debe convertirse en la **capa de dominio y abstracción** entre los portales y ZKONG.

El frontend nunca debe conectarse directamente a ZKONG.

### `encriptar`

Contiene actualmente un script Python relacionado con autenticación/encriptación para obtener los datos necesarios para conectarse al API ZKONG.

Copilot debe:

1. estudiar primero el script existente;
2. documentar exactamente qué hace;
3. identificar qué información devuelve;
4. identificar cómo se utiliza para obtener autenticación contra ZKONG;
5. evitar duplicar lógica;
6. determinar la mejor forma de integrarlo al backend;
7. mantener secretos fuera del código fuente.

No modificarlo ni reemplazarlo sin comprender primero su funcionamiento.

---

# 3. REGLA PRINCIPAL: AUDITAR ANTES DE IMPLEMENTAR

Antes de realizar cualquier cambio, Copilot debe analizar exhaustivamente:

## Backend

- estructura de carpetas;
- framework utilizado;
- módulos;
- controllers;
- services;
- repositories;
- DTOs;
- entidades/models;
- middlewares;
- guards;
- autenticación;
- autorización;
- configuración;
- variables de entorno;
- logging;
- manejo de errores;
- integración actual con ZKONG;
- tests;
- migrations;
- ORM/query builder utilizado.

## Frontends

Analizar ambos:

```text
frontend-customer
frontend-administrator
```

Revisar:

- framework y versión;
- estructura;
- routing;
- autenticación;
- guards;
- interceptors;
- componentes;
- servicios;
- manejo de estado;
- UI library;
- estilos;
- manejo de errores;
- configuración de environments;
- build;
- tests.

## Base de datos

Existe una base de datos PostgreSQL desplegada en **AWS RDS**.

Copilot debe determinar a partir del backend/configuración existente:

- host/configuración;
- database;
- schema;
- ORM;
- migrations;
- tablas existentes;
- relaciones;
- constraints;
- índices;
- foreign keys;
- datos existentes;
- tabla de empresas;
- tabla de usuarios;
- relación empresa → usuarios.

**No asumir nombres de tablas ni columnas.**

La implementación debe partir de la estructura real encontrada.

---

# 4. REGLA CRÍTICA SOBRE LA BASE DE DATOS EXISTENTE

Existe una tabla de **empresas** que actualmente relaciona usuarios.

Esta relación es el punto de partida del modelo multi-tenant.

Copilot debe:

1. localizar la tabla real;
2. identificar su PK;
3. localizar la relación con usuarios;
4. identificar cómo se autentican los usuarios;
5. identificar si existen roles;
6. determinar si ya existe algún concepto equivalente a tenant;
7. reutilizar las estructuras existentes cuando sea correcto;
8. proponer migrations incrementales cuando falten entidades.

No crear una segunda tabla de empresas si la existente cumple esa responsabilidad.

El objetivo es evolucionar el modelo existente.

---

# 5. Modelo conceptual multi-tenant

La plataforma debe tratar cada empresa como un **Tenant**.

Conceptualmente:

```text
Platform
│
├── Company / Tenant A
│   ├── Users
│   ├── Locations
│   ├── Products
│   ├── ESL Devices
│   ├── Access Points
│   ├── Templates
│   ├── Bindings
│   └── Operations
│
├── Company / Tenant B
│   ├── Users
│   ├── Locations
│   ├── Products
│   ├── ESL Devices
│   ├── Access Points
│   ├── Templates
│   ├── Bindings
│   └── Operations
│
└── Platform Administration
```

Un cliente jamás debe poder consultar o modificar información de otro tenant.

---

# 6. Aislamiento multi-tenant

El aislamiento debe implementarse principalmente en backend.

No confiar en:

```text
tenantId enviado por Angular
companyId enviado por el usuario
storeId enviado por el frontend
```

como mecanismo de seguridad.

El backend debe determinar el tenant a partir del usuario autenticado.

Flujo conceptual:

```text
JWT
 ↓
User
 ↓
Company/Tenant
 ↓
Allowed Locations
 ↓
Allowed Resources
```

Todos los queries que correspondan a recursos tenant-scoped deben aplicar el aislamiento correspondiente.

Ejemplo conceptual:

```sql
SELECT *
FROM products
WHERE company_id = :authenticatedCompanyId;
```

No permitir:

```text
GET /companies/{otroTenantId}/products
```

si el usuario no tiene autorización explícita para acceder a ese tenant.

---

# 7. Roles

Diseñar o adaptar el sistema existente para soportar como mínimo:

## Plataforma

### SUPER_ADMIN

Acceso total.

Puede:

- administrar empresas;
- administrar usuarios;
- administrar inventario global;
- administrar integraciones;
- administrar ZKONG;
- administrar templates globales;
- consultar auditoría;
- configurar plataforma.

## Cliente

### COMPANY_ADMIN

Puede administrar su empresa.

### COMPANY_OPERATOR

Puede administrar:

- productos;
- etiquetas;
- bindings;
- operaciones autorizadas.

### COMPANY_VIEWER

Solo lectura.

Si ya existe un modelo de roles en el proyecto, reutilizarlo y evolucionarlo.

---

# 8. Abstracción del proveedor ESL

NO acoplar el dominio de negocio directamente a ZKONG.

Crear una capa de abstracción conceptual:

```text
ESL Domain
    │
    ▼
Provider Interface
    │
    ├── ZKONG Adapter
    │
    └── Future providers
```

Ejemplo conceptual:

```typescript
interface ESLProvider {
    authenticate(): Promise<void>;

    getDevices(...): Promise<ESLDevice[]>;

    getDevice(...): Promise<ESLDevice>;

    bindDevice(...): Promise<BindingResult>;

    batchBind(...): Promise<BatchOperationResult>;

    unbindDevice(...): Promise<OperationResult>;

    batchUnbind(...): Promise<BatchOperationResult>;

    refresh(...): Promise<OperationResult>;

    getTemplates(...): Promise<Template[]>;

    importTemplate(...): Promise<Template>;

    exportTemplate(...): Promise<Buffer>;

    enableTemplate(...): Promise<void>;

    disableTemplate(...): Promise<void>;

    getAccessPoints(...): Promise<AccessPoint[]>;

    getDeviceStatus(...): Promise<DeviceStatus>;
}
```

Los nombres pueden adaptarse al framework existente.

El objetivo es que el dominio no dependa de endpoints ZKONG.

---

# 9. Integración ZKONG

Utilizar como referencia la documentación proporcionada:

```text
Zkong Api 3.2.pdf
```

La documentación contiene, entre otros:

- autenticación;
- productos;
- ESL;
- binding;
- batch binding;
- unbinding;
- AP;
- estados;
- templates;
- importación de templates;
- exportación de templates;
- enable/disable de templates;
- stores;
- callbacks;
- operaciones relacionadas con permisos.

La documentación indica que existen operaciones de:

```text
Product synchronization
Equipment operation
Binding
Batch binding
Batch unbinding
AP management
ESL query/status
Template import
Template export
Template enable
Template disable
Store template query
```

No inventar endpoints que no estén documentados.

Cuando la API documentada no cubra una funcionalidad requerida, dejarla explícitamente marcada como:

```text
NOT_DOCUMENTED
```

y no simular una implementación.

---

# 10. Identificadores externos

Nunca utilizar directamente un ID ZKONG como PK principal del dominio.

Ejemplo:

```text
ESL
-----------------------
id                  UUID interno
company_id          UUID
location_id         UUID
provider             ZKONG
provider_device_id   ID externo
barcode              ...
mac_address         ...
serial_number       ...
model                ...
status               ...
```

Lo mismo aplica para:

- merchantId;
- storeId;
- templateId;
- ESL ID;
- AP ID;
- cualquier identificador ZKONG.

Esto permitirá cambiar de proveedor posteriormente.

---

# 11. Inventario de etiquetas

Crear o evolucionar una entidad equivalente a:

```text
ESLDevice
```

Debe permitir conocer:

- propietario/tenant;
- ubicación;
- proveedor;
- identificador externo;
- barcode;
- MAC;
- serial;
- modelo;
- tamaño;
- resolución;
- hardware type;
- estado;
- batería;
- estado de conexión;
- fecha de incorporación;
- fecha de asignación;
- fecha de instalación;
- estado de inventario.

Estados recomendados:

```text
AVAILABLE
RESERVED
ASSIGNED
INSTALLED
ONLINE
OFFLINE
DAMAGED
RETIRED
```

No introducir estados duplicados si ya existe un modelo equivalente.

---

# 12. Inventario global

El administrador de la plataforma debe poder manejar:

```text
Inventario global
│
├── Disponible
├── Reservado
├── Asignado
├── Instalado
├── Dañado
└── Retirado
```

Ejemplo:

```text
Total: 10,000 ESL

Cliente A: 1,000
Cliente B: 2,000
Cliente C: 500

Disponible: 6,500
```

La plataforma debe saber quién es el propietario lógico de cada dispositivo.

---

# 13. Locations / Stores

Una empresa puede tener múltiples ubicaciones:

```text
Company
│
├── Store A
├── Store B
└── Store C
```

Cada location debe poder mapearse con el `storeId` del proveedor cuando corresponda.

Modelo conceptual:

```text
Location
-----------------
id
company_id
name
address
provider
provider_store_id
status
```

No asumir que `storeId` ZKONG es equivalente al ID interno.

---

# 14. Access Points

Administrar APs como recursos asociados a una ubicación.

Debe ser posible:

- listar;
- consultar estado;
- identificar MAC;
- conocer ubicación;
- consultar proveedor;
- conocer último estado conocido;
- detectar offline;
- detectar problemas de comunicación.

El documento ZKONG incluye operaciones para agregar/eliminar AP y consultar información/estado.

Implementarlas solamente después de verificar exactamente los endpoints y parámetros existentes.

---

# 15. Productos

El producto debe pertenecer al tenant:

```text
Company
   │
   └── Product
```

Debe contemplar como mínimo los campos que el proveedor maneja, según corresponda:

- barcode;
- SKU;
- product code;
- title;
- short title;
- category;
- brand;
- origin;
- unit;
- specification;
- original price;
- selling price;
- member price;
- stock;
- QR;
- NFC;
- promotion;
- custom fields.

El API ZKONG documentado contempla estos conceptos para el binding/importación de productos.

No crear todos los campos obligatoriamente si el proyecto existente tiene un modelo de producto diferente. Diseñar una extensión compatible.

---

# 16. Binding producto ↔ ESL

El binding debe ser una entidad propia de la plataforma.

Conceptualmente:

```text
Product
   │
   │ binding
   ▼
ESLDevice
```

Debe registrar:

- company;
- location;
- product;
- ESL;
- template;
- fecha de binding;
- usuario que ejecutó;
- proveedor;
- estado;
- última operación;
- errores.

No depender únicamente del binding almacenado por ZKONG.

Tu base de datos debe mantener el estado lógico de la plataforma.

---

# 17. Operaciones asíncronas

Las operaciones contra ZKONG deben diseñarse como operaciones potencialmente asíncronas.

No asumir:

```text
request → ZKONG → ESL actualizada inmediatamente
```

Diseñar:

```text
API
 ↓
Operation
 ↓
Queue
 ↓
Worker
 ↓
ZKONG
 ↓
Result
 ↓
Database
```

Operaciones:

```text
BIND
UNBIND
BATCH_BIND
BATCH_UNBIND
REFRESH
UPDATE_PRICE
RESTART
FLASH
IMPORT_TEMPLATE
ENABLE_TEMPLATE
DISABLE_TEMPLATE
```

Solo implementar las que correspondan al API disponible.

---

# 18. Queue / Jobs

Si el backend ya tiene una solución de jobs/queue, reutilizarla.

Si no existe, evaluar una solución adecuada para AWS y Node.js, preferentemente desacoplada del request HTTP.

Para AWS, evaluar:

```text
SQS
```

como mecanismo de cola.

No introducir infraestructura innecesaria sin revisar primero la arquitectura existente.

Los jobs deben soportar:

- retry;
- exponential backoff;
- idempotencia;
- timeout;
- dead-letter queue;
- logging;
- correlation ID;
- tenant ID;
- provider;
- external resource ID.

---

# 19. Idempotencia

Las operaciones críticas deben ser idempotentes.

Ejemplo:

```text
bind device A to product B
```

Si el mismo job se ejecuta dos veces, no debe crear dos bindings lógicos.

Utilizar:

```text
idempotency_key
```

o constraint único equivalente.

---

# 20. Auditoría

Registrar operaciones importantes:

```text
AuditLog
-----------------
id
company_id
user_id
action
resource_type
resource_id
provider
provider_operation
request_id
correlation_id
result
error
created_at
```

Auditar como mínimo:

- login relevante;
- cambios de usuarios;
- cambios de roles;
- creación de empresa;
- asignación de ESL;
- binding;
- unbinding;
- cambios de precio;
- importación de templates;
- enable/disable de templates;
- cambios de configuración;
- operaciones administrativas.

No guardar secretos ni tokens en logs.

---

# 21. Autenticación ZKONG

Estudiar primero el contenido de:

```text
/encriptar
```

El script Python actual realiza el proceso necesario para obtener autenticación/conexión con ZKONG.

Antes de migrarlo:

- documentar flujo;
- identificar RSA/public key;
- identificar credenciales;
- identificar token;
- identificar expiración;
- identificar endpoints;
- determinar si puede integrarse en Node.js;
- determinar si existe una dependencia Python real.

Preferencia:

```text
Node.js backend
       │
       ▼
ZKONG Authentication Service
```

Si el proceso criptográfico puede implementarse correctamente en Node.js, migrarlo de forma controlada.

Si no, mantener el script Python como componente aislado hasta disponer de una justificación técnica para reemplazarlo.

---

# 22. Secret management

Nunca almacenar:

```text
password
token
private key
RSA secret
ZKONG credentials
RDS password
```

en:

```text
source code
Git
Angular
database
logs
```

Evaluar integración con:

```text
AWS Secrets Manager
```

o el mecanismo de secretos ya utilizado por el proyecto.

El frontend nunca debe conocer credenciales ZKONG.

---

# 23. Templates

Crear una abstracción propia de templates.

Conceptualmente:

```text
Template
----------------
id
company_id nullable
name
description
provider
provider_template_id
width
height
resolution
hardware_type
scene
version
status
definition
preview
created_by
updated_by
```

Debe existir diferencia entre:

```text
GLOBAL TEMPLATE
```

y:

```text
TENANT TEMPLATE
```

El administrador puede publicar templates globales.

Los clientes pueden utilizar templates habilitados para ellos.

---

# 24. Template Designer

No asumir que la API ZKONG permite construir gráficamente un template mediante JSON.

La documentación disponible confirma:

- importación de templates;
- exportación;
- habilitación;
- deshabilitación;
- consulta.

Pero no documenta un endpoint genérico del tipo:

```text
create template from JSON elements
```

Por tanto:

1. primero exportar un template real desde ZKONG;
2. analizar el ZIP/formato real;
3. determinar si es viable generar archivos compatibles;
4. solamente después construir un editor visual.

El diseño interno de tu plataforma NO debe depender del formato propietario ZKONG.

Ejemplo:

```json
{
  "canvas": {
    "width": 250,
    "height": 122
  },
  "elements": [
    {
      "type": "text",
      "field": "itemTitle",
      "x": 10,
      "y": 10
    },
    {
      "type": "price",
      "field": "price",
      "x": 100,
      "y": 50
    }
  ]
}
```

Esto es un modelo conceptual, no una afirmación de que ZKONG acepte este JSON.

---

# 25. Provider Adapter

Crear una separación clara:

```text
domain/
providers/
    eslint-provider.interface.ts

providers/zkong/
    zkong-auth.service.ts
    zkong-client.ts
    zkong-device.service.ts
    zkong-product.service.ts
    zkong-template.service.ts
    zkong-store.service.ts
    zkong-ap.service.ts
    zkong-mapper.ts
```

Adaptar esta estructura al framework real detectado durante la auditoría.

---

# 26. API propia

El frontend debe consumir exclusivamente endpoints propios.

Ejemplos conceptuales:

```text
GET    /api/v1/customers
GET    /api/v1/locations
GET    /api/v1/products
GET    /api/v1/esl
POST   /api/v1/esl/assign
POST   /api/v1/esl/bind
POST   /api/v1/esl/batch-bind
POST   /api/v1/esl/unbind
GET    /api/v1/templates
POST   /api/v1/templates
POST   /api/v1/templates/:id/publish
GET    /api/v1/operations
```

Los endpoints finales deben seguir las convenciones existentes del backend.

---

# 27. Frontend Customer

Crear o evolucionar:

```text
frontend-customer/
```

Módulos sugeridos:

```text
Dashboard
Products
ESL Devices
Locations
Templates
Bindings
Operations
Users
Profile
```

Dashboard:

```text
Total ESL
Online
Offline
Available
Assigned
Products
Pending operations
Failed operations
```

Debe mostrar estados claros y no exponer IDs internos del proveedor salvo que sea necesario para soporte.

---

# 28. Frontend Administrator

Crear o evolucionar:

```text
frontend-administrator/
```

Módulos:

```text
Dashboard
Companies
Users
Locations
ESL Inventory
ESL Providers
ZKONG Configuration
Templates
APs
Operations
Jobs
Audit
System Configuration
```

El administrador debe poder:

```text
Crear empresa
 ↓
Crear/asignar usuarios
 ↓
Crear ubicación
 ↓
Asignar ESL
 ↓
Asignar AP
 ↓
Configurar proveedor
 ↓
Provisionar
```

---

# 29. Provisioning

Diseñar un flujo formal de provisioning.

Ejemplo:

```text
1. Registrar empresa
2. Crear usuario administrador
3. Crear ubicación
4. Registrar configuración del proveedor
5. Registrar/descubrir ESL
6. Importar ESL al inventario interno
7. Asignar ESL al tenant
8. Asociar ESL con location
9. Registrar AP
10. Validar conectividad
11. Importar/publicar templates
12. Importar productos
13. Crear bindings
14. Verificar estado
```

Cada paso debe poder fallar y ser reintentado.

No implementar un proceso monolítico imposible de reanudar.

---

# 30. Modelo comercial

La arquitectura debe permitir posteriormente manejar:

```text
Subscription
Plan
ESL quota
Location quota
User quota
Feature flags
```

Ejemplo:

```text
Plan Business
-----------------
max_esl = 5000
max_locations = 10
max_users = 50
templates = true
api_access = true
```

No es obligatorio implementar billing completo en la primera fase, pero el modelo debe evitar bloquearlo.

---

# 31. ZKONG como proveedor interno

La plataforma debe poder manejar la posibilidad de que una cuenta ZKONG sea utilizada para múltiples clientes.

Por tanto, evaluar:

```text
ProviderAccount
-----------------
id
provider
name
credentials_reference
status
license_limit
used_capacity
```

y relación:

```text
ProviderAccount
      │
      ├── Tenant A
      ├── Tenant B
      └── Tenant C
```

o, si la cuenta ZKONG requiere aislamiento por merchant/store:

```text
ProviderAccount
      │
      ├── Merchant
      │      ├── Tenant A
      │      └── Tenant B
      │
      └── Merchant
             └── Tenant C
```

Copilot debe verificar contra el API y el modelo real antes de fijar esta estructura.

---

# 32. Licenciamiento ZKONG

La documentación muestra que existen límites de cantidad de etiquetas vinculadas por merchant.

Esto debe tratarse como una restricción externa del proveedor.

Crear capacidad para registrar:

```text
provider_license_limit
provider_used_capacity
```

y evitar que el sistema prometa al cliente una capacidad que el proveedor no permite.

Cuando sea posible, mostrar:

```text
ESL contratadas
ESL asignadas
ESL disponibles
Límite del proveedor
```

---

# 33. Manejo de errores del proveedor

No devolver directamente al cliente mensajes técnicos crudos de ZKONG.

Crear un mapper:

```text
ZKONG error
      ↓
ProviderError
      ↓
DomainError
      ↓
Customer-safe message
```

Mantener el código original del proveedor en logs/auditoría.

Ejemplo:

```text
Provider:
13030

Internal:
ESL_BINDING_FAILED

Customer:
"No fue posible vincular la etiqueta. La etiqueta puede estar
fuera de cobertura o ya vinculada."
```

---

# 34. Observabilidad

Implementar:

- structured logging;
- correlation ID;
- request ID;
- tenant ID;
- provider operation ID;
- métricas;
- health checks;
- errores;
- duración de llamadas externas;
- retries;
- jobs pendientes.

Nunca loggear:

- passwords;
- tokens;
- private keys;
- Authorization headers;
- credenciales.

---

# 35. Seguridad

Aplicar como mínimo:

- OWASP API Security;
- input validation;
- DTO validation;
- authorization server-side;
- tenant isolation;
- RBAC;
- rate limiting;
- CORS correcto;
- CSRF donde aplique;
- secure headers;
- secrets management;
- encryption in transit;
- encryption at rest;
- audit logs;
- SQL injection prevention;
- protección contra IDOR;
- protección contra mass assignment;
- validación de archivos;
- límites de upload;
- antivirus/scanning si se habilitan archivos externos.

---

# 36. Upload de templates

Si se implementa importación:

- validar MIME;
- validar extensión;
- limitar tamaño;
- almacenar temporalmente;
- escanear;
- no ejecutar archivos;
- no confiar en nombre de archivo;
- generar nombre interno;
- almacenar en S3 si la arquitectura lo requiere;
- registrar checksum;
- auditar usuario/tenant.

---

# 37. API versioning

Mantener:

```text
/api/v1
```

o el mecanismo de versionado que ya exista.

No romper contratos existentes.

---

# 38. Base de datos y migrations

Todas las modificaciones de PostgreSQL deben hacerse mediante migrations.

No modificar producción manualmente.

Antes de crear una migration:

1. revisar schema real;
2. detectar tablas existentes;
3. detectar relaciones;
4. detectar datos existentes;
5. evaluar impacto;
6. crear migration reversible cuando sea posible.

No eliminar datos existentes.

---

# 39. Índices

Evaluar índices para:

```text
company_id
location_id
provider
provider_device_id
barcode
serial_number
mac_address
status
created_at
```

y combinaciones frecuentes.

Especialmente:

```text
(company_id, status)
(company_id, location_id)
(company_id, barcode)
```

No crear índices innecesarios; basarse en queries reales.

---

# 40. Concurrencia

Evitar doble asignación de una ESL.

Ejemplo:

```text
Usuario A → asigna ESL 001
Usuario B → asigna ESL 001
```

Debe ganar una sola operación.

Utilizar:

- unique constraints;
- transactions;
- optimistic locking;
- row locking;
- idempotency.

Según el caso.

---

# 41. Frontend security

El frontend no debe decidir:

```text
companyId
role
permissions
provider credentials
provider token
```

El backend debe ser la autoridad.

Los guards Angular son UX/security defense-in-depth, pero nunca sustituyen autorización backend.

---

# 42. Testing

Agregar o mantener:

## Unit tests

Para:

- services;
- mappers;
- provider adapter;
- authorization;
- tenant resolution;
- validation.

## Integration tests

Para:

- PostgreSQL;
- repositories;
- API;
- authentication.

## Provider tests

Mock de ZKONG:

```text
ZKONG success
ZKONG timeout
ZKONG 401
ZKONG 500
ZKONG business error
ZKONG rate limit
```

## E2E

Flujo mínimo:

```text
Admin crea empresa
 ↓
Admin crea usuario
 ↓
Admin asigna ESL
 ↓
Cliente inicia sesión
 ↓
Cliente ve solamente sus ESL
 ↓
Cliente crea/importa producto
 ↓
Cliente realiza binding
 ↓
Backend genera job
 ↓
ZKONG adapter ejecuta operación
 ↓
Estado actualizado
```

---

# 43. Migración segura del proyecto actual

Copilot debe seguir esta estrategia:

### Fase 0 — Discovery

No modificar código.

Entregar un reporte:

```text
PROJECT_STATUS.md
```

con:

- stack;
- arquitectura;
- módulos;
- DB;
- tablas;
- endpoints;
- auth;
- ZKONG integration;
- gaps;
- riesgos.

### Fase 1 — Foundation

- tenant resolution;
- roles;
- permissions;
- domain model;
- migrations;
- provider abstraction.

### Fase 2 — ZKONG Adapter

- authentication;
- devices;
- stores;
- products;
- bindings;
- templates;
- APs;
- status.

### Fase 3 — Admin Portal

- companies;
- users;
- inventory;
- provisioning;
- providers.

### Fase 4 — Customer Portal

- dashboard;
- products;
- ESL;
- locations;
- templates;
- bindings.

### Fase 5 — Async operations

- queue;
- workers;
- retry;
- idempotency;
- audit.

### Fase 6 — Templates

Primero analizar formato real de exportación ZKONG.

Después decidir si se puede implementar diseñador visual.

### Fase 7 — Hardening

- security;
- observability;
- performance;
- testing;
- documentation.

---

# 44. Regla de implementación para Copilot

Antes de escribir código, Copilot debe:

1. inspeccionar el repositorio;
2. identificar qué existe;
3. identificar qué falta;
4. evitar duplicaciones;
5. explicar brevemente el plan;
6. implementar por fases;
7. mantener compilación/build funcionando;
8. ejecutar tests;
9. crear migrations;
10. actualizar documentación.

No realizar una reescritura masiva.

No eliminar código existente salvo que exista una razón documentada.

No inventar endpoints ZKONG.

No inventar tablas existentes.

No inventar credenciales.

No inventar funcionalidades no soportadas por la documentación.

---

# 45. Definition of Done

Una funcionalidad se considera terminada cuando:

- backend implementado;
- validación implementada;
- autorización implementada;
- tenant isolation verificado;
- migration creada cuando corresponda;
- tests agregados;
- logs adecuados;
- errores controlados;
- frontend conectado;
- documentación actualizada;
- build exitoso;
- tests exitosos.

---

# 46. Primera tarea que debe ejecutar Copilot

NO empezar creando nuevas tablas o módulos inmediatamente.

Primero ejecutar una auditoría completa.

Crear:

```text
docs/PROJECT_STATUS.md
```

Debe contener:

```text
1. Stack actual
2. Arquitectura actual
3. Estructura de carpetas
4. Backend
5. frontend-customer
6. frontend-administrator
7. Base de datos
8. Tabla empresas
9. Relación empresas ↔ usuarios
10. Autenticación
11. Roles
12. ZKONG integration existente
13. Script encriptar
14. Variables de entorno
15. AWS/RDS
16. Migrations
17. Tests
18. Gaps
19. Riesgos
20. Plan de implementación
```

No comenzar la siguiente fase hasta haber documentado correctamente el estado actual.

---

# 47. Entregables esperados

Durante la implementación mantener documentación:

```text
docs/
├── PROJECT_STATUS.md
├── ARCHITECTURE.md
├── MULTI_TENANCY.md
├── SECURITY.md
├── ZKONG_INTEGRATION.md
├── ESL_DOMAIN.md
├── TEMPLATE_ARCHITECTURE.md
├── PROVISIONING.md
├── OPERATIONS.md
├── DATABASE.md
├── API.md
└── DEPLOYMENT.md
```

---

# 48. Arquitectura objetivo

La arquitectura objetivo conceptual es:

```text
                       ┌──────────────────────┐
                       │      Customers       │
                       └──────────┬───────────┘
                                  │
                                  ▼
                    ┌──────────────────────────┐
                    │   frontend-customer      │
                    └────────────┬─────────────┘
                                 │
                                 │
                       ┌─────────▼─────────┐
                       │                   │
                       │   Backend API     │
                       │     Node.js       │
                       │                   │
                       └─────────┬─────────┘
                                 │
       ┌─────────────────────────┼──────────────────────────┐
       │                         │                          │
       ▼                         ▼                          ▼
 Tenant Domain             ESL Domain                Product Domain
       │                         │                          │
       └─────────────────────────┼──────────────────────────┘
                                 │
                                 ▼
                         Provider Abstraction
                                 │
                                 ▼
                         ┌───────────────┐
                         │ ZKONG Adapter │
                         └───────┬───────┘
                                 │
                                 ▼
                           ZKONG Cloud API
                                 │
                                 ▼
                         AP / ESL Hardware


                    ┌──────────────────────────┐
                    │ frontend-administrator   │
                    └────────────┬─────────────┘
                                 │
                                 ▼
                          Backend Admin APIs
```

---

# 49. Principio de negocio fundamental

La plataforma propia es el **sistema de registro de negocio**.

ZKONG es el **sistema de ejecución/proveedor de hardware ESL**.

Por tanto:

```text
Nuestra DB
    =
    verdad comercial

ZKONG
    =
    proveedor operativo externo
```

La plataforma debe poder continuar funcionando como sistema administrativo aunque temporalmente ZKONG esté:

- caído;
- lento;
- sin conexión;
- rechazando operaciones;
- con rate limit.

Las operaciones deben quedar registradas como pendientes/fallidas y ser reintentables.

---

# 50. Resultado esperado

Al finalizar las fases iniciales, el administrador debe poder:

```text
Crear empresa
    ↓
Crear usuarios
    ↓
Crear sucursal
    ↓
Registrar/asignar ESL
    ↓
Registrar AP
    ↓
Configurar proveedor
    ↓
Provisionar
```

Y el cliente debe poder:

```text
Login
 ↓
Dashboard
 ↓
Productos
 ↓
Etiquetas
 ↓
Asignar etiqueta
 ↓
Seleccionar template
 ↓
Actualizar producto/precio
 ↓
Enviar actualización
 ↓
Ver estado de operación
```

Todo esto debe ocurrir desde los portales propios, sin requerir que el cliente acceda directamente al portal ZKONG.

---

# 51. Consideración especial sobre el API ZKONG

La documentación disponible es la versión:

```text
ZKONG API 3.2
Fecha indicada en el documento: 2024-04-10
```

Copilot debe tratar esta documentación como la referencia disponible para la implementación, pero debe distinguir entre:

```text
DOCUMENTADO
```

y:

```text
NO DOCUMENTADO
```

Si una operación necesaria no está documentada:

1. no inventarla;
2. documentar el gap;
3. buscar si ya existe implementación en el repositorio;
4. dejar una interfaz/abstracción preparada;
5. solicitar confirmación o documentación adicional cuando sea necesario.

---

# 52. Instrucción final para Copilot

Actúa como **Software Architect + Senior Full Stack Engineer + AWS Engineer + Security Engineer**.

No hagas una implementación superficial.

Primero comprende el proyecto existente.

Después evoluciona la plataforma hacia una arquitectura:

```text
Multi-Tenant
Secure
Provider-Agnostic
Event/Job Oriented
Auditable
Scalable
AWS-ready
```

La prioridad es preservar el trabajo existente y evolucionarlo de forma incremental.

La solución debe estar preparada para administrar:

```text
N empresas
×
N sucursales
×
N productos
×
N etiquetas ESL
```

sin mezclar información entre clientes.

La arquitectura debe permitir que mañana se pueda reemplazar o agregar un proveedor ESL sin reescribir el dominio principal.

**No implementar funcionalidades ficticias. No asumir el formato interno de templates ZKONG. No exponer credenciales ZKONG. No confiar en tenant IDs enviados por el frontend. No modificar producción directamente.**

Empieza exclusivamente con:

```text
FASE 0 — DISCOVERY / AUDITORÍA
```

y genera:

```text
docs/PROJECT_STATUS.md
```

Antes de pasar a la implementación, utiliza ese documento como base para determinar las siguientes modificaciones reales necesarias en el repositorio.
