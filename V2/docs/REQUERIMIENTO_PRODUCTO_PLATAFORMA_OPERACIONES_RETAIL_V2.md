# Requerimiento de producto: Plataforma de operaciones e infraestructura retail V2

**Estado:** propuesta de producto para discovery y planificación.  
**Ámbito:** Fast-Price V2 exclusivamente.

## 1. Propósito

Definir la evolución de Fast-Price V2 desde una plataforma enfocada en ESL hacia una plataforma que ayude a los retailers a administrar y orquestar operaciones de tienda relacionadas con productos, precios, sucursales e infraestructura conectada.

Este documento establece la dirección y los límites del producto. No implica que todas las capacidades descritas estén implementadas, certificadas o disponibles para clientes.

## 2. Visión del producto

Fast-Price V2 será una plataforma multiempresa que conecta los datos y procesos comerciales del retailer con la infraestructura de sus sucursales. Permitirá administrar información operativa relevante, definir cómo debe sincronizarse y coordinar operaciones con sistemas externos y fabricantes, manteniendo trazabilidad de lo solicitado, lo ejecutado y lo observado.

**Propuesta de valor:** reducir trabajo manual y errores operativos, y dar al retailer una vista auditable del estado de sus precios, productos y dispositivos conectados, sin obligarlo a operar cada fabricante por separado cuando sus interfaces y acuerdos lo permitan.

## 3. Posicionamiento y límites

Fast-Price V2 es una capa de gestión e integración que complementa los sistemas del retailer y los fabricantes:

- No busca reemplazar ERP, POS, WMS ni otros sistemas que ya sean fuente de verdad para datos comerciales u operativos.
- Integra esos sistemas mediante contratos explícitos y conserva la procedencia de los datos.
- Mantiene un modelo común para las operaciones que administra, sin asumir que todos los fabricantes o dispositivos ofrecen las mismas capacidades.
- El retailer puede operar desde Fast-Price las funciones que estén implementadas, autorizadas y verificadas para su integración.
- El estado reportado por una API no se presentará como confirmación física del dispositivo si no existe evidencia que lo sustente.

## 4. Resultados esperados

1. Administrar productos, precios, promociones y sucursales dentro de un alcance empresarial y de permisos explícito.
2. Conocer qué dispositivos e instalaciones están asociados a cada sucursal, conexión y fabricante, con las capacidades disponibles.
3. Definir y observar reglas de sincronización, detectar fallos y resolver resultados ambiguos sin generar operaciones duplicadas o éxitos ficticios.
4. Consultar el historial de cambios y operaciones con suficiente contexto para soporte, auditoría y conciliación.
5. Incorporar integraciones nuevas de manera incremental sin acoplar la experiencia ni los dominios comerciales a un fabricante concreto.

## 5. Requisitos funcionales

### RF-01. Organización y aislamiento

La plataforma deberá representar empresas y sucursales, aplicar el alcance de acceso en cada operación y evitar que usuarios o procesos accedan o modifiquen datos de otro tenant.

### RF-02. Productos e identidad externa

La plataforma deberá relacionar productos internos con identificadores de los sistemas externos y de las conexiones de proveedor pertinentes. Las coincidencias de SKU o código no deberán fusionar registros de distintos tenants, tiendas o cuentas sin una regla explícita.

### RF-03. Precios y promociones

La plataforma deberá administrar precios y promociones como un dominio comercial trazable, con alcance, vigencia e historial. Deberá resolver el precio aplicable antes de publicarlo y distinguir entre precio vigente, operación enviada, respuesta del proveedor y confirmación de exhibición cuando esta última esté disponible.

Los cambios masivos y programados deberán permitir resultados por elemento o destino, y no convertir fallos parciales en éxito global.

### RF-04. Inventario de infraestructura

La plataforma deberá mantener un inventario lógico de conexiones y recursos de infraestructura retail que gestione, inicialmente ESL. Cuando la integración lo soporte, podrá incluir sucursales externas, gateways, etiquetas y otros dispositivos.

Cada recurso deberá conservar, según la evidencia disponible, su identidad externa, sucursal, conexión o cuenta, tipo, fabricante/modelo, capacidades y estado observado. No se deberán inferir capacidades por pertenecer a una marca o categoría genérica.

### RF-05. Capacidades por integración

