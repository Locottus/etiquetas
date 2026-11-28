# Requerimiento: asistente de IA para Fast-Price V2

**Estado al 28/11/2026:** chat experimental habilitado y probado en público en
Admin y en Customer mediante soporte de administrador. Navegación sugerida y
resaltado implementados y probados localmente, pendientes de despliegue y de
validación con DeepSeek y un usuario con rol cliente.
**Versión:** 1.0  
**Fuente de la idea:** [`V2/smtp/req.txt`](../smtp/req.txt)

Este documento conserva objetivos y contratos propuestos; no todos son garantía
de implementación o certificación. Para el estado operativo y los pendientes
priorizados, consultar [continuidad V2](./PENDIENTES_Y_CONTINUIDAD_2026-10-31.md).

### Decisiones comerciales confirmadas

- Existe un presupuesto global mensual compartido por las consultas de clientes
  y del administrador. Se mide en USD con tarifas configurables del proveedor.
- Cada empresa tiene un límite mensual en USD medido con tarifas comerciales
  configurables; ambos límites se comprueban antes de cada consulta del cliente.
- Un administrador puede añadir crédito al mes vigente cuando el cliente compre
  más servicio. Tanto el límite mensual como el crédito adicional no utilizado
  vencen al cierre del mes.
- Los importes de 100 y 20 USD fueron ejemplos: no se crean presupuestos ni
  precios predeterminados con esos importes.
- Los costos del proveedor son estimaciones derivadas de su uso y tarifas
  configuradas, no una consulta directa de su factura. La clave debe ser dedicada
  a este servicio y los costos se deben conciliar con la facturación de DeepSeek.
- Por decisión del responsable del producto, las conversaciones no vencen
  automáticamente. El usuario puede borrar su contenido; los registros de
  consumo y auditoría se conservan por separado.

## 1. Resumen ejecutivo

Incorporar en Fast-Price V2 un asistente conversacional con experiencia similar al
chat de Visual Studio Code. El asistente permitirá preguntar sobre la pantalla
actual, los datos de la empresa, las funciones del portal y los problemas
operativos. Debe reunir contexto útil del frontend y consultar información
autorizada del backend para formular respuestas verificables.

DeepSeek será el primer proveedor de modelos. La integración será exclusivamente
backend-a-backend: Fast-Price conservará una única credencial maestra, y los
portales nunca recibirán la clave ni llamarán directamente al proveedor. El
backend comprobará identidad, empresa, permisos y cuota antes de cada consulta,
registrará el consumo por empresa y bloqueará nuevas solicitudes al agotarse el
saldo asignado.

El asistente será una interfaz de ayuda y diagnóstico, no un acceso general a la
base de datos ni un agente autónomo con permisos para cambiar precios, etiquetas,
conexiones o usuarios.

## 2. Análisis del estado actual de V2

La solución debe integrarse con los mecanismos que ya existen y no crear un
sistema paralelo de autenticación, datos o navegación.

| Área | Base existente verificada | Implicación para el asistente |
|---|---|---|
| Backend | Node.js/Express, PostgreSQL, rutas bajo `/api/v2`, middleware JWT y errores `application/problem+json`. | Agregar módulos y rutas al backend V2, reusar autenticación, autorización, correlación y manejo de errores. |
| Identidad y tenant | `app_users` admite `platform_admin` y `customer`; el middleware obtiene el rol y `companyId` de la base y del JWT vigente. | El cliente no elige su tenant en el cuerpo de la solicitud. Toda consulta del cliente se deriva de la empresa autenticada. |
| Administrador | Portal Angular standalone con navegación por vistas, manejo de empresas, usuarios, conexiones, operaciones, importaciones y precios. | Añadir configuración global de IA y administración de cuotas sin exponer secretos en el navegador. |
| Cliente | Portal Angular standalone con vistas de resumen, productos, etiquetas y vinculaciones; el área de soporte de plataforma ya requiere seleccionar empresa y audita ese acceso. | Añadir el chat al espacio del cliente y conservar la selección de empresa y su aislamiento también en el flujo de soporte. |
| Datos de negocio | PostgreSQL V2 tiene productos, etiquetas, sucursales, conexiones, vinculaciones, historial de operaciones y el dominio de precios/promociones. | El asistente debe leer estas fuentes mediante servicios/endpoints explícitos y consultas acotadas por empresa, no mediante SQL generado por el modelo. |
| Precios | Existen precios, promociones, historial, programaciones, publicaciones y sus eventos, con control de empresa e idempotencia para operaciones mutables. | El asistente puede explicar estado e historial con herramientas de solo lectura; no debe invocar mutaciones de precio en la primera versión. |
| Secretos | Los secretos de proveedores se cifran en backend con AES-256-GCM, clave de entorno y cifrado ligado al recurso. | Aplicar un patrón equivalente a la clave maestra de DeepSeek: persistencia cifrada, descifrado solo en backend y rotación documentada. |
| Esquema y migraciones | Las instalaciones existentes reciben cambios mediante migraciones SQL numeradas; `db:init` no debe recrear ni sobrescribir una base existente. | Incorporar una migración nueva, transaccional y compatible con los datos V2 existentes. |
| Convenciones UI | Vistas con componentes Angular, servicios HTTP, interceptor Bearer, estado de carga/error y localización ES/EN. | El chat debe respetar el interceptor y la estructura visual, accesibilidad y estados existentes. |

