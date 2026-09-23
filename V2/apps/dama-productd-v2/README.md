# dama-productd-v2

Neutral import client for product ingestion and provider publication.

## Rules
- Uses `publishToProvider` only.
- Never sends provider credentials.
- Never infers provider destination on the client side.
- Keeps local import result separate from provider publication result.

## Integration endpoints
- Domain import endpoint remains neutral.
- A local-only product import needs no connection.
- Publication requires either an authorized explicit `connectionId` selected from backend-provided options or a target label whose persisted connection supplies the destination.
- Publishing to several connections creates one child result per connection; partial failure does not roll back the local import.
