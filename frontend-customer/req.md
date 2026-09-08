# Requerimiento: Personalización de textos de interfaz por empresa, portal e idioma

## 1. Propósito

Permitir que un administrador pueda personalizar los textos visibles de la interfaz para una empresa concreta, en un idioma concreto y en un portal concreto, sin alterar la lógica ni los datos operativos del sistema.

Esta funcionalidad aplica únicamente a textos de UI: encabezados, etiquetas, mensajes de ayuda, botones, placeholders, títulos de módulos y mensajes de estado. No modifica la entidad de negocio `Etiqueta`, `Articulo`, `Tienda`, ni otros modelos de negocio ni los códigos de integración con ZKONG o servicios externos.

La solución debe integrarse con el diseño actual del proyecto: backend Express + Prisma + PostgreSQL, frontend de administrador y frontend de empresa desarrollados en Angular, y dos servicios de localización ya reutilizados en ambos frontends.

## 2. Contexto técnico real del proyecto

### 2.1 Backend

El backend actual expone rutas agrupadas por módulo bajo `backend/src/modules/...` y las registra desde `backend/src/app.js`.

- Se usa `express` y `prisma` con PostgreSQL.
- El esquema Prisma define modelos como `Empresa`, `Usuario`, `Tienda`, `Articulo`, `Etiqueta`, entre otros.
- El modelo `Usuario` ya incluye `esAdministrador`/`es_administrador`, con el JWT entregando ese valor para autorización.
- El backend ya implementa:
  - `authenticateJwt`
  - `requireAdmin`
  - `requireTenantAccess`
  - `requireTenantOwnership`

Esto permite centralizar la validación del permiso en backend, sin depender de lógica de interfaz.

### 2.2 Frontends

El proyecto tiene dos Angular frontends:

- `frontend-administrator`
- `frontend-customer`

Ambos ya cuentan con un `LocalizationService` con textos base en los idiomas `en`, `es`, `fr` y `pt`, y con llamadas del tipo `locale.t('key')` o equivalente.

La idea de esta funcionalidad es mantener la base de traducciones en `LocalizationService` y guardar solo excepciones por empresa, portal, idioma y módulo en base de datos.

### 2.3 Relación con la empresa y el usuario

El sistema ya tiene la relación de usuario a empresa y la validación de acceso por tenant. El usuario autenticado puede ser administrador o usuario de empresa. La empresa se identifica con `empresa_id`/`empresaId`, y el control de acceso debe respetar la regla ya establecida por `requireTenantOwnership`.

## 3. Objetivo funcional

Se debe permitir que los textos de interfaz se personalicen por:

- empresa
- portal (`customer` o `administrator`)
- idioma (`en`, `es`, `fr`, `pt`)
- módulo
- clave de texto

La personalización solo afecta la vista; no afecta la lógica de negocio ni los contenidos de la base de datos ni los datos de integración.

El flujo debe cumplir:

1. El administrador puede consultar y gestionar los textos de un módulo.
2. El portal de empresa solo puede consumir textos para su empresa y portal `customer`.
3. Si no existe personalización, se usa el texto base del `LocalizationService`.
4. Si la personalización falla o no está disponible, la app continúa mostrando los textos base.

## 4. Alcance funcional

### 4.1 Portal Administrador

El administrador podrá, desde `frontend-administrator`:

1. Seleccionar empresa, portal, idioma y módulo.
2. Ver el catálogo disponible para ese módulo.
3. Comparar texto base vs. texto personalizado.
4. Crear o actualizar una personalización.
5. Eliminar una personalización para volver al texto base.
6. Previsualizar el resultado de cada texto antes de guardar.
7. Iniciar la empresa con textos base o clonar desde otra empresa para el portal elegido.

En este proyecto, los módulos que se consideran prioritarios son:

- `labels`
- `products`
- `stores`
- `dashboard`
- `files`

La edición se restringe a claves ya autorizadas dentro del catálogo del portal correspondiente. No se admiten claves arbitrarias.

### 4.2 Portal Empresa

`frontend-customer` debe consultar personalizaciones para:

- la empresa autenticada
- `portal = customer`
- el idioma activo del `LocalizationService`
- el módulo actual

El portal de empresa no mostrará ni permitirá administrar personalizaciones. Solo consumirá texto resuelto en la interfaz ya existente.

### 4.3 Regla de precedencia

Para una clave `K`, empresa `E`, portal `P`, idioma `I` y módulo `M`, el texto final se resuelve así:

$$
texto(E, P, I, M, K) =
\begin{cases}
personalizacion(E, P, I, M, K), & \text{si existe} \\
textoBase(I, M, K), & \text{en cualquier otro caso}
\end{cases}
$$

Reglas:

- La prioridad es personalización > base.
- Se usa el idioma actual del `LocalizationService`, no una propiedad fija de la empresa.
- Un cambio de idioma debe recargar el resolver sin recargar la página completa.
- La personalización no puede cambiar nombres de parámetros ni eliminar placeholders válidos del texto base.
- Si el API falla, la app usa el texto base y no bloquea la pantalla.