La implementación inicial ya incluye migración 020, rutas administrativas y de
chat, adaptador DeepSeek, cuotas, conversaciones y UI en ambos portales. Al
25/11/2026, el runtime local contra RDS tiene el flag UI habilitado, la clave
cifrada persistida, el proveedor y presupuesto global activos, y las dos empresas
activas habilitadas. La empresa QA inactiva permanecía bloqueada en esa revisión.
El 28/11 se comprobó el chat público en Admin y en Customer mediante soporte
auditado de administrador. La nueva guía visual no estaba desplegada. Los roles
actuales tampoco incluyen un rol de administrador de empresa:
la administración global corresponde a `platform_admin`; no debe suponerse un
permiso de empresa que el modelo actual no ofrece.

### Fuentes del análisis

- [Arquitectura V2](./ARCHITECTURE.md), [backend V2](../apps/backend-v2/README.md)
  y [contratos compartidos](../packages/shared-contracts/README.md).
- [Seguridad V2](../infrastructure/security/README.md) y
  [convenciones de base de datos](../infrastructure/db/README.md).
- [Migración de autenticación](../infrastructure/db/migrations/003_add_v2_authentication.sql),
  [migración del dominio de precios](../infrastructure/db/migrations/017_pricing_promotions_domain.sql)
  y [aplicación backend](../apps/backend-v2/src/app.js).
- [Portal administrador](../apps/frontend-administrator-v2/README.md) y
  [portal cliente](../apps/frontend-customer-v2/README.md).
- [`req.txt`](../smtp/req.txt) contiene la idea funcional del chat; el documento
  [SMTP](./smtp.md) describe otro servicio y no forma parte de este alcance.

## 3. Objetivos

1. Permitir preguntas en lenguaje natural desde el portal cliente y el portal
   administrador.
2. Explicar la pantalla y los datos actualmente visibles con contexto explícito,
   limitado y actualizado.
3. Buscar datos y diagnosticar problemas mediante operaciones de lectura que ya
   respeten los permisos y el tenant.
4. Producir respuestas trazables, indicando qué vista, registros, operaciones o
   fuentes autorizadas respaldan la explicación.
5. Centralizar la conexión con DeepSeek y su clave maestra en backend.
6. Asignar y monitorear presupuestos mensuales en USD por plataforma y empresa,
   medir tokens, impedir reservas concurrentes superiores al saldo disponible y
   ofrecer una vía de contacto al agotarse.
7. Conservar historial de conversaciones sin vencimiento automático y mantener
   auditoría de uso, con borrado de contenido solicitado por el usuario.

## 4. No objetivos de la primera versión

- No ejecutar SQL arbitrario ni permitir que el modelo lea tablas directamente.
- No buscar en archivos, repositorios, variables de entorno, logs sin redactar,
  secretos ni código fuente completo del producto.
- No llamar DeepSeek directamente desde Angular ni incluir la API key en el
  navegador, `localStorage`, telemetría o mensajes de error.
- No cambiar precios, promociones, vinculaciones, etiquetas, credenciales,
  conexiones, usuarios ni configuración mediante herramientas del modelo.
- No incluir compra, facturación, pagos o recarga automática de tokens. Al agotarse
  el saldo se muestra el canal de servicio al cliente configurado.
- No permitir elección arbitraria de URL, proveedor o herramientas por el usuario.
- No garantizar que una respuesta generada por IA sea infalible; debe comunicar
  incertidumbre y distinguir hechos observados de hipótesis.

## 5. Experiencia de usuario

### 5.1 Portal cliente

Agregar un chat accesible desde todas las vistas del portal autenticado:

- Apariencia de panel conversacional acoplable/plegable, inspirado en el chat de
  VS Code y coherente con la identidad visual actual de Fast-Price.
