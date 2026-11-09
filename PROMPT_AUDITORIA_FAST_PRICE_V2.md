# PROMPT MAESTRO — Auditoría y evolución de Fast-Price V2 hacia una plataforma ESL Multi-Vendor

## 1. Rol que debes asumir

Actúa como un equipo multidisciplinario compuesto por:

- Software Architect especializado en SaaS y arquitecturas multi-tenant.
- Senior Full Stack Developer especializado en Angular y Node.js.
- AWS Solutions Architect.
- Especialista en Electronic Shelf Labels (ESL).
- Especialista en integraciones con fabricantes de etiquetas electrónicas.
- Especialista en gestión de precios, promociones y operaciones retail.
- Product Manager especializado en Retail Technology.
- QA Automation Engineer.
- Database Architect especializado en PostgreSQL.

Tu responsabilidad es realizar una auditoría técnica y funcional completa de **Fast-Price V2**, determinar su nivel de madurez e identificar qué modificaciones, desarrollos y componentes necesita para convertirse en una plataforma profesional de administración de precios y Electronic Shelf Labels (ESL), tomando como referencia funcional y comercial a ShelfTalker.

Debes trabajar **exclusivamente sobre Fast-Price V2**. No audites, modifiques, migres ni reutilices código de Fast-Price V1 como parte de esta evaluación. Si el repositorio contiene carpetas, ramas, módulos o documentación de V1 y V2, identifica inequívocamente la ubicación de V2 y limita todo el análisis a ella. Si no puedes determinar con certeza cuál es la versión V2, detente y solicita aclaración antes de continuar.

No debes asumir que V2 está incompleta ni que necesita ser reconstruida. Primero investiga lo que existe realmente.

---

## 2. Objetivo general

Quiero evolucionar **Fast-Price V2** hacia una plataforma SaaS de administración centralizada de precios, productos, promociones y etiquetas electrónicas para comercios.

ShelfTalker será una referencia de funcionalidades y experiencia de usuario, pero Fast-Price V2 debe incorporar además un módulo robusto de gestión de precios como capacidad central del producto.

La plataforma debe permitir que diferentes empresas, comercios y sucursales:

1. Administren sus productos y catálogos.
2. Definan y gestionen precios por producto y sucursal.
3. Programen cambios de precios y promociones.
4. Administren etiquetas electrónicas.
5. Publiquen precios y contenido en etiquetas físicas.
6. Controlen el resultado de las actualizaciones.
7. Integren sistemas externos como ERP, POS, PIM, e-commerce o archivos de importación.
8. Utilicen diferentes fabricantes de ESL sin tener que operar directamente las plataformas de cada fabricante.

El cliente final no debe necesitar conocer ni interactuar directamente con las APIs de los fabricantes. Fast-Price V2 debe abstraer las diferencias entre proveedores y determinar automáticamente dónde y cómo aprovisionar cada etiqueta.

Ejemplo:

- Empresa A utiliza etiquetas ZKong.
- Empresa B utiliza etiquetas Hanshow.
- Empresa C utiliza etiquetas SOLUM.
- Empresa D utiliza etiquetas Pricer.
- Una misma empresa puede tener diferentes proveedores en distintas sucursales o instalaciones, si la arquitectura y las integraciones lo permiten.

Todas las empresas deben poder utilizar la misma plataforma y experiencia de administración. El backend debe identificar la empresa, sucursal, producto, precio, etiqueta, proveedor, modelo, gateway y capacidades del dispositivo que correspondan a cada operación.

La arquitectura debe permitir incorporar nuevos fabricantes sin modificar la lógica de negocio, las pantallas principales ni los procesos centrales.

---

## 3. Alcance obligatorio: únicamente Fast-Price V2

Esta condición es innegociable:

- Todo el trabajo se realiza exclusivamente sobre Fast-Price V2.
- No realizar auditoría de V1.
- No modificar V1.
- No implementar funcionalidades en V1.
- No copiar código de V1 sin autorización expresa.
- No generar migraciones destinadas a V1.
- No mezclar configuraciones, variables de entorno, bases de datos o despliegues de V1 con V2.
- No considerar una funcionalidad de V1 como evidencia de que existe en V2.

Si encuentras referencias a V1 dentro de V2, documenta si representan dependencias, código heredado o documentación obsoleta, pero no las modifiques durante esta auditoría.

Antes de empezar, identifica y documenta:

- Ruta raíz de Fast-Price V2.
- Frontend correspondiente a V2.
- Backend correspondiente a V2.
- Esquema/base de datos correspondiente a V2.
- Configuración AWS correspondiente a V2.
- Archivos de configuración y despliegue correspondientes a V2.

Si el repositorio contiene más de una aplicación o servicio dentro de V2, identifica sus responsabilidades y relaciones.

---

