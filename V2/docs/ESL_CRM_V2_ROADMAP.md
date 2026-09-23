# ESL CRM V2 Roadmap

## Vision
Build a multi-tenant CRM platform where each company can operate labels from multiple manufacturers simultaneously through one neutral contract. The selected label determines the provider connection used for binding and subsequent operations.

## Product pillars
- Provider lifecycle CRM
- Company-scoped operations
- Capability-driven UX
- Secure secret lifecycle
- Observable and resilient sync engine

## Delivery streams
- Platform core (backend-v2 + fast-price)
- Admin CRM (frontend-administrator-v2)
- Customer operations (frontend-customer-v2)
- Import client modernization (dama-productd-v2)
- Provider onboarding factory (provider-sdk + contract tests)

## Delivery order
1. Enforce multi-connection data invariants and seed ZKONG as the first provider.
2. Implement the adapter registry, label-based dispatcher, effective capability checks, and neutral operation contracts.
3. Migrate ZKONG authentication from Python to Node with parity tests and a controlled fallback.
4. Deliver Admin connection/inventory assignment workflows and Customer provider-aware label/binding views.
5. Add queue workers, reconciliation, circuit breakers, metrics, and a second-provider fake adapter test.
6. Onboard each real additional provider through the SDK and certification checklist.

## Acceptance scenario
One company has active ZKONG and Provider B connections. A ZKONG label and a Provider B label can bind to the same local product. The backend creates independent product mappings, routes each operation to the correct adapter, and prevents cross-connection binding even if a client tampers with the payload.

During company creation, the administrator may configure both connections, configure only ZKONG, or defer provider setup entirely. If Provider B authentication fails, the company and successful ZKONG connection remain available while Provider B is marked `action_required` for later retry.