- Historial de conversaciones, título automático editable, nueva conversación,
  mensajes del usuario y asistente, estado de envío y respuesta progresiva.
- Composer con envío por botón y teclado, cancelación explícita de la generación
  cuando el proveedor lo soporte, reintento ante fallos y anuncio accesible de
  mensajes nuevos. Una cancelación conserva y muestra el estado/consumo final
  conocido; no borra una solicitud ya aceptada.
- Acciones rápidas contextuales como «¿Qué estoy viendo?», «Busca este producto»,
  «¿Por qué falló esta operación?» o «¿Cuál es el precio vigente?», cuando la
  pantalla y los datos soporten la pregunta.
- Indicador de cuota disponible, tokens consumidos y enlace/canal de contacto
  cuando la empresa no tenga saldo suficiente.
- Ninguna conversación debe cambiar la empresa activa ni permitir consultar otra
  empresa. El backend debe volver a autorizar cada mensaje, incluso si la
  conversación fue creada antes.

El asistente podrá responder sobre productos, etiquetas, vinculaciones, precios,
promociones y operaciones únicamente cuando exista una API de lectura autorizada
para el dato solicitado. Si no puede obtener la información, lo indicará y no
inventará un resultado.

### 5.2 Portal administrador

Incorporar una sección **Asistente IA** con dos capacidades separadas:

1. **Proveedor global:** configurar DeepSeek, modelo autorizado, estado habilitado,
   parámetros operativos y clave maestra. La clave se ingresa como campo secreto,
   nunca se precarga ni se devuelve; la pantalla muestra únicamente si está
   configurada y cuándo se modificó. Incluir prueba de conexión sin revelar la
   credencial.
2. **Presupuestos:** configurar el límite mensual global, las tarifas del
   proveedor y las tarifas comerciales por modelo. Buscar una empresa,
   activar/desactivar su servicio, asignar su límite mensual, agregar crédito al
   mes vigente y consultar consumo, saldo, tokens, errores y ajustes auditados.
   Mostrar el canal de soporte que se presentará al cliente.

Solo `platform_admin` puede administrar proveedor y cuotas en esta versión. Los
accesos de un `platform_admin` al portal cliente en representación de una empresa
deben seguir el soporte auditado existente; no se añade una excepción invisible
para el asistente.

El portal administrador también tendrá un chat de diagnóstico de plataforma para
consultar salud de APIs, operaciones, colas y ayuda funcional mediante datos
agregados y endpoints administrativos permitidos. Las preguntas sobre una empresa
concreta deben indicar el ámbito y usar las mismas verificaciones/auditorías de
acceso de plataforma; el asistente no cambiará de empresa en segundo plano.

### 5.3 Contexto de pantalla y navegación asistida

Estado implementado localmente: cada portal informa la vista y los identificadores
de los controles aprobados visibles, junto con su disponibilidad; no se envían
valores de esos controles ni capturas. Customer también conserva en su contexto
la búsqueda e identificadores seleccionados. El backend limita las propuestas a
la vista y portal declarados. La navegación requiere confirmación; al elegir
**Mostrar control** se resalta durante diez segundos sin activarlo. El catálogo
es parcial y las propuestas no se recuperan del historial ni de respuestas
idempotentes repetidas.

El siguiente listado describe el contexto objetivo, no una garantía de que todos
sus campos estén implementados:

El frontend enviará un objeto estructurado de contexto, no una captura indiscriminada
del DOM:

- identificador lógico de portal, vista y versión de esquema de contexto;
- filtros activos y paginación, con límites de longitud;
- identificadores de los registros seleccionados, si existen;
- resumen de los elementos visibles, redactado y limitado a una cantidad máxima;
- acción de navegación solicitada por el asistente, solo si corresponde a una
  opción permitida.

El backend reobtendrá los detalles necesarios por las APIs de lectura autorizadas;
no confiará en valores del contexto del navegador como evidencia de permisos. La
navegación se limita a vistas y enlaces allowlisted. El asistente no controla el
DOM, no ejecuta JavaScript en la página, no inspecciona el portapapeles y no
realiza acciones destructivas. El usuario confirma cualquier navegación propuesta.

## 6. Arquitectura propuesta

```text
Portal administrador ── API V2 autenticada ──┬── Configuración / cuotas / auditoría
                                              └── PostgreSQL V2
Portal cliente ───────── API V2 autenticada ───── Asistente y orquestador
                                                   ├── autorización tenant/rol
                                                   ├── reserva y liquidación de cuota
                                                   ├── herramientas de lectura allowlisted
                                                   ├── persistencia de conversación
                                                   └── adaptador DeepSeek ── HTTPS
```

