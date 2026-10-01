# frontend-customer-v2

Customer portal for ESL operations using neutral APIs.

## Core rules
- No provider credentials in browser.
- Provider context loaded from backend.
- Features controlled by provider capabilities.
- Neutral terminology and error handling.
- Provider and connection are read-only metadata on purchased/assigned labels.
- Selecting a label determines the provider destination; the user never selects an API or supplies a connection ID for binding.

## Main capabilities
- Product and label sync.
- Bind and unbind operations.
- Filter labels and bindings by provider, store, status, and product.
- Show provider badges/names and read-only connection health without exposing credentials or native IDs.
- Disable unsupported actions from effective capabilities returned by the backend.

## Binding UX
The user selects a product and one or more eligible labels. The confirmation groups labels by provider connection and shows independent progress/results. A single batch spanning providers is split by the backend into connection-scoped jobs while preserving one parent correlation ID.

## Current implementation
- Standalone Angular 21 customer portal with responsive product, label, and binding views.
- Overview checks the V2 API and PostgreSQL readiness through the local `/api` development proxy.
- In local demo mode, the portal loads products/labels from the demo company, supports mixed-provider binding batches, displays per-label routing results, and can unbind active links.
- Binding includes V1-style manual/camera product and label capture, sync/unbind actions, and a reloadable local catalog count panel.
- Login is restricted to the `customer` role and stores its short-lived JWT in tab-scoped `sessionStorage`; the backend scopes requests to the company assigned to that account.
- Provider destination is omitted from binding requests; the backend resolves each adapter from the persisted label connection. Demo routes are authenticated, loopback-only, and not production endpoints.
- The sampled V1 source does not carry an explicit currency, so demo products retain the amount but leave currency unset instead of assuming USD.
- Run `npm install`, `npm test`, and `npm run build` from this folder. Development server: `http://localhost:4203`.