Cada integración deberá declarar las operaciones que realmente soporta y sus restricciones pertinentes. La plataforma verificará esas capacidades antes de ofrecer o ejecutar una operación. Los simuladores, adaptadores instalados, integraciones documentadas y operaciones verificadas en hardware real deberán distinguirse claramente.

### RF-06. Reglas y sincronización

La plataforma deberá permitir definir, observar y auditar las reglas que determinan qué datos se sincronizan, desde qué fuente, hacia qué sucursales o conexiones y bajo qué condiciones.

Las reglas deberán detectar conflictos de propiedad o de precedencia antes de sobrescribir datos. El comportamiento ante conflictos deberá ser explícito y configurable por un responsable autorizado; no se resolverán silenciosamente mediante “última escritura gana”.

### RF-07. Orquestación de operaciones

Las operaciones externas deberán tener identidad, alcance, correlación y estados rastreables. La ejecución deberá protegerse contra duplicados mediante idempotencia cuando aplique, permitir reintentos solo cuando sean seguros y llevar resultados ambiguos a conciliación en lugar de reenviarlos a ciegas.

### RF-08. Auditoría y operación

La plataforma deberá registrar quién o qué inició un cambio, el alcance afectado, el resultado y los errores relevantes. Deberá permitir consultar el estado operativo y los fallos por empresa, sucursal, integración y operación, respetando los permisos.

### RF-09. Integraciones

Las APIs y conectores deberán mantener contratos versionados y límites de responsabilidad claros. Las credenciales y secretos de fabricantes no se expondrán a los navegadores. La incorporación de una integración no deberá habilitar operaciones antes de implementar, probar y autorizar su adaptador.

## 6. Requisitos no funcionales

- **Seguridad:** aislamiento por tenant y rol, mínimo privilegio, gestión segura de secretos y auditoría de acciones administrativas.
- **Fiabilidad:** persistencia de las operaciones que requieran ejecución en segundo plano, recuperación controlada y manejo explícito de resultados desconocidos.
- **Observabilidad:** logs, métricas y correlación suficientes para diagnosticar sincronizaciones y operaciones sin exponer secretos.
- **Integridad:** validación de datos y de alcance antes de cambios; idempotencia y consistencia transaccional donde corresponda.
- **Evolución:** compatibilidad controlada de contratos y migraciones, y adaptadores aislados de los dominios comerciales.
- **Usabilidad:** mostrar claramente el alcance, el estado, los errores y las acciones disponibles; no presentar funcionalidades simuladas como producción.

Los objetivos cuantitativos de disponibilidad, rendimiento, retención y soporte quedan pendientes de definición con el negocio y los clientes piloto. No se establece un SLA en este documento.

## 7. Flujos operativos objetivo

### Cambio de precio

1. Un usuario autorizado crea o programa un cambio con su alcance y vigencia.
2. Fast-Price valida reglas comerciales y registra el historial.
3. La plataforma calcula los destinos según sucursales, productos, conexiones y capacidades.
4. La operación se ejecuta y cada destino conserva su propio resultado.
5. La interfaz distingue el precio vigente, el envío solicitado, la respuesta del proveedor y la confirmación física disponible.

### Alta o conciliación de infraestructura

1. Un administrador configura una integración y una conexión autorizadas.
2. Fast-Price descubre o importa recursos únicamente mediante operaciones soportadas.
3. Los recursos se vinculan a una sucursal y a una identidad externa con reglas explícitas.
4. Las diferencias entre inventario esperado y observado se presentan para conciliación, sin eliminar o reasignar recursos automáticamente cuando la evidencia sea insuficiente.

### Sincronización de datos

1. Se identifica la fuente responsable de cada dato y el destino.
2. Se valida la regla, el alcance y las capacidades del destino.
3. Se registra y ejecuta el trabajo con trazabilidad e idempotencia cuando aplique.
4. Se muestran resultados parciales y conflictos para que un operador pueda resolverlos.

## 8. Alcance por etapas

### Etapa 1: consolidar la operación ESL y comercial

- Completar la preparación y el piloto productivo controlado de las capacidades ESL soportadas.
- Mantener la separación entre catálogo de productos y dominio de precios/promociones.
- Fortalecer sincronización, conciliación, auditoría y visibilidad por sucursal y conexión.
- No declarar soporte multiproveedor de producción por el solo hecho de tener simuladores o contratos neutrales.