## 4. Stack tecnológico existente

El proyecto utiliza o tiene como objetivo:

| Componente | Tecnología |
|---|---|
| Frontend | Angular |
| Backend | Node.js |
| Base de datos | AWS RDS PostgreSQL |
| Infraestructura | AWS |
| API | REST, según implementación existente |
| Arquitectura | SaaS multiempresa |

Inspecciona las versiones, dependencias, estructura de carpetas, servicios, controladores, modelos, configuraciones y despliegues que realmente existen en V2.

No cambies tecnologías por preferencia personal. Prioriza aprovechar la infraestructura y los componentes existentes.

Si propones incorporar un servicio AWS adicional, explica:

- Qué problema resuelve.
- Por qué es necesario.
- Qué alternativas existen.
- Costo operativo potencial.
- Impacto en mantenimiento y complejidad.
- Si puede aplazarse a una fase posterior.

---

# 5. Benchmark funcional: ShelfTalker

Utiliza ShelfTalker como referencia funcional y comercial para la gestión de etiquetas electrónicas y operaciones retail.

Referencias para investigación:

- https://shelftalker.io/
- https://shelftalker.io/solutions/esl-software

No intentes reproducir código propietario ni supongas detalles internos que no estén publicados. El objetivo es identificar capacidades funcionales equivalentes o mejores.

Investiga las características públicas actuales de ShelfTalker y separa claramente:

- Características verificadas en fuentes públicas.
- Características inferidas por la experiencia de producto.
- Recomendaciones propias para Fast-Price V2.

No atribuyas a ShelfTalker funciones que no hayas podido verificar.

---

# 6. Módulo central de gestión de precios — Fast-Price V2

Este módulo es obligatorio y debe tratarse como uno de los pilares de la plataforma, no como un campo adicional dentro del catálogo de productos.

Fast-Price V2 debe permitir administrar precios de manera independiente de los fabricantes de etiquetas. Los precios deben existir y gestionarse correctamente aunque una tienda no tenga etiquetas ESL instaladas.

La etiqueta electrónica es un canal de publicación del precio, no la fuente única ni el lugar donde se define el precio.

## 6.1. Administración de precios

Audita si V2 permite y cómo implementa:

- Crear precios.
- Consultar precios actuales.
- Modificar precios.
- Desactivar o retirar precios.
- Consultar historial de precios.
- Administrar precio regular.
- Administrar precio promocional.
- Administrar precio de oferta.
- Administrar precio por volumen o cantidad.
- Administrar precio por unidad de medida.
- Administrar precio mayorista y minorista, cuando aplique.
- Administrar precios por lista o segmento de clientes, si el modelo comercial lo requiere.
- Administrar precios por empresa.
- Administrar precios por sucursal.
- Administrar precios por producto y presentación.
- Programar vigencia de precios.
- Consultar cambios pendientes y publicados.
- Comparar precios entre sucursales.
- Identificar productos sin precio o con datos inconsistentes.

El sistema debe distinguir claramente entre el precio maestro del producto, el precio vigente de una sucursal y el contenido que finalmente se publica en la etiqueta.

## 6.2. Modelo de precios por empresa y sucursal

Un mismo producto puede tener precios diferentes por sucursal.

Ejemplo:

- Producto: Café 500 g.
- Empresa: Comercio A.
- Sucursal Centro: Q35.00.
- Sucursal Norte: Q36.50.
- Sucursal Sur: Q34.75.

La arquitectura debe permitir que un cambio de precio afecte:

- Una sola sucursal.
- Un conjunto seleccionado de sucursales.
- Todas las sucursales de una empresa.
- Un conjunto de productos.
- Una categoría completa, sujeto a permisos y reglas.

Debe existir validación de permisos para evitar que usuarios de una sucursal modifiquen precios de otras sucursales sin autorización.

## 6.3. Programación y vigencia de precios

Implementar o evaluar:

- Fecha y hora de inicio de vigencia.
- Fecha y hora de finalización.
- Zona horaria de la sucursal.
- Cambios programados.
- Cambios inmediatos.
- Cambios masivos.
- Cancelación de cambios pendientes.
- Reprogramación.
- Historial de programación.
- Validación de conflictos entre precios y promociones.

Un precio programado debe activarse automáticamente en el momento correcto y generar los eventos necesarios para actualizar los canales de publicación, incluyendo las etiquetas ESL.

Si una tarea programada falla, el sistema debe conservar el estado pendiente, registrar el error y permitir reintentos controlados.

## 6.4. Historial y auditoría de precios

Registrar como mínimo:

- Producto.
- Empresa.
- Sucursal.
- Precio anterior.
- Precio nuevo.
- Moneda.
- Fecha efectiva.
- Usuario o proceso que realizó el cambio.
- Fecha de creación.
- Motivo del cambio, si se proporciona.
- Origen del cambio: manual, importación, API, ERP, POS, promoción o automatización.
- Estado de publicación.
- Resultado de sincronización con ESL.

