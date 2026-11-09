# ARQUITECTURA_OBJETIVO_V2.md

## 1. Objetivo de arquitectura

La arquitectura objetivo de Fast-Price V2 debe separar claramente entre:

- capa de negocio comercial (precios, promociones, reglas, listas)
- capa de operación ESL (proveedores, conexiones, binding, publication)
- capa de integración (ERP, POS, PIM, archivos, webhooks)
- capa de observabilidad y seguridad (secrets, audit, metrics, DLQ)

El diseño actual ya es un buen punto de partida, pero la arquitectura objetivo debe evolucionar para resolver la ausencia de modelos de precio y de prioridad comercial.

---

## 2. Arquitectura propuesta

```mermaid
flowchart TD
    A[ERP / POS / PIM / CSV / API] --> B[Integration Layer]
    B --> C[Price Domain Service]
    C --> D[Price Rules Engine]
    D --> E[Price Master / Store-specific Price]
    E --> F[Price Scheduler]
    F --> G[Publication Orchestrator]
    G --> H[ESL Provider Broker]
    H --> I[ZKong / Hanshow / Solum / Pricer]

    J[Company / Store / User / Permission] --> K[Multi-tenant Domain]
    K --> C
    K --> G

    L[Product Catalog] --> C
    L --> G

    M[Label Registry] --> G
    M --> H

    N[Audit / Correlation / Metrics / Secrets] --> C
    N --> G
    N --> H
```

---

## 3. Componentes de la arquitectura objetivo

### 3.1. Core platform

- `platform-core`: identities, companies, stores, users, RBAC
- `catalog-core`: products, SKUs, EANs, categories, attributes
- `price-core`: prices by company/store/product, schedules, history, validation
- `promotion-core`: campaigns, formulas, conflicts, precedence, final price resolution

### 3.2. Provider layer

- `provider-registry`
- `adapter-contracts`
- `provider-router`
- `provider-factory`
- `adapter implementations`

### 3.3. Publication and provisioning

- `provisioning-engine`
- `outbox queue`
- `reconciliation-worker`
- `dead-letter queue`
- `health and error tracking`

### 3.4. Integration layer

- CSV/Excel import
- ERP/POS import
- API connectors
- webhooks
- incremental sync

---

## 4. Principios de diseño

1. Separar precio maestro, precio vigente y precio publicado.
2. Resolver cada operación por `company_id`, `store_id`, `connection_id` y `product_id`.
3. No permitir que el cliente seleccione el proveedor de destino para etiquetas ya asociadas.
4. Mantener idempotencia, auditoría y historial de cada cambio.
5. Si un fabricante no soporta una operación, fallar explícitamente y no asumir éxito.
6. Decouple provider-specific logic from business logic.

---

## 5. Cambios necesarios en V2

### Backend

- añadir dominio `prices` independiente de `products`
- crear tablas de historial y programación
- definir motor de reglas y precedencia
- ampliar `esl_operation_logs` con contexto de price publication

### Base de datos

- `product_prices`
- `price_history`
- `price_lists`
- `price_rules`
- `scheduled_price_changes`
- `promotions`
- `promotion_assignments`
- `price_publication_events`

### Angular

- páginas para listas y reglas de precios
- historial y comparación por sucursal
- formularios de promos y cambios masivos
- dashboard de publicación y errores

### AWS / infra

- SQS/Dead Letter queues
- EventBridge or cron scheduler
- CloudWatch metrics
- Secrets Manager for provider credentials

---

## 6. Recomendación arquitectónica

La arquitectura actual de V2 ya tiene la base correcta para evolucionar, pero la siguiente evolución no debe apuntar a “superponer más lógica en `products.price`”. Debe hacerse un dominio de precios con sus propios servicios, tablas y flujos de validación.

El gran cambio es conceptual: el precio no es un campo del producto, sino una entidad comercial con estado, vigencia, origen, permisos y publicación asociada.