## 5. Modelo de datos

Se debe crear la entidad `PersonalizacionTextoUi` y su tabla `personalizacion_texto_ui`.

| Campo | Tipo | Regla |
|---|---|---|
| `id` | UUID | Identificador primario. |
| `empresa_id` | UUID | FK a `empresa`, con eliminación en cascada. |
| `portal` | varchar(20) | Solo `customer` o `administrator`. |
| `idioma` | varchar(2) | Solo `en`, `es`, `fr` o `pt`. |
| `modulo` | varchar(60) | Módulo permitido del catálogo del portal. |
| `clave` | varchar(120) | Clave válida del catálogo de traducciones. |
| `texto` | varchar(500) | Texto visible personalizado, obligatorio, sin HTML. |
| `fecha_creacion` | timestamptz | Timestamp automático. |
| `fecha_actualizacion` | timestamptz | Se actualiza en cada cambio. |

Restricciones:

- Índice único sobre `(empresa_id, portal, idioma, modulo, clave)`.
- Índice de consulta sobre `(empresa_id, portal, idioma, modulo)`.
- El backend debe validar `portal`, `idioma`, `modulo` y `clave` antes de persistir.
- No se guarda una copia completa del catálogo; solo se persisten excepciones.
- Restablecer elimina la fila. No se implementa estado inactivo.

### 5.1 Relación con Prisma

Debe agregarse la relación con `Empresa` en `backend/prisma/schema.prisma`:

- `Empresa` tiene muchas `PersonalizacionTextoUi`.
- `PersonalizacionTextoUi` pertenece a una `Empresa`.

Esto permite el borrado en cascada y la consulta por empresa sin mezclar con otros módulos.

## 6. Catálogos canónicos

Se requieren dos catálogos versionados:

- `frontend-customer` catalog
- `frontend-administrator` catalog

Cada catálogo define, por clave:

- módulo
- clave
- tipo de texto
- placeholders permitidos
- reglas de validación

La regla clave es que no se mezclan claves ni placeholders de ambos frontends. Cada portal debe tener su propio catálogo y su propio conjunto de claves permitidas.

El backend debe usar el manifest del portal solicitado para:

- validar `modulo`
- validar `clave`
- validar placeholders
- evitar que un módulo de un portal use claves del otro

El administrador usa este catálogo para:

- mostrar el tipo de editor adecuado
- saber si el texto requiere `input` o `textarea`
- validar cómo se ve el contenido antes de guardar

## 7. Contrato API

Base: `/api/v1/ui-text-customizations`

Todas las rutas deben usar `authenticateJwt`.

| Método y ruta | Acceso | Resultado |
|---|---|---|
| `GET /?empresaId=&portal=&idioma=&modulo=` | Admin o mismo tenant | Devuelve personalizaciones del alcance solicitado. |
| `GET /catalog?empresaId=&portal=&modulo=&idioma=` | Solo administrador | Devuelve el catálogo autorizado y la personalización vigente. |
| `PUT /` | Solo administrador | Crea o actualiza una combinación `empresa + portal + idioma + modulo + clave`. |
| `DELETE /:id` | Solo administrador | Elimina la excepción y restaura el texto base. |
| `POST /clone` | Solo administrador | Clona personalizaciones de una empresa origen a una destino vacía, en transacción. |

### 7.1 Body del `PUT /`

```json
{
  "empresaId": "uuid",
  "portal": "customer",
  "idioma": "es",
  "modulo": "products",
  "clave": "productsTitle",
  "texto": "Catálogo comercial"
}
```

### 7.2 Body del `POST /clone`

```json
{
  "empresaOrigenId": "uuid",
  "empresaDestinoId": "uuid",
  "portal": "customer"
}
```

### 7.3 Reglas del API

- Rechazar UUID inválido.
- Rechazar portales, idiomas y módulos no permitidos.
- Rechazar claves desconocidas para el portal.
- Rechazar HTML y textos vacíos o con más de 500 caracteres.
- Validar placeholders contra el texto base del catálogo.
- `requireAdmin` en `GET /catalog`, `PUT`, `DELETE` y `POST /clone`.
- `requireTenantAccess` + `requireTenantOwnership` en consultas de consumo de tenant.
- `POST /clone` debe ejecutarse en una transacción de Prisma.
- La respuesta debe seguir el formato del proyecto: `{ success, data, requestId }`.
- Errores normalizados en un formato coherente con el resto del backend.

## 8. Integración frontend

### 8.1 Servicio compartido

Debe existir un servicio `UiTextCustomizationService` en ambos frontends con estas responsabilidades:

