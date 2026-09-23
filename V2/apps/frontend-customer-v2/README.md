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