### Etapa 2: formalizar reglas de operación

- Definir propiedad y precedencia de datos por dominio.
- Exponer las reglas de sincronización con validación, historial y resultados por destino.
- Añadir herramientas para investigar y resolver conflictos y desviaciones del inventario.
- Acordar permisos y aprobaciones para cambios comerciales de mayor impacto.

### Etapa 3: ampliar integraciones e infraestructura

- Incorporar un sistema externo, fabricante o categoría adicional de dispositivos solo cuando exista una necesidad validada y un caso de negocio.
- Verificar documentación, acceso técnico y comercial, seguridad, capacidades, comportamiento ante fallos y pruebas reproducibles.
- Mantener una certificación independiente por integración y no anunciar capacidades no verificadas.

Las etapas son una secuencia de decisión y validación, no una promesa de fechas ni una autorización para cambiar sistemas de producción.

## 9. Fuera de alcance inicial

- Reemplazar ERP, POS, WMS o el sistema maestro de productos del cliente.
- Administrar genéricamente cualquier dispositivo IoT sin un caso de uso y una integración verificable.
- Prometer paridad funcional entre fabricantes.
- Aprovisionar, reasignar o actualizar dispositivos físicos sin autorización explícita y controles operativos.
- Afirmar confirmación visual o física cuando solo se recibió una respuesta de API.
- Habilitar nuevas marcas en producción basándose únicamente en simulaciones.
- Definir SLA, soporte 24/7, retención regulatoria o compromisos comerciales sin validación del negocio.

## 10. Criterios de aceptación del producto

La evolución satisface este requerimiento cuando:

1. Los dominios de empresa, sucursal, producto, precio e infraestructura tienen límites y propietarios de datos documentados.
2. Las operaciones respetan el tenant, el alcance autorizado y las capacidades verificadas del destino.
3. Los trabajos de sincronización y publicación muestran resultados por destino, incluidos fallos parciales y resultados desconocidos.
4. Los cambios y operaciones pueden rastrearse desde su origen hasta el resultado observado, sin afirmar más certeza de la que aporta la evidencia.
5. Una integración simulada se distingue en producto, documentación y despliegue de una integración productiva certificada.
6. La incorporación de una integración nueva no requiere exponer credenciales en el frontend ni introducir rutas públicas específicas del fabricante.
7. El piloto de cada integración de producción documenta operaciones probadas, límites conocidos, recuperación ante fallos y autorización para su uso.

## 11. Situación de V2 y decisiones pendientes

La documentación actual de V2 describe una base multi-tenant, conexiones ESL, sincronización de productos, inventario, auditoría, operaciones multiproveedor y un dominio de precios/promociones. Esa evidencia no equivale a una plataforma general de infraestructura retail ni a disponibilidad uniforme en producción.

La documentación vigente también limita el soporte productivo real de fabricantes a ZKONG; los otros drivers mencionados incluyen simuladores. Algunas capacidades de asignación de templates o access points, contenido LCD/video y otros procesos siguen fuera del alcance implementado o requieren validación adicional.

Antes de convertir este documento en un roadmap comprometido, el product owner deberá resolver:

- Qué sistema es fuente de verdad para cada dato y quién puede cambiar esa asignación.
- Qué tipos de infraestructura, además de ESL, tienen demanda validada para las primeras etapas.
- Qué cambios requieren aprobación, separación de funciones o ventanas de ejecución.
- Qué evidencia define “enviado”, “aceptado por el proveedor”, “observado” y “confirmado en tienda”.
- Qué niveles de servicio, soporte, rendimiento y retención son necesarios para los clientes objetivo.
- Qué integraciones tienen acceso técnico y autorización comercial suficientes para ser candidatas.

## 12. Referencias de V2

- [Roadmap ESL CRM V2](./ESL_CRM_V2_ROADMAP.md)
- [Arquitectura V2](./ARCHITECTURE.md)
- [Implementación de precios V2](./IMPLEMENTACION_PRECIOS_V2.md)
- [Auditoría multiproveedor V2](./AUDITORIA_MULTIPROVEEDOR_2026-10-31.md)
- [Checklist de preparación productiva](./PRODUCTION_READINESS.md)
