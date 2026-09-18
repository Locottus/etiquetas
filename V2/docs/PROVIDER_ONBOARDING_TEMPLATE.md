# Provider Onboarding Template (from API Manual)

Use this template when integrating a new ESL provider.

## 1) Provider profile
- Provider code:
- API version:
- Auth model:
- Rate limits:
- Sandbox availability:

## 2) Capability mapping
- Stores: read/write/delete
- Products: read/publish/delete
- Labels: read/bind/unbind/refresh
- Templates: read/bind
- Access points: read/assign
- Media: upload/delete

## 3) Config schema
- Non-secret fields:
- Secret fields:
- Validation rules:

## 4) Endpoint mapping
- Provider endpoint -> Canonical operation
- Request mapper
- Response mapper

## 5) Error normalization
- Provider error code/message -> Neutral error code
- Retryable flags and backoff policy

## 6) Contract tests
- Happy path tests
- Auth failure tests
- Capability-not-supported tests
- Rate limit and timeout tests

## 7) Operational runbook
- Known failure modes
- Recovery steps
- Escalation contacts