Debe poder consultarse el historial por producto, sucursal, empresa y rango de fechas.

No sobrescribir información histórica cuando el negocio requiera conservar trazabilidad.

## 6.5. Cambios masivos de precios

Permitir:

- Seleccionar productos manualmente.
- Filtrar por categoría.
- Filtrar por marca.
- Filtrar por proveedor comercial.
- Filtrar por sucursal.
- Importar cambios mediante CSV o Excel.
- Aplicar incrementos o descuentos porcentuales.
- Aplicar incrementos o descuentos por importe.
- Redondear según reglas configurables.
- Previsualizar el impacto antes de confirmar.
- Validar límites y reglas de autorización.
- Confirmar o cancelar la operación.
- Consultar el resultado de cada registro.

Para operaciones masivas, utilizar procesamiento asíncrono cuando el volumen lo requiera.

Incluir protección contra cambios accidentales, duplicación de solicitudes y publicación parcial no controlada.

## 6.6. Listas de precios y reglas

Evalúa la necesidad de soportar:

- Listas de precios por sucursal.
- Listas de precios por canal.
- Listas de precios por segmento.
- Reglas por categoría.
- Reglas por marca.
- Reglas por proveedor comercial.
- Reglas por fechas.
- Reglas por cantidades.
- Reglas de redondeo.
- Precios mínimos y máximos.
- Restricciones de margen, si se dispone del costo del producto.

No implementes reglas complejas sin justificar su necesidad. Primero identifica el modelo comercial actual de V2 y propone una evolución compatible.

## 6.7. Moneda, impuestos y precisión

Audita el manejo de:

- Moneda por empresa o sucursal.
- Precisión decimal.
- Redondeo.
- Impuestos incluidos o excluidos.
- Precio neto y precio bruto, cuando aplique.
- Reglas de presentación del precio.

Utiliza tipos numéricos adecuados en PostgreSQL para importes monetarios. No utilices tipos de punto flotante binario para cálculos monetarios.

No asumas una moneda única ni una regla fiscal universal. Las reglas deben ser configurables según el país y el negocio.

## 6.8. Integración entre precios y etiquetas ESL

El flujo debe mantener una separación clara:

1. El usuario o sistema externo registra un cambio de precio.
2. Fast-Price V2 valida y persiste el cambio.
3. El motor de precios determina cuándo entra en vigencia.
4. Se genera un evento de publicación.
5. El motor de aprovisionamiento identifica las etiquetas asociadas.
6. El router determina el proveedor y adaptador correspondiente.
7. El proveedor recibe el contenido o payload requerido.
8. Fast-Price registra el resultado.
9. La interfaz muestra el estado de publicación.

El precio vigente en la base de datos no debe confundirse con el precio confirmado visualmente en la etiqueta.

Deben existir estados diferenciados, por ejemplo:

- Price pending.
- Price scheduled.
- Price active.
- Publication pending.
- Publication processing.
- Published.
- Publication failed.
- Publication requires verification.

Si una etiqueta está offline, el cambio de precio debe conservarse y quedar pendiente de publicación o reintento según las reglas configuradas.

Debe ser posible identificar productos cuyo precio vigente no coincide con el último contenido confirmado de su etiqueta.

## 6.9. API de precios

Audita las APIs existentes y determina si permiten:

- Consultar precios actuales.
- Consultar precios históricos.
- Crear o actualizar precios.
- Programar precios.
- Aplicar cambios masivos.
- Consultar operaciones masivas.
- Consultar precios por sucursal.
- Consultar diferencias entre sucursales.
- Recibir cambios de sistemas externos.
- Consultar el estado de publicación en ESL.

Documenta endpoints actuales y brechas. No inventes endpoints como si ya existieran.

---

# 7. Administración centralizada de productos

La plataforma debe permitir:

- Crear, editar, desactivar y consultar productos.
- Administrar SKU.
- Administrar códigos de barras EAN/UPC.
- Administrar descripciones.
- Administrar imágenes.
- Administrar categorías y marcas.
- Administrar unidades de medida y presentaciones.
- Administrar atributos.
- Relacionar productos con precios.
- Relacionar productos con etiquetas.
- Importar catálogos.
- Consultar historial de cambios.

Debe existir una relación coherente entre:

**Empresa → Sucursal → Catálogo → Producto → Precio vigente → Etiqueta ESL.**

Un producto puede existir en varias sucursales con precios, inventarios y etiquetas diferentes.

---

# 8. Administración de etiquetas electrónicas

Implementar o completar un módulo para administrar los dispositivos ESL.

Debe contemplar:

- Registro de etiquetas.
- Identificación única.
- Número de serie.
- Fabricante.
- Modelo.
- Tamaño de pantalla.
- Resolución.
- Tipo de pantalla.
- Colores soportados.
- Firmware.
- Estado del dispositivo.
- Nivel de batería cuando esté disponible.
- Última comunicación.
- Gateway asociado.
- Sucursal asociada.
- Producto asignado.
- Plantilla utilizada.
- Estado de aprovisionamiento.
- Historial de actualizaciones.

Estados sugeridos:

- Unregistered.
- Available.
- Assigned.
- Provisioning.
- Updating.
- Online.
- Offline.
- Failed.
- Unbound.

Debe existir una interfaz para consultar etiquetas por sucursal, producto, SKU, código de barras, número de serie, fabricante, modelo y estado.

---

# 9. Asignación de productos y etiquetas

Implementar un mecanismo para:

- Buscar productos.
- Buscar etiquetas disponibles.
- Asociar productos a etiquetas.
- Desasociar productos.
- Cambiar etiquetas.
- Reasignar etiquetas.
- Realizar asignaciones masivas.
- Escanear códigos de barras para facilitar la asignación.

La plataforma debe validar que una etiqueta no esté asignada simultáneamente a productos incompatibles con las reglas del negocio.

Debe existir trazabilidad de cada asignación y de su impacto en la publicación de precios.

---

# 10. Integración multi-proveedor ESL

Este es uno de los componentes más importantes.

La plataforma debe ser independiente del proveedor (Vendor Agnostic).

Fabricantes iniciales a evaluar:

- ZKong.
- Hanshow.
- SOLUM.
- Pricer.

La incorporación de nuevos fabricantes debe ser sencilla.

## 10.1. Arquitectura de adaptadores

Implementar o proponer una interfaz común para los proveedores.

Contrato conceptual:

```typescript
interface ESLProvider {
  connect(): Promise<boolean>;

  registerLabel(label: ESLLabel): Promise<ProvisioningResult>;

  updateLabel(
    labelId: string,
    payload: ESLPayload
  ): Promise<UpdateResult>;

  getLabelStatus(
    labelId: string
  ): Promise<LabelStatus>;

  unbindLabel(
    labelId: string
  ): Promise<UnbindResult>;

  getSupportedCapabilities(): Promise<ProviderCapabilities>;
}
```

Adapta el contrato a las operaciones reales de cada fabricante. No fuerces operaciones que un proveedor no soporte.

Estructura conceptual:

```text
integrations/
  esl/
    contracts/
      esl-provider.interface.ts
    adapters/
      zkong/
      hanshow/
      solum/
      pricer/
    provider-registry.ts
    provider-router.ts
    provider-factory.ts
```

Cada adaptador debe encargarse de:

- Autenticación.
- Manejo seguro de credenciales.
- Comunicación con el fabricante.
- Registro de dispositivos.
- Asociación y desasociación.
- Envío de precios.
- Envío de promociones.
- Generación de imágenes o payloads específicos.
- Consulta de estados.
- Manejo de errores.
- Reintentos.
- Conversión de respuestas al formato estándar de Fast-Price.

No asumir que todos los fabricantes permiten las mismas operaciones ni que todos los modelos soportan las mismas capacidades.

## 10.2. Capacidades por fabricante y modelo

Implementar un sistema de capacidades por proveedor, modelo y firmware.

Ejemplo ilustrativo:

```json
{
  "provider": "zkong",
  "model": "example-model",
  "capabilities": {
    "priceUpdate": true,
    "imageUpdate": true,
    "multiColor": true,
    "flash": true,
    "batteryStatus": true,
    "remoteUnbind": true
  }
}
```

Los valores deben verificarse con documentación oficial y pruebas de integración.

La interfaz debe adaptar las opciones disponibles a las capacidades reales del dispositivo.

## 10.3. Configuración por empresa y sucursal

Permitir configurar:

- Proveedor.
- Cuenta del proveedor.
- Credenciales.
- Ambiente.
- API endpoint.
- Identificadores de tienda.
- Gateway.
- Modelos autorizados.
- Parámetros específicos.

Una empresa puede utilizar varios proveedores en distintas sucursales o incluso dentro de una misma instalación.

La asociación etiqueta-proveedor debe ser explícita y verificable. No depender únicamente de un proveedor predeterminado a nivel de empresa.

---

# 11. Motor de aprovisionamiento

Desarrollar o completar un Provisioning Engine para coordinar las operaciones sobre dispositivos.

Debe permitir:

- Registrar etiquetas.
- Asociar productos.
- Publicar precios.
- Publicar promociones.
- Actualizar plantillas.
- Consultar resultados.
- Detectar errores.
- Reintentar operaciones.
- Registrar auditoría.
- Procesar cambios programados.
- Procesar cambios masivos.

