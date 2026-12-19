# Finesheet UI guide

Apply this guide when creating or editing the authenticated Finesheet interface, including dashboards, tables, filters, forms, and modals. Apply it to the UI touched by the task. Keep the public site on its existing visual system unless the task changes it.

## Visual direction

- Use Finesheet navy `#304674` as the primary brand color. Use it for page titles, active navigation, primary actions, and the most important metric when the page calls for a highlighted card.
- Keep the surrounding dashboard calm with softened blue-gray and sand surfaces, white panels, fine borders, and restrained shadows. Use the navy treatment once in a metric group so it remains meaningful.
- Use slate neutrals for body text and supporting surfaces. Reserve green, amber, and red for actual status or feedback. Pair status colors with a label or icon.
- Keep gradients subtle and within one color family. Use the established palette for new dashboard elements before introducing additional accent colors.

## Dashboard palette

Use the approved [Stock Profile Dashboard](resources/js/components/StockProfileDashboard.jsx) as the reference for these card treatments. The colors also work for equivalent roles on other dashboards.

| Role | Light surface | Light text | Dark surface | Dark text |
| --- | --- | --- | --- | --- |
| Cool primary metric | `#EFF4F8` to `#E1EAF3` | `#304674` | `#263649` to `#2C3F54` | `#DBEAF8` |
| Supporting metric | `#F3F4F8` to `#E7EAF1` | `#38465F` | `#2B3243` to `#343D50` | `#E0E5F0` |
| Warm supporting metric | `#F8F4EC` to `#F0E8DA` | `#604D37` | `#39332B` to `#453A2D` | `#F2E6D3` |
| Highlighted metric | `#304674` to `#25395F` | `#F5F7FC` | `#334B79` to `#2C3F66` | `#F5F7FC` |

- Use muted blue `#6B92B2`, slate `#7E829F`, and navy-blue `#476796` for value series. Blue `#5F83A8` and sand `#B28D60` distinguish stock movement series. Keep legends and tooltips available and choose series colors that remain identifiable in both themes.
- Align data by purpose. Use compact labels, bold tabular figures, and quieter supporting text. Format rupiah, quantities, and dates for `id-ID`. Derive values and changes from available data and represent missing data explicitly.

## Components and layout

- Reuse the React, Tailwind, and ApexCharts components already in the repo. Start with [the authenticated app layout](resources/views/components/layouts/AppLayout.jsx), [shared UI styles](resources/css/app.css), and the nearest existing page.
- Use [FinesheetSelect](resources/js/components/ui/FinesheetSelect.jsx) for dropdowns and [SupplierSelect](resources/js/components/SupplierSelect.jsx) for searchable supplier filters. Preserve keyboard focus, selected states, and multiple selection where the workflow uses them. Keep the stock dashboard period selector as one dropdown.
- Follow [Stock Management](resources/js/pages/StockManagement.jsx) for dashboard density. Use two columns for compact metric cards on phones when labels and numbers fit, then up to four columns on wide screens. Stack chart panels on narrow screens and give wide tables their own horizontal scrolling area.
- Keep the mobile navbar visible as the main content scrolls. Preserve the app layout's viewport sizing and `#main-scroll-container` behavior.
- Use existing icon components and consistent control sizes. Keep headings and labels tied to real content or actions.
- Use inline text for passive metadata such as marketplace, supplier, and quantity. Highlight it with font weight, a palette color, or a meaningful icon. Use a status dot with a text label for connection or live indicators.
- Use a flat pastel fill with a small corner radius (`rounded-sm`) when a status needs a stronger highlight. Keep passive labels free of pill shapes, enclosing borders, and shadows. Keep space between adjacent labels and let long status text wrap at word boundaries.

## Modals

- Use [ModalOverlay](resources/js/components/ui/ModalOverlay.jsx) for application dialogs. Its portal to `document.body` keeps the panel centered in the viewport and the backdrop above the navbar, sidebar, and page content.
- Apply dimming and blur through the shared backdrop. Keep the dialog panel opaque and give it a viewport gutter and a readable maximum width.
- Keep long dialogs scrollable at short viewport heights, with access to the heading and action buttons. Give each dialog an accessible name and keep dropdown menus within the modal's portal layer.
- Verify that the backdrop reaches all four viewport edges and that the panel stays centered when shown after scrolling. Check long forms, nested confirmations, and dropdowns on a narrow screen and in both themes.

## UI verification

- Run `npm run build` after frontend changes. On Windows PowerShell, use `npm.cmd run build` if the npm script shim is blocked.
- Check the edited page in light and dark themes at a narrow mobile width and a desktop width. Verify readable labels and amounts, visible focus, and menus contained within the viewport. For navigation changes, exercise touch scrolling and opening the menu after scrolling.
- Keep this file as the shared source for agent UI instructions. Update it when the owner approves a change to the design system.