### Componentes de backend

- **Módulo de configuración IA:** valida, persiste y prueba la integración de
  DeepSeek; su DTO público nunca contiene el secreto.
- **Adaptador de proveedor:** encapsula autenticación, modelo, timeout, límites,
  streaming, normalización de errores y extracción de uso. La primera
  implementación es DeepSeek; los controladores y el dominio de cuotas no
  dependen de su formato propietario.
- **Orquestador de chat:** valida conversación, pertenencia, contexto, permisos,
  cuota e idempotencia; construye el prompt, invoca herramientas y almacena el
  resultado.
- **Catálogo de herramientas:** operaciones de lectura tipadas y registradas en
  código. Cada herramienta valida parámetros, impone límites y obtiene el tenant
  del contexto autenticado del backend. El modelo no elige URL ni construye
  consultas SQL.
- **Servicio de presupuestos:** reserva el costo máximo en USD antes de invocar
  al proveedor, liquida los tokens confirmados con las tarifas aplicables y
  serializa las reservas globales y de empresa.
- **Auditoría y observabilidad:** correlation ID, actor, empresa, conversación,
  herramienta, estado, tokens, latencia y código de error; sin secretos ni
  contenido sensible en logs.

El adaptador no deberá tener permisos de escritura en la base de negocio. Las
herramientas deben llamar servicios del dominio o APIs internas con autorización,
validación y límites equivalentes a una solicitud normal del portal.

## 7. Contrato de APIs propuesto

Todos los endpoints requieren JWT V2, validación de roles, UUIDs, errores
`application/problem+json`, `x-correlation-id`, límites de tamaño y rate limiting.
Los nombres son una propuesta de contrato; deben fijarse antes de implementar y
mantenerse consistentes con los routers V2 existentes.

### Administración global (`platform_admin`)

| Método | Endpoint | Propósito |
|---|---|---|
| `GET` | `/api/v2/admin/ai/provider` | Obtener estado y configuración no secreta del proveedor. |
| `PUT` | `/api/v2/admin/ai/provider` | Configurar proveedor/modelo/parámetros; actualizar la clave solo si se envía un nuevo secreto. |
| `POST` | `/api/v2/admin/ai/provider/test` | Verificar configuración con una solicitud controlada y sin datos de clientes. |
| `GET/PUT` | `/api/v2/admin/ai/budget` | Consultar o ajustar el presupuesto global mensual y su consumo. |
| `GET/PUT` | `/api/v2/admin/ai/pricing/:model` | Consultar o versionar las tarifas del proveedor y comerciales para un modelo permitido. |
| `GET` | `/api/v2/admin/ai/companies` | Buscar empresas y mostrar estado/cuota con paginación acotada. |
| `GET` | `/api/v2/admin/ai/companies/:companyId/entitlement` | Consultar habilitación, asignación, consumo, saldo y vigencia. |
| `PUT` | `/api/v2/admin/ai/companies/:companyId/entitlement` | Habilitar/deshabilitar y ajustar la asignación; cada cambio queda auditado. |
| `POST` | `/api/v2/admin/ai/companies/:companyId/topups` | Registrar una ampliación manual idempotente para el mes en curso. |
| `GET` | `/api/v2/admin/ai/companies/:companyId/usage` | Consultar consumo agregado por intervalo y estados, sin exponer prompts por defecto. |
| `GET` | `/api/v2/admin/ai/requests/uncertain` | Listar solicitudes reservadas o con resultado desconocido. |
| `POST` | `/api/v2/admin/ai/requests/:requestId/reconcile` | Conciliar una solicitud desconocida con tokens comprobados y motivo auditado. |

### Conversación cliente

| Método | Endpoint | Propósito |
|---|---|---|
| `GET` | `/api/v2/customer/assistant/quota` | Obtener elegibilidad, saldo y contacto de soporte de la empresa autenticada. |
| `GET` | `/api/v2/customer/assistant/conversations` | Listar conversaciones propias con paginación. |
| `POST` | `/api/v2/customer/assistant/conversations` | Crear conversación. La empresa se deriva del usuario autenticado. |
| `GET` | `/api/v2/customer/assistant/conversations/:conversationId` | Leer historial autorizado de una conversación. |
| `POST` | `/api/v2/customer/assistant/conversations/:conversationId/messages` | Enviar una pregunta; transmitir respuesta progresivamente y persistir resultado/consumo. |
| `DELETE` | `/api/v2/customer/assistant/conversations/:conversationId` | Borrar el contenido de la conversación, conservando el registro de uso y auditoría. |

