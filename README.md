# Compass Finance client

React screens for staff/provider login, a staff division-selection landing page, and the portal foundation.

Run `npm install`, then `npm start` from this directory, with the API running separately in `server/`. Open http://localhost:3000. Restart the development server after changing `package.json` so it loads the `/api` proxy configuration.

The staff sign-in uses the local API. After sign-in, permitted source divisions appear as selectable cards on a standalone landing page. The list refreshes every 30 seconds while visible and when the user returns to the page, with search and manual refresh controls. The name dropdown opens Settings for staff accounts, permissions, division access, signing-video controls and personal password changes. Provider accounts are created from their staff-side provider profile using the Orion ID. Both portals require new accounts to replace the temporary password before access. The shared calendar remains internal. Accounting reviews and releases VDP statements to providers individually or in batches; providers can ask questions and approve them. Compass Finance handles bookkeeping only and never initiates bank transfers or moves funds.

See [the project README](../README.md) for demo credentials configuration and database boundaries.

Checks: `npm test -- --watchAll=false --runInBand` and `npm run build`.
