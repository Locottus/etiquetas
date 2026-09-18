# dama-productd-v2

Neutral import client for product ingestion and provider publication.

## Rules
- Uses `publishToProvider` only.
- Never sends provider credentials.
- Never resolves provider destination on client side.
- Keeps local import result separate from provider publication result.

## Integration endpoints
- Domain import endpoint remains neutral.
- Backend resolves destination provider by authenticated company.