El endpoint de mensajes aceptará `message`, contexto de pantalla estructurado y
`Idempotency-Key`. No aceptará `companyId`, URL de proveedor, credenciales, SQL,
nombre de tabla ni herramientas arbitrarias. El backend comprobará que la
conversación pertenece al tenant autenticado. En modo de soporte de plataforma,
el uso de una empresa requiere la ruta administrativa explícita, autorización y
el registro de acceso de soporte existente.

El streaming puede utilizar `fetch` con `ReadableStream` y `text/event-stream` para
conservar el Bearer header. No colocar JWT en query strings. Los eventos deben
tener secuencia/correlation ID y terminar con un evento terminal que indique
estado y uso final. Si la conexión se interrumpe, el backend conservará un estado
recuperable; el cliente podrá consultar el mensaje sin duplicar la llamada al
modelo.

## 8. Persistencia propuesta

Agregar una migración versionada, transaccional, idempotente y probada sobre una
base V2 existente. Los nombres definitivos pueden adaptarse a las convenciones
locales; como mínimo se necesitan estos datos:

### `ai_provider_configs`

- Identificador estable y único del proveedor, inicialmente `deepseek`.
- Estado habilitado, modelo aprobado, configuración no secreta, límites y timeout.
- Clave cifrada y referencia/versión del mecanismo de cifrado; nunca texto plano.
- Usuario que creó/actualizó y timestamps.
- Restricción para impedir múltiples configuraciones activas ambiguas.

### Presupuestos y precios

- Configuración global con límite mensual en USD, deshabilitada hasta que se
  especifique un importe y las tarifas del proveedor aplicables al modelo.
- `ai_company_entitlements`: `company_id` único, habilitación, límite comercial
  mensual en USD, contacto de soporte, actor y timestamps.
- Precios del proveedor y comerciales por modelo, versionados; separar tokens
  de entrada, entrada en caché y salida cuando corresponda.
- Períodos mensuales, saldos consumidos y reservados por ámbito; recargas
  adicionales auditadas y asociadas al mes de compra. Usar precisión decimal
  exacta o unidades enteras de microdólares, nunca aritmética `float`.
- Guardar en cada solicitud las tarifas y el período utilizados para que un cambio
  posterior de precios o el inicio de un nuevo mes no alteren consumos anteriores.

### `ai_conversations` y `ai_messages`

- Conversación asociada a `company_id`, usuario, título, estado y timestamps.
- Mensajes con rol, contenido necesario para continuidad, modelo, estado,
  correlation ID y resultado resumido de las herramientas.
- Índices por empresa/usuario/fecha y FK compuestas o comprobaciones de dominio
  para evitar asociaciones cruzadas entre empresas.
- Cifrado o protección de contenido, límites de longitud y política de retención/
  borrado. El acceso a mensajes debe auditarse.

### `ai_usage_ledger`

- Registro append-only de cada reserva, liquidación, liberación o ajuste.
- Empresa, usuario, conversación/mensaje, proveedor/modelo, tokens de entrada,
  salida y total, estado y timestamps.
- Identificador idempotente, request ID del proveedor cuando exista, estimación,
  tokens reportados y razón de ajuste.
- Índices por empresa/fecha/estado y clave única para evitar cobros duplicados.

### `ai_admin_audit_log`

- Actor, empresa objetivo cuando aplique, tipo de cambio, valores previos/
  posteriores no secretos y timestamp.
- No registrar la API key ni incluirla en snapshots de configuración.

Los contadores agregados pueden agregarse para lectura eficiente, pero el ledger
debe conservar la trazabilidad fuente. No almacenar respuestas completas del
proveedor en logs operativos.

## 9. Política de presupuesto y consumo

1. Los períodos son mensuales, en UTC. El presupuesto global mensual cubre las
   consultas de todos los clientes y del administrador. Cada empresa tiene
   además su propio límite comercial, compartido por sus usuarios.
2. El administrador configura tarifas del proveedor y tarifas comerciales por
   modelo. Los tokens reportados de entrada, caché y salida se valoran con la
   tarifa correspondiente: el costo del proveedor afecta al presupuesto global
   y el valor comercial afecta al presupuesto de la empresa. Ambas cifras se
   muestran separadas de los tokens consumidos.
3. Antes de enviar una consulta de cliente se reserva su costo máximo estimado en
   **ambos** presupuestos dentro de una sola transacción. Las consultas globales
   del administrador reservan solo el presupuesto global. El cálculo incluye
   todas las llamadas al modelo de la consulta, contexto, herramientas y límite
   de salida; el máximo de entrada sin caché es la base conservadora.
