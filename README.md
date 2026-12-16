# Compass Finance client

React staff and provider workspaces, currently enabled for Division 13 only. The division-selection landing page remains available as the entry point for future divisions; the server owns the enabled-division policy and authorization.

## Run and verify

Use `npm ci`, then `npm start` with the API running separately in `server/`. Open http://localhost:3000. The development proxy forwards `/api` to `http://127.0.0.1:4000`.

```powershell
npm test -- --watchAll=false --runInBand
npm run build
```

Tests use fake API responses. A build is a local validation step; deployment still requires review and approval.

## Screen ownership

| Module | Responsibility |
| --- | --- |
| `App.js` | Login, session confirmation, password-change gate and portal/signing/document entry routes |
| `StaffPortal.js`, `useDivisions.js` | Division-selection landing page, directory refresh, settings and selected workspace |
| `DivisionWorkspace.js` | Permission-aware sidebar, provider/operator/vehicle reporting and links between sections |
| `StatementQueue.js` | Current staff VDP queue, holiday calculation, review, push/recall and saved statement access |
| `StatementDocument.js`, `Division13Statement.js` | Shared statement rendering for staff/provider views and printing |
| `ProviderPortal.js` | Provider performance, released statements, questions and approval |
| `Contracting.js`, `ProfileContracts.js` | Existing-provider setup, dated amendments and signing workflow |
| `CalculationEngine.js` | Shared methods and division defaults |
| `Invoicing.js` | Division 13 customer invoices and workbook exports |
| `ScreenBoundary.js` | Loading and recovery for screens downloaded on demand |

Login loads only its entry code. Staff/provider portals, signing and document views load when used; staff settings and division sections also load on demand. Navigation remains outside section loading boundaries. `ContractBadge.js` is independent of the full profile editor so asset lists do not download contracting forms.

The old `Statements.js` builder and its polling hook were unused; `StatementQueue.js` is the active workflow. The standalone Payment schedule screen was also unused and has been removed. Shared calendar behavior remains on the server. Shared statement styles stay in `Statements.css`; both portals use the same branded document components.

Use the supplied Compass logo for the application and Transit logo for statements. Theme tokens are in `index.css`; avoid adding a second provider theme. Performance is available independently of statement release. Source refresh follows the saved-data workflow at 18:00 and 00:00 Eastern, with explicit Sync now; the division directory's small 30-second refresh is separate.

See [project rules](../AGENTS.md), [project setup](../README.md) and [cleanup notes](../server/CLEANUP.md). Never put database or Compass credentials in client configuration.
