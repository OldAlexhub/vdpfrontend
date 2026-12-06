# Compass Finance client

React screens for staff/provider login, a staff division-selection landing page, and the portal foundation.

Run `npm install`, then `npm start` from this directory, with the API running separately in `server/`. Open http://localhost:3000. Restart the development server after changing `package.json` so it loads the `/api` proxy configuration.

Sign-in uses the configured Compass Finance API. After sign-in, permitted source divisions appear as selectable cards on a standalone landing page. The list refreshes every 30 seconds while visible and when the user returns to the page, with search and manual refresh controls. The name dropdown opens Settings for staff accounts, permissions, division access, signing-video controls and personal password changes. Provider accounts are created from their staff-side provider profile using the Orion ID. Both portals require new accounts to replace the temporary password before access. The shared calendar remains internal. Accounting reviews and releases VDP statements to providers individually or in batches; providers can ask questions and approve them. Compass Finance handles bookkeeping only and never initiates bank transfers or moves funds.

See [the project README](../README.md) for configuration and database boundaries.

Checks: `npm test -- --watchAll=false --runInBand` and `npm run build`.

Settings > Users > Edit account updates existing staff permissions and division access. Successful saves update the table immediately; access changes require the affected account to sign in again. Settings > Data sync shows the last successful hourly warehouse refresh and provides Sync now. Source data is saved only in the project database; the warehouse remains read-only.