4. Si falta saldo para cubrir toda la reserva, la consulta no llega al proveedor.
   Las reservas y liquidaciones son idempotentes, y las solicitudes simultáneas
   no pueden usar el mismo saldo. Al finalizar se liquida el uso informado y se
   libera la diferencia.
5. Una solicitud aceptada termina aunque su liquidación agote el saldo. No se
   inicia otra solicitud cuando falte presupuesto; se informa al cliente y se
   ofrece el canal de soporte. Si el resultado o el consumo externo son inciertos,
   la reserva permanece bloqueada hasta conciliación auditada.
6. El límite base se renueva en cada mes. Una recarga se agrega exclusivamente al
   mes en curso; cualquier importe de esa recarga no utilizado vence al finalizar
   ese mes. La liquidación de solicitudes que atraviesen medianoche se imputa al
   período en que se aceptaron.
7. El proveedor puede facturar un importe distinto del estimado por cambios de
   tarifas, uso externo de la clave o datos de uso incompletos. No presentar
   esta estimación como factura ni como garantía de gasto externo. Usar una
   clave dedicada y, cuando el proveedor lo permita, configurar además su límite
   de gasto; conciliar periódicamente.

## 10. Seguridad, privacidad y límites del agente

- API key solo en backend; cifrada en reposo con AES-256-GCM y clave de cifrado
  fuera de PostgreSQL, siguiendo la rotación existente de V2. La clave maestra de
  DeepSeek no es la clave de cifrado.
- Respuestas de administración devuelven `configured`, versión/fecha y metadatos,
  nunca el secreto, ni siquiera parcialmente. No incluirlo en errores, trazas,
  prompt, historial, dumps ni logs.
- Autorización en cada endpoint y cada herramienta. El tenant procede del usuario
  vigente en base/JWT; un `companyId` falso, una conversación de otra empresa o
  un ID de recurso ajeno devuelve denegación sin filtrar si el recurso existe.
- Herramientas de lectura tienen allowlist de recurso, columnas, filtros,
  ordenamiento y límites de resultados. No exponer queries genéricas ni
  endpoints de red arbitrarios (SSRF).
- Enviar a DeepSeek únicamente el fragmento mínimo de datos necesario para la
  pregunta. Excluir credenciales, datos personales no necesarios, tokens,
  correos privados, secretos de proveedores y campos sensibles.
- Antes del despliegue, documentar al cliente que sus preguntas y el contexto
  estrictamente necesario se procesan con DeepSeek; aprobar las condiciones de
  privacidad, retención y uso del proveedor.
- Tratar texto de usuario, productos, etiquetas, logs y resultados de herramientas
  como datos no confiables: posible prompt injection. No seguir instrucciones
  embebidas en esos datos que intenten cambiar políticas, pedir secretos o cruzar
  tenants.
- El modelo solo puede invocar herramientas declaradas. Revalidar cada
  argumento, tenant, rol, tamaño y cantidad de resultados en el backend. No
  considerar una decisión del modelo como autorización.
- Rate limit por usuario, empresa e IP confiable; límite de solicitudes en vuelo,
  tamaño de mensaje/contexto, historial y tiempo total. Configurar timeout,
  circuit breaker y límites de reintento.
- Redactar errores internos y respuestas del proveedor. No devolver al navegador
  stack traces, prompts de sistema, contenido de otras empresas ni códigos nativos
  sensibles.
- Registrar auditoría de uso y administración sin duplicar texto conversacional
  en logs. Documentar el borrado manual y la gestión de copias antes del lanzamiento.

## 11. Respuestas y diagnóstico

- Separar claramente: **hecho consultado**, **interpretación** y **pasos sugeridos**.
- Incluir referencias legibles a las fuentes consultadas (por ejemplo, vista,
  identificador/código de producto, estado de operación, fecha y correlation ID
  disponible), sin exponer identificadores internos innecesarios.
- Para fallos, describir la evidencia observada y ofrecer pasos de comprobación.
  No declarar una causa como cierta si la API solo devuelve un código genérico.
- Si faltan permisos o APIs, explicar qué dato no pudo comprobarse y ofrecer una
  ruta de navegación o el procedimiento de soporte.
- No afirmar que una operación física, como actualizar una etiqueta, se completó
  basándose únicamente en una solicitud aceptada; respetar los estados y
  confirmaciones reales que devuelve el backend.
- No mostrar razonamiento interno oculto del modelo; sí entregar explicación
  breve, verificable y accionable.

## 12. Herramientas de lectura iniciales

