# RIESGOS_Y_DEUDA_TECNICA_V2.md

## 1. Principales riesgos detectados

### 1.1. Riesgos de consistencia de precios

La arquitectura actual asocia el precio a `products.price`, pero la lógica comercial requiere separar:

- precio maestro
- precio vigente por tienda
- precio publicado
- precio físico confirmado

Sin esta separación, la plataforma puede publicar un precio que no coincide con la intención del negocio ni con la regla que correspondía en esa sucursal.

### 1.2. Riesgos de integración con fabricantes

Se tiene un adaptador real para ZKong y simuladores para pruebas locales, pero la plataforma todavía no certifica fabricante adicional. La documentación misma reconoce que el alcance real actual es ZKong y que otros proveedores requieren certificación separada: [V2/docs/ESL_CRM_V2_ROADMAP.md](../ESL_CRM_V2_ROADMAP.md).

### 1.3. Riesgos de producción

- no hay un dominio de precios completo con historial
- no hay programación masiva con reglas de conflicto
- no hay actualización profesional de promociones y vigencias
- no hay prueba de carga de negocio de pricing

### 1.4. Riesgos de seguridad y credenciales

La documentación habla de secretos y conexión segura para proveedor, pero exige validación en producción y procedimientos de rotación, backup y rollback. Debe verificarse que la implementación de producción cumpla con esos gates antes de crecimiento general: [V2/docs/PRODUCTION_READINESS.md](../PRODUCTION_READINESS.md).

---

## 2. Deuda técnica identificada

1. Precio acoplado al modelo de producto.
2. Lack of separate domain for price lists, promotions, and scheduled changes.
3. `promotion_text` used as placeholder instead of pricing engine.
4. Incomplete capabilities matrix by provider/model/firmware.
5. Product sync exists, but not a full publication lifecycle tied to price validity and store policy.
6. Dashboard business metrics are still limited compared to operational retail management.

---

## 3. Impacto funcional

Este nivel de deuda afecta directamente a:

- diseño de promociones
- reglas por sucursal
- consistencia de precios
- trazabilidad y auditoría
- comparativas entre tiendas
- negocio de retail pricing en general

---

## 4. Recomendación

La acción prioritaria no es ampliar proveedores, sino cerrar la brecha del dominio comercial del precio. Cuando eso esté resuelto, V2 podrá avanzar con mayor seguridad a planes de multi-vendor, plantillas avanzadas y operación retail completa.
