# shared-ui

Shared UI tokens and components for admin/customer V2 portals.

## Goals
- Consistent design system across V2 apps.
- Accessibility and responsive behavior by default.
- Reusable feedback components for operation status and errors.
- Reusable provider badge/filter, connection health indicator, capability-disabled action, and grouped batch-result components.
- Provider identity remains visible but operational controls use neutral language.

## Implemented workspace baseline

- `src/tokens.css` defines the shared palette, higher-contrast secondary text, focus
  color and panel radius.
- `src/workspace.css` is imported by both V2 portals. It defines shared control
  sizing, readable inventory text, focus-visible treatment, filter toolbars,
  selected-row treatment, feedback and responsive rules.
- Preserve the existing green/coral identity. A provider is not identified solely
  by color: its name and destination connection remain visible.
- Primary workspace buttons and selects have a minimum height of 44 CSS pixels;
  label checkboxes are 24 by 24 pixels inside clickable label rows.
- Mobile navigation supports a close button, Escape, Tab wrapping and focus
  restoration. Closed mobile rails are removed from keyboard navigation by
  visibility; the underlying main region is inert while the menu is open.
- A skip link and `aria-current` identify the content region and active section.
- Reduced-motion preferences disable nonessential CSS animations/transitions.
- The camera uses a native modal dialog with explicit Escape/close actions.

## Inventory and binding interaction

- Customer search covers product title/SKU/GTIN and label code, provider,
  connection, store and supplied product titles. Label lists can be narrowed by
  provider, connection and binding state. Administrator catalogs support search
  and provider filters.
- Filtering is client-side over the loaded workspace, **not server pagination**.
  Lists initially render 50 records and expose an explicit "Show more" action.
  Backend paging/virtualization remains necessary before large production
  inventories are supported.
- Selections survive filtering and show their full count and destination
  connection count. A clear-selection action remains available.
- Binding requires explicit product selection. Pending bindings and connections
  without effective binding capability are unavailable; they are not displayed
  as freely available labels.
- Enforce the API's maximum of 20 labels before submission. Partial results leave
  unsuccessful labels selected and show a review notice, never full-success text.
- Manual barcode input is evaluated on commit (change/Enter), not on every
  keystroke. Duplicate label codes across connections require disambiguation;
  the first match is never silently chosen.
- Errors remain visible in every relevant section with retry. Loading is
  announced separately from empty results. Unsupported sections are described as
  in development, without fabricated zero-record totals.
- New UI strings are available in English, Spanish, French and Portuguese.
- Administrator rerouting is an explicit simulator-only confirmation, not a
  side effect of changing a select. Register the existing label's destination
  identity first, then request reassignment; do not create a second local label
  as a shortcut. Both operations are validated by the server. If reassignment
  fails after identity registration, the route stays unchanged and the error
  remains visible; the registered identity is not rolled back across requests.

## Standards and references

These are implementation targets, not a claim of complete WCAG certification:

- [WCAG 2.2 - target size minimum](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html):
  AA requires at least 24 by 24 pixels or the applicable spacing/other exceptions;
  44-pixel primary control height is this project's more comfortable baseline.
- [WCAG 2.2 - reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html):
  check key workflows at 320 CSS pixels without page-level horizontal overflow.
- [WCAG 2.2 - focus visible](https://www.w3.org/WAI/WCAG22/Understanding/focus-visible.html):
  keyboard focus must remain apparent.
- [Nielsen Norman Group - usability heuristics](https://www.nngroup.com/articles/ten-usability-heuristics/):
  visibility of system status, error prevention, consistency and recovery.
- [IBM Carbon - data tables](https://www.carbondesignsystem.com/building-blocks/core/components/data-table/guidelines):
  distinguish selection, filtering, batch actions and result feedback.

## Validation checklist

1. Check overview, catalogs, bindings and onboarding at 320, 768 and 1440 CSS
   pixels. Long provider/product names must wrap instead of hiding their meaning.
2. Use keyboard only: skip link, mobile menu open/close/Escape/Tab, filters,
   selection and scanner close. Verify focus returns to the initiating control.
3. Verify empty inventory, no filter matches, loading, request failure and partial
   batch outcomes separately.
4. Test the same label code in two different connections; scanning must require
   connection disambiguation.
5. Confirm filtering does not clear hidden selections and the twentieth-label
   limit prevents a twenty-first selection.
6. Run both portal test suites and production builds after shared-style changes.
   Browser fixture checks do not replace live adapter certification, assistive
   technology testing or production API integration tests.