1. Cargar personalizaciones por empresa, portal, idioma y módulo.
2. Guardar caché por combinación `empresaId:portal:idioma:modulo`.
3. Invalidar o reemplazar caché luego de una operación administrativa.
4. Resolver texto con prioridad:
   - override
   - texto base de `LocalizationService`

No debe reemplazarse `LocalizationService`; solo debe añadirse una capa de resolución para claves autorizadas por módulo.

### 8.2 Administrador

Agregar una vista protegida para personalización de textos. Debe incluir:

- selector de empresa, portal, idioma y módulo
- tabla con `clave`, `tipo`, `texto base`, `texto personalizado`, `estado` y acciones
- edición por fila o panel lateral
- validación local y previsualización
- guardar y restablecer
- estados de carga, vacío, error, sin empresa y acceso no autorizado
- búsqueda por clave y filtro por `base`/`personalizado`
- flujo de inicialización para empresa sin personalizaciones

Debe respetar el UX del proyecto Angular actual y los estilos del portal administrador.

### 8.3 Empresa

El portal de empresa ya consume las personalizaciones en los módulos más visibles:

- `labels`
- `products`

Y también en los módulos secundarios que comparten el mismo patrón:

- `stores`
- `dashboard`
- `files`

La llamada al servicio para el frontend de empresa debe ir siempre con `portal=customer` y el contexto de la empresa autenticada.

La interfaz debe mostrar primero el texto base y luego actualizarlo con la personalización cuando llegue la respuesta. Si falla, todo sigue funcionando con base local.

## 9. Seguridad y auditoría

- La autorización debe estar en backend; ocultar botones en Angular no es suficiente.
- Los administradores pueden editar personalizaciones de cualquier empresa activa.
- Los usuarios de empresa solo pueden consumir su empresa y `portal=customer`.
- Todo cambio debe registrarse en auditoría con:
  - usuario
  - empresa
  - idioma
  - módulo
  - clave
  - valor anterior
  - valor nuevo
  - fecha
  - `requestId`
- No se deben guardar textos personalizados en JWT ni en ubicaciones de secrets.

## 10. Entregables técnicos

1. Migración Prisma para `personalizacion_texto_ui`.
2. Módulo backend con rutas, servicio, repositorio y validaciones.
3. Registro del módulo en `backend/src/app.js`.
4. Pruebas backend para validación, unicidad, autorización y fallback.
5. Servicio de override en ambos frontends.
6. Página de administración en `frontend-administrator`.
7. Integración en `frontend-customer` para módulos iniciales.
8. Catálogos canónicos por portal y manejo de placeholders.
9. Casos de clonación e inicialización de empresa nueva.

## 11. Criterios de aceptación

1. Un administrador crea un texto personalizado para `productsTitle` en español y la empresa A lo ve al abrir Productos.
2. La misma empresa ve el texto base en los otros idiomas mientras no haya override.
3. Una empresa B no ve la personalización de A.
4. Un usuario sin `es_administrador` recibe `403` al intentar `PUT` o `DELETE` mediante llamada directa.
5. Si se elimina la personalización, la vista vuelve al texto base sin redeploy.
6. Una clave desconocida, un placeholder inválido o HTML en el texto devuelve error y no persiste.
7. Si la API de personalizaciones falla, el flujo principal de etiquetas o productos sigue funcionando con traducciones base.
8. Los tests y builds del backend y ambos frontends quedan sin errores.
9. Una empresa nueva puede elegir `Usar textos predeterminados` y no crear filas en `personalizacion_texto_ui`.
10. La clonación de una empresa origen a una destino vacía replica exactamente los overrides del portal, y mantiene el fallback base para lo no personalizado.
11. La clonación en una empresa destino con registros existentes devuelve `409` y no altera el origen ni el destino.

## 12. Fuera de alcance

- No se renombrarán modelos o rutas ya existentes.
- No se cambia el idioma global de la empresa ni el comportamiento del usuario.
- No se personaliza contenido de proveedores, plantillas ZKONG ni datos operativos.
- No se implementa editor HTML ni contenido enriquecido.
- No se sincronizan estos overrides con sistemas externos.

## 13. Estado de implementación actual

- El backend ya expone el módulo de personalización de textos con validación, fallback y reglas de autorización.
- El portal administrador ya dispone de la pantalla para gestionar textos personalizados por empresa, portal, idioma y módulo.
- El portal customer ya resuelve overrides sobre `labels`, `products`, `stores`, `dashboard` y `files` sin bloquear el flujo si el API falla.
- Las validaciones de build de backend y ambos frontends ya se ejecutaron correctamente.

## 14. Próximas mejoras opcionales

- Completar la cobertura visual de más claves de catálogo si se agregan nuevos textos a futuro.
- Afinar búsqueda, filtros y comparación base vs. personalizado en la vista de administrador.
- Mejorar la auditoría de operaciones masivas si se necesita trazabilidad más detallada.

Esto deja el requerimiento alineado con el estado actual del proyecto y con el patrón real de trabajo del repositorio.