# INTEGRACION_PROVEEDORES_ESL_V2.md

## 1. Estado actual

La integración multi-proveedor ya existe como una capa de diseño y como implementación parcial:

- provider registry: [V2/apps/backend-v2/src/adapters/production-registry.js](../../apps/backend-v2/src/adapters/production-registry.js)
- ZKong adapter: [V2/apps/backend-v2/src/adapters/zkong/zkong-adapter.js](../../apps/backend-v2/src/adapters/zkong/zkong-adapter.js)
- provider schema: [V2/apps/backend-v2/prisma/schema.prisma](../../apps/backend-v2/prisma/schema.prisma)
- roadmap: [V2/docs/ESL_CRM_V2_ROADMAP.md](../ESL_CRM_V2_ROADMAP.md)

Se representa un modelo provider-neutral con `esl_providers`, `esl_connections` y `esl_store_mappings`, y la lógica de resolución de la conexión por `connectionId` persistido.

---

## 2. Fortalezas de la arquitectura actual

- separación entre negocio y adaptador
- autenticación y secretos separadas del negocio
- capacidades por proveedor y conexión
- outbox + reconciliation para operations ambiguas
- routing basado en etiqueta persistida
- broker de providers y registry

---

## 3. Debilidades de la integración actual

1. El alcance real de fabricación está centrado en ZKong.
2. No hay certificación de otros fabricantes reales.
3. La capa de capacidades requiere más validación por modelo/firmware.
4. La plataforma no tiene un catálogo profundo de capacidades de fabricantes ni reglas de compatibilidad visual.
5. La integración real de etiquetas aún requiere validación de producción real.

---

## 4. Arquitectura recomendada

```text
provider-registry
  -> provider-factory
  -> adapter-contract
  -> adapter-zkong
  -> adapter-hanshow
  -> adapter-solum
  -> adapter-pricer
  -> provider-router
  -> publication-orchestrator
```

Cada adaptador debe ser responsable de:

- autenticación
- credenciales
- payload mapping
- publish/unpublish
- bind/unbind
- status checks
- error normalization
- retry logic and contract validation

---

## 5. Criterios de certificación por fabricante

Antes de dar por válido un nuevo proveedor se debe verificar:

- autenticación real
- credenciales y secret storage
- store mapping and external IDs
- product publication and refresh
- binding/unbinding
- template assignment
- access point assignment
- reconciliation and ambiguity handling
- model capability matrix

---

## 6. Recomendación

V2 ya está en una etapa técnica adecuada para un piloto con ZKong y para un diseño general de adaptadores, pero todavía no está lista para decir que es una plataforma “multi-vendor certificada” en sentido productivo. La siguiente etapa debe pasar por validación real de un segundo proveedor, no por ampliar la complejidad sin certificación.