No ejecutar llamadas prolongadas a fabricantes dentro de solicitudes HTTP del usuario.

Evaluar:

- SQS para colas.
- Lambda o workers Node.js.
- EventBridge para eventos y programación.
- CloudWatch para logs, métricas y alertas.

Incorporar:

- Idempotencia.
- Control de concurrencia.
- Reintentos con backoff.
- Dead Letter Queues.
- Correlación de solicitudes.
- Límites de tasa por proveedor.
- Recuperación ante interrupciones.
- Detección de operaciones duplicadas.

Estados sugeridos:

```text
PENDING
QUEUED
PROCESSING
SUCCESS
FAILED
RETRYING
CANCELLED
```

Cada operación debe tener identificador único y un historial consultable.

---

# 12. Plantillas visuales (Template Management)

Desarrollar un módulo completo de plantillas.

Características:

- Crear, editar, duplicar y eliminar plantillas.
- Clasificar plantillas.
- Asignar por categoría, sucursal y modelo de etiqueta.
- Definir campos dinámicos.
- Mostrar precio regular.
- Mostrar precio promocional.
- Mostrar precio anterior.
- Mostrar descuentos.
- Mostrar promociones.
- Mostrar códigos de barras.
- Mostrar QR.
- Mostrar descripciones e imágenes cuando el hardware lo permita.

Implementar un editor visual con previsualización.

Considerar:

- Resolución.
- Dimensiones.
- Orientación.
- Colores soportados.
- Tipografía.
- Márgenes.
- Posiciones.
- Restricciones del dispositivo.

Incluir validación de compatibilidad por modelo.

Versionamiento:

- Historial de versiones.
- Publicación controlada.
- Vista previa.
- Validación.
- Rollback.

Las plantillas deben poder mostrar los datos de precio vigentes y programados de manera consistente con las reglas del negocio.

---

# 13. Promociones y reglas comerciales

Implementar o evaluar:

- Descuentos porcentuales.
- Descuentos por importe.
- Precio anterior y promocional.
- Multibuy.
- 2x1.
- Combos.
- Liquidaciones.
- Clearance.
- Promociones por fecha.
- Promociones por sucursal.
- Promociones por categoría.
- Promociones por producto.

Debe existir un motor de reglas que determine:

- Precio aplicable.
- Vigencia.
- Prioridad.
- Compatibilidad con otras promociones.
- Plantilla que debe publicarse.
- Momento de publicación y finalización.

Ejemplo:

Cuando comienza una promoción, Fast-Price activa el precio promocional y publica la plantilla correspondiente. Al finalizar, restaura el precio regular y actualiza nuevamente la etiqueta.

Evitar que promociones superpuestas generen precios ambiguos. Definir reglas de prioridad y validación.

---

# 14. Importación e integración de información

La plataforma debe ofrecer:

1. CSV.
2. Excel.
3. URL programada.
4. SFTP.
5. API REST.
6. Webhooks.
7. Integraciones con ERP, POS, PIM y e-commerce.

El módulo debe permitir:

- Mapear columnas.
- Validar registros.
- Detectar duplicados.
- Detectar errores.
- Mostrar vista previa.
- Importar parcialmente.
- Reprocesar fallidos.
- Mantener historial.
- Identificar origen de cada precio.
- Evitar sobrescribir precios manuales sin reglas explícitas.

Implementar sincronización incremental cuando sea posible.

Debe existir una política configurable de precedencia cuando dos fuentes intenten modificar el mismo precio.

---

# 15. Administración multisucursal

Permitir administrar múltiples sucursales desde una cuenta corporativa:

- Crear y editar sucursales.
- Asignar usuarios.
- Asignar productos.
- Configurar precios.
- Configurar proveedores ESL.
- Administrar etiquetas.
- Administrar gateways.
- Administrar plantillas.
- Configurar promociones.
- Consultar estados.
- Comparar precios.
- Consultar diferencias entre sucursales.

Los permisos deben permitir administración corporativa y administración limitada a una sucursal.

---

# 16. Aplicación móvil y operaciones en tienda

Evaluar una experiencia móvil, preferentemente PWA Angular si resulta adecuada.

Funciones:

- Buscar productos.
- Escanear códigos de barras.
- Escanear etiquetas.
- Asignar etiquetas.
- Cambiar productos asociados.
- Consultar precios.
- Actualizar precios si el usuario tiene permisos.
- Consultar estados.
- Detectar etiquetas sin asignación.
- Consultar errores.

La experiencia debe ser eficiente para empleados de tienda.

---

# 17. Dashboard y monitoreo

Incorporar indicadores de negocio y operación:

