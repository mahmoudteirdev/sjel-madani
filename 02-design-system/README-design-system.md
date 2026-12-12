Sjel Madani is the interface for a civil registry and employee directory: 3,559,320 citizen records and 13,873 employee records, searched offline from a local SQLite index, on desktop (Electron/Tauri, frameless window) and on the web. Arabic and right-to-left first. The interface should feel authoritative, quiet and fast: dense tables, few colours, nothing decorative that slows a lookup.

> All names, IDs and counts in the previews are fictional and only illustrate the layout.

## Content fundamentals

- **Write in Modern Standard Arabic, short and plain.** Labels are nouns ("اسم الأم", "تاريخ الميلاد"), buttons are verbs ("بحث", "تصدير", "نسخ الهوية"). No exclamation marks, no emoji.
- **Address the user only when needed**, in the neutral imperative: "اترك الحقل فارغًا لتجاهله." Never "عزيزي المستخدم".
- **Use the registry's own field names** exactly: الاسم، اسم الأب، اسم الجد، العائلة، اسم الأم، المحافظة، المنطقة، الحي، الناحية، رقم المنزل؛ for employees الرقم الوظيفي، العمل، الدرجة، مكان العمل، تاريخ بداية العمل.
- **Digits are Latin (0–9) everywhere data appears**: IDs, dates, counts, latencies. Dates are ISO `YYYY-MM-DD`. Counts use comma grouping (`3,559,320`); compact counts use `3.55M` only in pills and nav.
- **Show a national ID as three groups of three** (`401 237 958`) in `id` / `id-lg`, and copy it without spaces. Never put an ID in a URL or a window title.
- **Say what happened, then what to do.** Empty state: "لا توجد نتائج لـ «…»" + one concrete suggestion ("جرّب حذف اسم الجد أو تفعيل المطابقة الذكية"). Errors name the cause ("رقم الهوية يتكون من 9 أرقام").
- **Bilingual mode** (optional) flips to `dir="ltr"`, sets body copy in `body-en` and labels in `label-en`, in sentence case.

## Visual foundations

### Direction and layout
- Set `dir="rtl"` and `lang="ar"` on the app root. Write every margin, padding, border and position with logical properties (`inline-start/end`), so LTR mode is free.
- The navigation rail sits on the **start** side (right in Arabic); the detail drawer slides in from the **end** side (left in Arabic) and keeps the results visible beside it.
- Isolate every Latin data run inside Arabic text: wrap IDs, dates and numbers in `.sm-mono` or `.sm-num` (both set `direction: ltr; unicode-bidi: isolate`). Without it, `401 237 958` renders as `958 237 401`.
- Desktop: title bar `titlebar-h`, sidebar `sidebar-w` (collapses to `rail-w`), page header `topbar-h`, content gutter `space-6`. Web: top bar `topbar-h` with horizontal nav; under 640px the nav becomes a drawer sheet and tables become cards.
- Spacing runs on a 4px grid (`space-1` … `space-16`); layout gaps use 8px steps (`space-2`, `space-4`, `space-6`, `space-8`).

### Colour
- Ground: `bg` behind everything, `surface` for panels, tables and the drawer, `surface-sunken` for the nav, table headers and ID wells, `surface-raised` for anything floating.
- Text: `ink` for content, `ink-muted` for labels and headers, `ink-subtle` for placeholders and meta. All three hold 4.5:1 on every surface in both themes.
- Brand: `primary` (deep navy) is the only strong fill in everyday UI: primary buttons, current page, selected checkbox. `primary-soft` + `primary-text` mark the active nav item and pressed chips. `navy-deep` is reserved for the dashboard hero band and the identity-card header.
- Accent: `accent` (teal-emerald) means **verified / linked / live**: the employee cross-reference badge, the index-ready dot, an enabled switch, the re-index action. Do not use it for decoration or for plain success.
- Status: `success`, `warning`, `danger`, `info` for icons and marks; `*-soft` grounds with `*-text` for badges and toasts. Every status also carries a word or icon; colour is never the only signal.
- `highlight` marks matched name parts in results (`<mark class="sm-hl">`); text on it stays `ink`.
- Dark mode is a full theme (`data-theme="dark"`), not an inversion: the accent lightens and takes dark text (`on-accent`), `primary` becomes a light navy with `on-primary` dark text.