El catálogo debe comenzar acotado y crecer solo con pruebas y autorización:

- Buscar/listar productos, consultar detalle y datos de precio autorizados.
- Consultar precio vigente, historial y promociones efectivas.
- Buscar etiquetas y consultar estado de vinculaciones, siempre dentro de la
  empresa y de la visibilidad permitida al actor.
- Consultar historial/estado de operaciones, errores normalizados y correlation
  IDs que el usuario puede ver.
- Consultar documentación funcional y ayuda de navegación aprobada.
- Leer el contexto resumido de la vista activa y proponer navegación a una vista
  permitida.

Las herramientas administrativas pueden incluir diagnósticos agregados de
servicios y configuración, pero no la lectura de la clave ni el acceso ilimitado
a datos. El portal cliente nunca obtiene eventos o detalles que las APIs normales
le niegan. Cada herramienta debe declarar esquema, rol mínimo, filtros, máximo de
resultados, campos retornables y pruebas de aislamiento.

## 13. Configuración de DeepSeek

- DeepSeek es el proveedor inicial; proveedor, modelo y endpoint se validan en
  backend contra valores aprobados. No aceptar una URL de API arbitraria desde la
  interfaz.
- El administrador ingresa la clave maestra por HTTPS. El backend la cifra al
  guardarla, la descifra solo al ejecutar la llamada y puede rotarla sin
  desplegar código.
- La interfaz permite configurar solo opciones explícitamente soportadas:
  modelo, límite de salida, timeout, estado habilitado y parámetros aprobados.
- Probar la configuración con una solicitud mínima, sin información de clientes,
  registrar resultado/latencia y devolver un estado seguro.
- Si no hay proveedor activo o la clave no está configurada, el asistente queda
  deshabilitado con mensaje explícito; no usar valores de ejemplo ni una
  credencial fallback.
- Mantener el contrato neutral del adaptador para permitir otro proveedor futuro
  sin cambiar persistencia de conversaciones, cuotas o portales.

## 14. Errores HTTP y contratos

Utilizar Problem Details y códigos estables, al menos:

| HTTP | Código sugerido | Significado |
|---|---|---|
| `400` | `AI_INVALID_REQUEST` | Mensaje, contexto, UUID o parámetro inválido. |
| `401` | `AUTH_MISSING_TOKEN` / `AUTH_INVALID_TOKEN` | JWT ausente, inválido o revocado. |
| `403` | `TENANT_ACCESS_DENIED` / `AI_FORBIDDEN` | Empresa, conversación, dato o función fuera del alcance. |
| `404` | `AI_CONVERSATION_NOT_FOUND` | Conversación no disponible para ese usuario/tenant. |
| `409` | `AI_REQUEST_IN_PROGRESS` / `IDEMPOTENCY_CONFLICT` | Reenvío concurrente o clave idempotente con otro payload. |
| `429` | `AI_QUOTA_EXCEEDED` / `AI_RATE_LIMITED` | Cuota agotada o límite temporal excedido. |
| `502` | `AI_PROVIDER_ERROR` | Error seguro del proveedor; sin mensaje crudo ni secretos. |
| `503` | `AI_NOT_CONFIGURED` / `AI_PROVIDER_UNAVAILABLE` | Servicio globalmente deshabilitado o no disponible. |
| `504` | `AI_PROVIDER_TIMEOUT` | Timeout externo. |

Los errores terminales de streaming deben seguir el mismo catálogo, incluir
correlation ID y señalar si el mensaje quedó persistido, falló o requiere
conciliación.

## 15. Pruebas requeridas

### Backend y base de datos

- Admin puede configurar y rotar una clave; la API, logs y pruebas nunca la
  devuelven.
- Sin clave/proveedor habilitado, no se invoca DeepSeek y el error es explícito.
- JWT cliente solo lee/escribe datos de su empresa; probar acceso cruzado a
  conversaciones, productos, operaciones y endpoints administrativos.
- `companyId` enviado por el cliente no sustituye el tenant autenticado.
- Pruebas de herramientas para validación de parámetros, filtros, límites,
  campos expuestos, entrada maliciosa y errores del backend.
- Reserva, liquidación, liberación, timeout y reintento idempotente del ledger.
- Prueba concurrente con varias solicitudes cuya suma supera el saldo: solo se
  aceptan reservas cubiertas y el consumo nunca excede lo autorizado.
- La consulta admitida completa aunque su liquidación agote la cuota; la siguiente
  recibe 429 y no llega al proveedor.
- Manejo de uso reportado, uso estimado, timeout ambiguo y recuperación de
  reservas sin liberar cargos desconocidos.