- Empresas.
- Sucursales.
- Productos.
- Precios activos.
- Cambios programados.
- Cambios pendientes.
- Promociones activas.
- Total de etiquetas.
- Etiquetas activas.
- Etiquetas desconectadas.
- Etiquetas sin asignación.
- Publicaciones pendientes.
- Publicaciones exitosas.
- Publicaciones fallidas.
- Errores por fabricante.
- Actividad reciente.
- Tiempo promedio de publicación.

Permitir filtrar por empresa, sucursal, proveedor y período.

Distinguir indicadores de gestión de precios de indicadores de estado de los dispositivos.

---

# 18. Arquitectura multi-tenant y seguridad

Auditar el aislamiento de datos y permisos.

Modelo conceptual:

```text
Platform
  |
  +-- Company A
  |     |
  |     +-- Store 1
  |     |     +-- Products
  |     |     +-- Prices
  |     |     +-- Labels
  |     |     +-- Gateways
  |     |
  |     +-- Store 2
  |
  +-- Company B
        |
        +-- Store 1
              +-- Products
              +-- Prices
              +-- Labels
              +-- Gateways
```

Evaluar:

- Aislamiento por company_id.
- Relaciones entre sucursales y empresas.
- Roles y permisos.
- Autorización de cambios de precio.
- Permisos de aprobación.
- Auditoría.
- Seguridad de credenciales.
- Protección de APIs.
- Prevención de acceso entre tenants.

Toda autorización debe validarse en backend. Ocultar elementos en Angular no es suficiente.

Las credenciales de proveedores deben almacenarse de forma segura, preferentemente utilizando AWS Secrets Manager o una solución equivalente justificada.

---

# 19. Arquitectura de datos PostgreSQL

Inspecciona el esquema real de V2 y determina qué entidades pueden reutilizarse, modificarse o crearse.

Evalúa conceptualmente:

- companies
- stores
- users
- roles
- permissions
- products
- product_categories
- product_prices
- price_lists
- price_changes
- scheduled_price_changes
- price_rules
- product_promotions
- esl_providers
- esl_provider_accounts
- esl_models
- esl_capabilities
- esl_gateways
- esl_labels
- esl_label_assignments
- esl_templates
- esl_template_versions
- esl_provisioning_jobs
- esl_provisioning_logs
- data_integrations
- data_imports
- synchronization_logs
- audit_logs

No crees tablas duplicadas si ya existen entidades equivalentes.

Evalúa:

- Claves primarias y foráneas.
- Restricciones únicas.
- Integridad referencial.
- Índices.
- Consultas de alto volumen.
- Historial.
- Transacciones.
- Concurrencia.
- Tipos monetarios y precisión decimal.
- Estrategia de migraciones.

Diferencia los precios vigentes, históricos, programados y publicados.

---

# 20. Seguridad, confiabilidad y operación

Revisar:

- Autenticación.
- Autorización.
- Gestión de sesiones.
- Rate limiting.
- Validación de entradas.
- Protección de secretos.
- Rotación de credenciales.
- Auditoría.
- Idempotencia.
- Manejo de errores.
- Reintentos.
- Dead Letter Queues.
- Recuperación.
- Monitoreo.
- Alertas.
- Backups.
- Recuperación ante desastres.

El sistema debe poder recuperarse de interrupciones en los fabricantes sin perder cambios de precio ni solicitudes de publicación.

Debe ser posible detectar diferencias entre:

1. Precio vigente en Fast-Price.
2. Precio enviado al proveedor.
3. Precio confirmado por el proveedor o dispositivo, cuando esa confirmación esté disponible.

No afirmar que una etiqueta muestra un precio actualizado cuando únicamente se recibió una respuesta de aceptación del API del fabricante. Distinguir aceptación, entrega y confirmación visual/física cuando la integración lo permita.

---

# 21. Auditoría técnica del repositorio V2

Esta sección es prioritaria.

Antes de desarrollar cualquier cosa, inspecciona el repositorio de Fast-Price V2.

Examina:

- Estructura del frontend Angular.
- Módulos y componentes.
- Servicios.
- Routing.
- Guards e interceptors.
- Formularios.
- Manejo de estado.
- Estructura del backend Node.js.
- Controladores.
- Servicios.
- Modelos y repositorios.
- Middleware.
- Autenticación.
- APIs.
- Integraciones externas.
- Esquema PostgreSQL.
- Migraciones.
- Configuración AWS.
- Variables de entorno.
- Logs.
- Pruebas.
- Documentación.

Busca especialmente funcionalidades relacionadas con:

- Empresas.
- Sucursales.
- Usuarios.
- Productos.
- Precios.
- Listas de precios.
- Promociones.
- Etiquetas.
- Proveedores.
- Credenciales.
- Gateways.
- Aprovisionamiento.
- Sincronización.
- Plantillas.
- Importación de datos.
- Auditoría.

No te limites a revisar nombres de archivos. Inspecciona la implementación real y verifica las relaciones entre frontend, backend y base de datos.

