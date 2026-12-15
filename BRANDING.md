# Big Star branding

The application uses the supplied **Big Star Logo - Compass (1).svg**. VDP statements use **Big Star Logo - Transit Color.png**, including printed statements. The copies in `src/assets` preserve the original files byte for byte; the browser icon also uses the supplied Compass artwork.

The shared palette and typography are in `src/index.css`, based on **Big Star Brand Guide - LOGO & COLORS (1).pdf**, pages 9, 11 and 15:

- Purple `#70408C`: primary actions and navigation, with white text.
- Gold `#F8B619`: accents, with black text when used as a background.
- Black and white: primary text and surfaces.
- Secondary red `#A42F25` and blue `#33459B`: errors and information. Supporting pale surfaces and muted text are UI tints.
- Arial: the guide's fallback when Gilroy is unavailable; no external font requests.

`src/ui.js` and `src/Brand.css` keep the original logo proportions, white backgrounds and clear space. Login, staff and provider portals, contracting and statement layouts share these styles. Print rules preserve the Transit logo and retain the existing statement pagination controls.

The provider workspace uses `src/ProviderPortal.css` for its profile header, purple/gold navigation, performance cards, date filters, operator table, responsive statement list and account settings. Performance remains available before any VDP is released. Released documents keep the Transit logo; the portal header and navigation are omitted from statement printing. Small screens use statement cards and a keyboard-scrollable operator table.

This is a presentation change. Authentication, permissions, financial calculations, stored statement data, source imports and original contract/invoice templates are unchanged. All changes remain local for code review; publishing requires explicit approval.