### Type
- Arabic UI is set in **IBM Plex Sans Arabic** (`--font-sans`) at 400/500/600/700. Default UI text is `body` (14/24); dense table cells and list rows use `body-sm` (13/22). Do not tighten Arabic line height below these.
- Headings: `display` only in the dashboard hero, `title-lg` for page titles, `title` for the person's name in the drawer, `heading` for panel sections.
- Data uses Latin faces with tabular figures: **Inter** (`--font-latin`, `kpi`, `num`) for counts, **JetBrains Mono** (`--font-mono`, `id`, `id-lg`, `date`) for IDs, employee numbers, dates and file paths.
- Labels and column headers use `label` (12/18, 500), never all-caps in Arabic.

### Shape, borders, elevation
- Radii: `radius-sm` for controls, `radius-md` for menus and toasts, `radius-lg` for cards, panels, the palette and the search bar, `radius-xl` for the hero and identity card, `radius-full` for chips and pills.
- Dense data leans on hairlines: separate rows and sections with `border`; outline cards with `border` on `surface` (or `border-strong` on `bg`); outline inputs with `border-control`.
- Shadows only for things that float: `shadow-xs` controls, `shadow-sm` cards on `bg`, `shadow-md` popovers and toasts, `shadow-lg` palette, drawer and window.

### States and motion
- Hover: `surface-hover`. Selected row: `surface-selected` plus a 3px `primary` bar on the start edge. Pressed chip: `primary-soft` / `primary-text`.
- Focus: a solid 2px `focus` ring offset 2px on every interactive element; inputs swap their border to `focus`. It holds 3:1 on every surface in both themes.
- Disabled: `surface-sunken` fill, `ink-disabled` text, no shadow.
- Motion is short and functional: 120ms for hover/colour, 180ms ease-out for toasts and popovers, 220ms for the drawer slide. Skeleton shimmer stops under `prefers-reduced-motion`.

### Data density
- Default table row is `row-compact` (32px) on desktop and `row-default` (40px) when the user picks comfortable density. Sticky header on `surface-sunken`. Numeric columns align to the end with `sm-col-num`.
- Row actions appear on hover and on selection, never as permanent clutter. The ID cell always carries its copy button.
- Virtualize or paginate beyond 50 rows; show the result count and query latency in the toolbar.

## Iconography

- Icons are **Lucide** (ISC licence) at 1.75px stroke, 16px in controls and tables, 18px in navigation, 20px in the hero search. They inherit `currentColor` when inlined.
- In code, write `<i data-icon="search"></i>` and call `SjelMadani.hydrate()`; or call `SjelMadani.icon("search", 16)` for the SVG string. The SVG files are in the Icons asset group; as `<img>` they render in black ink (`#000` stroke via `currentColor`), so inline them when they must take a token colour.
- Icons are physical, not mirrored automatically: in RTL use `chevron-left` for "next / forward" and `chevron-right` for "previous / back".
- There is no logo yet. The mark is the letter «س» set in `--font-sans` 700 on `primary` with `on-primary`, `radius-sm`; the wordmark is «سجل مدني» in `--font-sans` 700 with "Sjel Madani" under it in `--font-latin`. Replace both when an official mark exists.

## Arabic search behaviour

- Smart matching (default) normalizes both the query and the index: أ/إ/آ/ٱ → ا، ى → ي، ة → ه، ؤ → و، ئ → ي، removes tashkeel and tatweel, converts ٠–٩ to 0–9, and joins compound prefixes (ابو / ام / عبد / بن / ابن + space). `SjelMadani.normalizeArabic()` implements the same rules for the client.
- One input accepts 1–4 name parts or a national ID. `SjelMadani.parseQuery()` returns `{kind: "id"}` for 5–10 digits, otherwise first / father / grandfather / family by position (two parts = first + family).
- Show that smart matching is on with the `.sm-norm` badge next to every search input; strict mode turns it neutral and reads «مطابقة حرفية».
- Highlight matched parts in results with `.sm-hl`, including normalized matches (a query «سجى» highlights «سجي»).

## Privacy in the interface

- Personal data stays on screen only where it is needed: the results table shows ID, name, mother's name, birth date and place; the drawer shows the rest.
- Copying an ID always confirms with a toast; printing and export show the record count before they run.