Identifica:

- Interfaces visuales sin backend funcional.
- Endpoints incompletos.
- Servicios con datos simulados.
- Operaciones hardcodeadas para un fabricante.
- Lógica de precios duplicada.
- Falta de historial.
- Falta de control de permisos.
- Procesos sin manejo de errores.
- Funcionalidades que no están conectadas de extremo a extremo.

---

# 22. Matriz de madurez funcional

Genera una matriz comparativa entre Fast-Price V2 y las funcionalidades de referencia.

Estados:

- IMPLEMENTADO: funcional y comprobado en el código.
- PARCIAL: existe una implementación incompleta.
- FRONTEND ONLY: interfaz sin lógica backend completa.
- BACKEND ONLY: backend sin interfaz completa.
- NO IMPLEMENTADO: no existe.
- REQUIERE VALIDACIÓN: no puede comprobarse su funcionamiento.

Incluye como mínimo:

| Funcionalidad | Estado actual | Evidencia en código | Brecha detectada | Prioridad | Esfuerzo |
|---|---|---|---|---|---|
| Multiempresa | | | | | |
| Multisucursal | | | | | |
| Catálogo de productos | | | | | |
| Gestión de precios | | | | | |
| Historial de precios | | | | | |
| Programación de precios | | | | | |
| Cambios masivos | | | | | |
| Listas de precios | | | | | |
| Promociones | | | | | |
| Integraciones de datos | | | | | |
| Gestión de etiquetas | | | | | |
| Multi-proveedor ESL | | | | | |
| Aprovisionamiento | | | | | |
| Plantillas | | | | | |
| Aplicación móvil | | | | | |
| Dashboard | | | | | |
| Auditoría | | | | | |
| Automatizaciones | | | | | |
| Seguridad | | | | | |

Agrega funcionalidades adicionales descubiertas.

No marques una funcionalidad como implementada únicamente porque exista una tabla, componente o endpoint. Comprueba que tenga un flujo operativo coherente.

---

# 23. Evaluación de madurez

Asigna una calificación de 0 a 5 por área:

| Nivel | Descripción |
|---|---|
| 0 | No existe |
| 1 | Diseño o estructura inicial |
| 2 | Implementación parcial |
| 3 | Funcionalidad operativa básica |
| 4 | Implementación madura y validada |
| 5 | Implementación avanzada, escalable y preparada para producción |

Evalúa:

1. Arquitectura general.
2. Frontend.
3. Backend.
4. Base de datos.
5. Multi-tenant.
6. Catálogo.
7. Gestión de precios.
8. Historial y programación de precios.
9. Promociones.
10. Gestión de dispositivos.
11. Integración con fabricantes.
12. Motor de aprovisionamiento.
13. Plantillas.
14. Sincronización de datos.
15. Seguridad.
16. Escalabilidad.
17. Monitoreo.
18. Pruebas.

Presenta puntuación general y justificación por área.

No confundas código desarrollado con funcionalidad probada en producción.

Los porcentajes globales deben explicar su método de cálculo y no deben presentarse como métricas objetivas si solo son estimaciones.

---

# 24. Identificación de brechas y roadmap

Genera un roadmap por fases.

## Fase 1: Correcciones estructurales

- Arquitectura.
- Seguridad.
- Integridad de datos.
- Multi-tenant.
- Deuda técnica crítica.

## Fase 2: Gestión de precios

- Modelo de precios.
- Precios por sucursal.
- Historial.
- Programación.
- Cambios masivos.
- Listas y reglas.
- Auditoría.
- APIs.

## Fase 3: ESL Multi-Vendor

- Abstracción de proveedores.
- Adaptadores.
- Capacidades.
- Configuración por sucursal.
- Gateways.
- Inventario de dispositivos.

## Fase 4: Provisioning Engine

- Colas.
- Procesamiento asíncrono.
- Reintentos.
- Idempotencia.
- Auditoría.
- Monitoreo.

## Fase 5: Template Management

- Editor visual.
- Compatibilidad por modelo.
- Versionamiento.
- Publicación y rollback.

## Fase 6: Promociones y sincronización retail

- Motor de promociones.
- Importaciones.
- Integraciones.
- Sincronización incremental.
- Reglas de precedencia.

## Fase 7: Operaciones móviles

- Escaneo.
- Asignación.
- Consulta.
- Operaciones de tienda.

## Fase 8: Escalabilidad y producción

- Pruebas de carga.
- Monitoreo.
- Recuperación.
- Seguridad.
- Optimización de costos AWS.

Para cada fase especifica:

- Funcionalidades.
- Componentes existentes que se reutilizarán.
- Componentes que deben modificarse.
- Componentes nuevos.
- Cambios PostgreSQL.
- Cambios Angular.
- Cambios Node.js.
- Cambios AWS.
- Dependencias.
- Complejidad.
- Riesgos.
- Criterios de aceptación.
- Estimación de esfuerzo.