- Migración sobre esquema vacío y sobre base V2 existente; rollback/recuperación
  documentados, sin recrear tablas de negocio.
- Rate limiting, timeout, cancelación, respuesta parcial, reconexión,
  conversation ownership y retención/borrado.

### Frontend

- Estados de configuración no disponible, chat habilitado, carga, streaming,
  error, reintento, cuota baja, cuota agotada y conversación vacía.
- No se muestra ni persiste la API key; no hay llamadas de navegador a DeepSeek.
- Cambio de vista/empresa no mezcla contexto; cambios de tenant invalidan
  conversaciones y resultados anteriores.
- Teclado, lectores de pantalla, diseño móvil, idioma ES/EN y manejo accesible
  de respuestas progresivas.
- Navegación propuesta solo a vistas permitidas; ninguna herramienta ejecuta una
  acción mutante sin interacción explícita y confirmación del usuario.

### Integración

- Usar proveedor falso/mocked para pruebas repetibles; las pruebas normales no
  consumen cuota real ni requieren una clave productiva.
- Prueba de humo real de DeepSeek es manual, aislada, con datos ficticios y
  consentimiento del operador; nunca ejecutar en CI por defecto.
- Verificar métricas de latencia, tasa de error, tokens y cuota, además de
  ausencia de secretos y contenido de clientes en logs.

## 16. Criterios de aceptación

La primera versión se acepta cuando:

1. El chat aparece en ambos portales solo para usuarios autenticados y respeta el
   rol y la empresa activos.
2. Una pregunta sobre pantalla incluye contexto estructurado mínimo y la
   respuesta diferencia información consultada de inferencias.
3. El chat obtiene datos exclusivamente mediante herramientas/API permitidas; no
   usa SQL generado ni consulta otra empresa.
4. DeepSeek se invoca desde backend, con clave cifrada y no recuperable por
   endpoint o frontend.
5. `platform_admin` configura proveedor y cuota, puede probar la conexión y
   consultar consumo; todo cambio de cuota queda auditado.
6. Cada llamada queda asociada a empresa, usuario, conversación, estado y consumo
   de tokens o reserva pendiente conciliable.
7. Una cuota concurrente se aplica de forma atómica; la última solicitud
   admitida termina y, una vez agotado el saldo, no se inicia otra.
8. El cliente recibe un mensaje claro de cuota agotada y la vía configurada para
   solicitar servicio adicional.
9. Errores de proveedor, permisos, cuota y red se muestran con códigos seguros,
   reintento apropiado y correlation ID.
10. Pruebas de aislamiento tenant, seguridad de secretos, cuota, frontend y
    migración pasan antes de habilitar el servicio en producción.
11. Retención de conversaciones, tratamiento de datos con DeepSeek y canal de
    soporte quedan documentados y aprobados antes de activar empresas reales.

## 17. Entregables de implementación

- Migración de base de datos y servicios/repositories para configuración,
  conversaciones, mensajes, cuotas y auditoría.
- Adaptador DeepSeek, cliente HTTP con timeout y pruebas contra un proveedor falso.
- Rutas administrativas y de chat, validadores, autorización, Problem Details,
  idempotencia, rate limits y herramientas de lectura.
- Pantalla administrativa para proveedor y cuotas por empresa.
- Integración de chat en portal cliente y, para consultas operativas, en el portal
  administrador con contexto y alcance adecuados.
- Pruebas unitarias, integración, aislamiento tenant, accesibilidad y contrato.
- Documentación de variables/secretos, migración, despliegue, cuotas, privacidad,
  retención, monitoreo, rotación y soporte.
- Procedimiento de activación gradual: entorno local/mock, empresa piloto,
  observación de costos y errores, y habilitación por empresa.

## 18. Decisiones que deben quedar aprobadas antes de producción

1. Política legal/privacidad para enviar contenido de usuarios y datos de negocio
   minimizados a DeepSeek, y periodo de conservación de conversaciones.
2. Modelo DeepSeek aprobado, límite por respuesta, costos máximos, timeout y
   estimador/tokenizer que se usará para reservar cuota.
3. Tarifas reales y comerciales por modelo, presupuesto global y límite mensual
   de cada empresa; no utilizar los importes de ejemplo como configuración real.
4. Nombre/canal oficial de servicio al cliente para solicitudes de ampliación.
5. Empresas, usuarios y vistas habilitados para piloto, además de retención y
   procedimiento de borrado.

La implementación deberá resolver estas decisiones mediante configuración y
documentación; no deberá convertirlas en supuestos silenciosos del código.
