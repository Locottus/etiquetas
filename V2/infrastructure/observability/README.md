# observability

Observability baseline for ESL CRM V2.

## Requirements
- Correlation ID in all provider operations.
- OpenTelemetry context propagated across HTTP, queue, worker, and adapter calls.
- Metrics by company, provider, connection, and operation type.
- Parent/child operation linkage for batches split across provider connections.
- Structured logs with strict secret redaction.
- Health, rate-limit, circuit-breaker, and capacity signals per connection.
- Alerts for error budget, latency, queue depth, mapping drift, and provider outages.