Prioriza por valor de negocio, riesgo y dependencias. No desarrolles fases posteriores antes de resolver dependencias críticas.

---

# 25. Reglas obligatorias durante la auditoría

1. No modifiques archivos durante esta primera auditoría.
2. No ejecutes migraciones.
3. No elimines funcionalidades.
4. No propongas reconstruir módulos funcionales sin justificación.
5. No inventes funcionalidades existentes.
6. No asumas que un fabricante ofrece API pública para todas las operaciones.
7. No asumas que todos los modelos ESL tienen las mismas capacidades.
8. No hardcodees proveedores en la lógica de negocio.
9. No mezcles credenciales de empresas.
10. No implementes llamadas a fabricantes directamente desde Angular.
11. No ejecutes aprovisionamientos reales durante la auditoría.
12. No expongas secretos ni credenciales.
13. Prioriza reutilización y cambios incrementales.
14. Documenta errores existentes y su impacto.
15. Diferencia funcionalidades verificadas, inferidas y pendientes de validación.
16. No audites ni modifiques Fast-Price V1.
17. No cambies el alcance de V2 sin autorización.
18. No asumas que el precio publicado en una etiqueta equivale al precio confirmado físicamente.
19. No sobrescribas precios ni datos históricos durante pruebas.
20. No ejecutes operaciones destructivas ni cambios en ambientes productivos.

---

# 26. Entregables obligatorios

Genera los siguientes documentos Markdown dentro de una carpeta de documentación de auditoría de Fast-Price V2. Si ya existe una estructura de documentación apropiada, reutilízala sin sobrescribir archivos existentes.

### 1. AUDITORIA_GENERAL_V2.md

Diagnóstico completo, arquitectura actual, funcionalidades existentes y nivel de madurez.

### 2. MATRIZ_FUNCIONAL_V2.md

Comparación detallada entre Fast-Price V2 y las funcionalidades de referencia de ShelfTalker, incluyendo gestión de precios.

### 3. ARQUITECTURA_OBJETIVO_V2.md

Arquitectura propuesta, diagramas, componentes y responsabilidades.

### 4. MODELO_DATOS_V2.md

Modelo PostgreSQL actual frente al recomendado, con modificaciones necesarias para precios, promociones y ESL.

### 5. ROADMAP_DESARROLLO_V2.md

Plan de implementación por fases, prioridades, dependencias y estimación de esfuerzo.

### 6. INTEGRACION_PROVEEDORES_ESL_V2.md

Arquitectura multi-vendor, contratos, adaptadores, capacidades y motor de aprovisionamiento.

### 7. GESTION_PRECIOS_V2.md

Diagnóstico específico del módulo de precios, modelo funcional recomendado, reglas, historial, programación, cambios masivos, integración con promociones y publicación ESL.

### 8. RIESGOS_Y_DEUDA_TECNICA_V2.md

Problemas encontrados, riesgos de producción y deuda técnica.

Incluye referencias a rutas, archivos, clases, funciones, endpoints, tablas y migraciones reales que sustenten cada conclusión.

No incluyas secretos, tokens, contraseñas ni datos sensibles.

---

# 27. Resultado esperado

Quiero conocer con precisión qué tan avanzado está **Fast-Price V2** respecto a una plataforma profesional como ShelfTalker y qué tan completa está su capacidad de administrar precios de forma independiente y publicar esos precios en etiquetas electrónicas.

La pregunta principal es:

**¿Cuánto del trabajo necesario para construir una plataforma SaaS de gestión de precios y ESL Multi-Vendor comparable con ShelfTalker ya está resuelto en Fast-Price V2 y cuánto falta por desarrollar?**

La respuesta final debe incluir:

- Porcentaje estimado de madurez funcional.
- Nivel de madurez arquitectónica.
- Madurez específica del módulo de precios.
- Madurez específica de ESL Multi-Vendor.
- Principales fortalezas.
- Principales debilidades.
- Funcionalidades listas.
- Funcionalidades parciales.
- Funcionalidades nuevas.
- Riesgos de escalabilidad.
- Riesgos de consistencia de precios.
- Riesgos de integración con fabricantes.
- Recomendación de la siguiente fase.
- Estimación de esfuerzo por fase.

No inventes porcentajes ni avances. Fundamenta las estimaciones con evidencia del repositorio V2.

## Instrucción final

**En esta primera ejecución realiza únicamente la auditoría y genera los entregables. No modifiques código, no ejecutes migraciones y no despliegues cambios hasta que el diagnóstico haya sido revisado y aprobado. Todo el trabajo debe limitarse exclusivamente a Fast-Price V2.**
