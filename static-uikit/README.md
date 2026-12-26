# Static UIKit Handoff

## Scope
- `static-uikit/` is the final handoff package.
- `static-uikit/INDEX.html` is the launcher for the standalone prototype pages.
- This package is static HTML5 + UIkit page markup. It is **not** a ready-made UMI.CMS template pack.
- UMI.CMS developers will later split static pages into templates, includes, layouts, loops, and data bindings.
- React/Vite source files are **not** the source of truth for this handoff.
- `administration.html` is placeholder / developer-owned.

## Final handoff package
- `INDEX.html`
- `README.md`
- `pages/`
- `assets/`

## Not included in final handoff
- UMI/P0/P1 packs
- `partials/`
- `HANDOFF_MANIFEST.json`
- stale validation tools (`tools/validate-static-uikit.mjs`)
- React/Vite source files
- `src/`
- `public/`
- `package.json`
- `vite.config.*`

## Локальный просмотр

Из рабочей копии запустите мастер с учебными справочниками и откройте [список страниц](http://127.0.0.1:8080/static-uikit/INDEX.html).

```powershell
.\order-wizard\serve.cmd --mock --port=8080
```

Для отдельной статической поставки достаточно `INDEX.html`, `pages/` и `assets/`. Из каталога такой поставки можно запустить `python -m http.server 8080 --bind 127.0.0.1` и открыть `http://localhost:8080/INDEX.html`. Для имени `INDEX.html` важен регистр.

## Order reference preview

Из корня проекта запустите `order-wizard\serve.cmd --mock` для HTTP-справочника с тестовыми бумагами. Статическая страница также работает со встроенными образцами. [Запуск PHP и живой режим QORT](../order-wizard/README.md).

## Folder structure
- `INDEX.html` — launcher.
- `pages/` — standalone HTML prototype pages.
- `assets/css/` — UIkit, `crm-static.css`, components, pages, responsive, and print styles.
- `assets/js/` — UIkit, `crm-static.js`, and page scripts when explicitly linked.
- `assets/brand/`, `assets/icons/`, `assets/fonts/` — required static assets.

## Runtime scripts
Global scripts:

- `assets/js/uikit.min.js`
- `assets/js/uikit-icons.min.js`
- `assets/js/crm-static.js`

Page-specific scripts (active only when the matching HTML file explicitly links them):

- `404.html` → `assets/js/pages/404.js`
- `account-closure-request.html` → `assets/js/pages/account-closure-request.js`
- `contract-edit.html` → `assets/js/pages/contract-edit.js`
- `document-wizard.html` loads the Appendix 7 catalog, decimal calculations, domain model and controls from `assets/js/document-wizard/` before `assets/js/pages/document-wizard.js`.
- `middle-office-clients.html` → `assets/js/pages/middle-office.js`
- `middle-office-reports.html` → `assets/js/pages/middle-office.js`
- `subject-card.html` → `assets/js/pages/subject-card.js`
- `subject-edit.html` → `assets/js/pages/subject-edit.js` + `assets/js/pages/subject-edit-company.js` (the latter renders only the `?blocks=` sections and the selected-block summary chips for legal entities)
- `subject-edit-individual.html` → `assets/js/pages/subject-edit.js` + `assets/js/pages/subject-edit-individual.js` (the latter renders only the `?blocks=` sections and the selected-block summary chips for individuals)
- `subject-edit-select.html` → `assets/js/pages/subject-edit-select.js` (shared selection page; renders the individual or company block grid based on `?type=`/subject prefix)
- `subject-register.html` → `assets/js/pages/subject-register.js`
- `trading.html` → `assets/js/pages/trading-rights-model.js`, `trading-rights-view.js`, then `trading-quik.js`
- `trading-card.html` → `assets/js/pages/trading-card.js`. Terminal links open the corresponding UID in the trading workspace.

### Trading · QUIK

Open `pages/trading.html` for profiles, `pages/trading.html#quik` for access review or `pages/trading.html#journal` for the session history. The three views share one in-memory model until the page is reloaded. The demo date is 26 December 2026. Roles 57–60, example UIDs and renewal rules are fixtures. There are no QUIK requests, password generation, 2FA changes or persistent writes.

- `crm-static.js` owns the existing registry search, filters, pagination and visible-row CSV. The QUIK adapter reads all profile rows once by `data-entity`, `data-id` and `data-sort-key`. Its own CSV includes the filtered UID list. Bulk preview always covers the whole model, regardless of either filter.
- When an edit changes a profile cell, the adapter dispatches a bubbling `crm:registry-updated` event from the registry filter panel. The shared registry reapplies the current sort and filters and keeps the page if it still exists.
- The UID card and CSV distinguish the original profile, the codes assigned in QUIK and valid contract authorities in CRM. A confirmed revocation can remove a code while a separate deadline issue remains for manual review. A blocked UID stays blocked. Unidentified assignments still prevent automatic changes.
- `trading-rights-model.js` creates the demo terminals and shared contract references. It calculates the changes and checks that each confirmed plan is current. A backend integration must supply authoritative UID/contract links, rights and authorization checks instead of deriving them from these fixtures.
- `trading-rights-view.js` renders the queue, UID card, comparison and journal. `trading-quik.js` handles page state, links and confirmations with `data-quik-action` controls. The terminal links ending in `/add` or `/password` open a dialog only.
- For a multi-UID example, open `pages/trading.html#quik/QD-1011`, select «Договоры», then «Изменить в CRM» and «Доверенность отозвана». Before applying, verify that QD-1011 and WQ-1011 would be blocked and QM-1011 would keep ADD-1011. Use «Сбросить демо» to restore the original data.

Run `node static-uikit/tools/test-trading-rights.mjs` from the repository root to exercise the model against the registry. Edit `assets/css/pages/trading.css` and regenerate the shared bundle with `npm run static:uikit:bundle`.

## Page-specific CSS
`crm-static.css` already bundles most page CSS via `@import`. The files below are **not** included in `crm-static.css` and are loaded only when their matching page explicitly links them:

- `login.html`, `register.html`, `forgot-password.html` → `assets/css/pages/auth.css`
- `agents.html` → `assets/css/pages/agents.css`
- `depository.html` → `assets/css/pages/depository.css`

Avoid adding direct page CSS links when the file is already bundled by `crm-static.css`, unless a visual check confirms a deliberate cascade exception.

## Page inventory
Auth:

- `login.html`
- `register.html`
- `forgot-password.html`

Core:

- `dashboard.html`

Subjects / contracts:

- `subjects.html`
- `subject-card.html`
- `subject-card-individual.html`
- `subject-register.html`
- `subject-edit.html`
- `subject-edit-individual.html`
- `subject-edit-select.html` — shared intermediate block-selection step for the subject edit flow; supports both **individual** and **company (legal entity)** subjects. The subject type comes from `?type=individual|company`, falling back to the `?subject=` id prefix (`i-` / `c-`) and defaulting to individual. The page reads `?subject=<id>` and `?blocks=<csv>`, renders the matching client summary and block grid, then forwards the chosen blocks to the matching edit page — `subject-edit-individual.html?subject=i-014&blocks=contact,...` or `subject-edit.html?subject=c-011&blocks=company,...`. Page script: `assets/js/pages/subject-edit-select.js`; page CSS: `assets/css/pages/subject-edit-select.css` (bundled via `crm-static.css`, no direct page link needed).
- `document-wizard.html`
- `contract-wizard.html`
- `contract-edit.html`

Compliance:

- `compliance.html`
- `compliance-card.html`

Trading / brokerage / trust:

- `brokerage.html`
- `trading.html`
- `trading-card.html`
- `trust-management.html`

Operations:

- `agents.html`
- `requests.html`
- `account-closure-request.html` — standalone account/contract closure request card; reads `?role=manager|depository|middle-office` to drive the "Ваше решение" panel. Created from the Document Wizard ("Заявка на закрытие договора/счёта"); Depository and Middle Office open it from their own task queues.
- `middle-office-clients.html`
- `middle-office-reports.html`
- `depository.html`
- `back-office.html` — counterparties registry (Бэк-офис module); inline INN lookup for adding new counterparties from an external source.
- `archive.html`

System:

- `administration.html` — placeholder / developer-owned.
- `search-results.html` — full-page global search results.
- `error.html` — static fallback/prototype page.
- `404.html` — polished "Страница не найдена" (Ошибка 404) state inside the CRM shell; page CSS `assets/css/pages/404.css` (bundled via `crm-static.css`), page script `assets/js/pages/404.js` drives the "Назад" action.

## Global search
- The header includes a live search preview (client-side, UIkit dropdown).
- `search-results.html` is the full search results page layout.
- UMI.CMS should replace client-side search with server-side search and route to this template.

## Static filters
All list-page filters (subjects, compliance, trading, etc.) are **client-side demo behavior only**. No server requests are made; JavaScript hides/shows table rows in the browser.

### Markup contract

| Element | Attribute | Purpose |
|---|---|---|
| Filter control (input, hidden) | `data-filter="<name>"` | Stable filter key; used to match against row attributes. |
| Custom dropdown option | `data-filter-option` + `data-filter-value="<value>"` | Selectable option inside a `.crm-filter-menu`. |
| Table row | `data-filter-<name>="<value>"` | The value the filter key is matched against. |
| Reset button | `data-action="reset-filters"` | Clears all filter controls and restores full row visibility. |

`data-filter` names and `data-filter-*` row attributes are the stable UI hooks that connect controls to data.

### UMI.CMS integration
Replace client-side filter logic with server-side filtering and pagination. The `data-filter` attribute names on controls and the `data-filter-*` attributes on rows can be preserved as semantic hints, but the JS row-hiding behavior should be superseded by server-rendered result sets.

## Document templates

> **Deprecated for the Document Wizard.** The active Document Wizard is now PDF-template-only (see "Document Wizard" below); it no longer uses these HTML print templates. They remain in the repository for reference and for the contract statement export flow only. Runtime PDF templates live in `assets/document-pdf-templates/`. The original Word (`.docx`) sources have moved out of `assets/` into `reference/document-source-docx/` (source/reference only — see that folder's `README.md`).

Print-ready HTML templates for client-facing documents live in `assets/document-templates/`.

| Template file | Document |
|---|---|
| `zayavlenie-o-prisoedinenii-fl.html` | Заявление о присоединении (для физических лиц) |
| `anketa-fl.html` | Анкета ФЛ |
| `anketa-yul.html` | Анкета ЮЛ |
| `qualification-request-fl.html` | Заявление о признании ФЛ квалифицированным инвестором |
| `qualification-request-yul.html` | Заявление о признании ЮЛ квалифицированным инвестором |
| `qualification-notice.html` | Уведомление о признании лица квалифицированным инвестором |
| `account-opening-notice.html` | Уведомление об открытии брокерского-депозитарного счета |
| `code-word-request.html` | Заявление об установлении/замене кодового слова |

Document template styles are intentionally externalized from the HTML files and live in `assets/css/document-templates/`:

| CSS file | Purpose |
|---|---|
| `document-template-base.css` | Shared document styles: A4 layout, field/checkbox primitives, page-break helpers, print rules |
| `document-template-forms.css` | Shared questionnaire/request/notice styles for the Document Wizard templates |
| `zayavlenie-o-prisoedinenii-fl.css` | Statement-specific styles: header, clauses, market table, signature block |

The document template font stack is `Arial, Helvetica, sans-serif` for cross-platform stability. No proprietary font files are included and no `@font-face` declarations are used. Times New Roman is not used as a primary font. UMI.CMS/backend can pin or replace fonts server-side if exact legal print fidelity requires a specific typeface.

Document template CSS must remain external. Do not add inline `style` attributes to new document templates.

### Contract statement export

The "Выгрузить заявление" button is exposed in both `contract-wizard.html` and `contract-edit.html`.

In the static handoff, this action fetches the existing HTML template, fills it via `DOMParser`, opens the filled print-ready document in a new tab, and automatically invokes the browser print dialog. The user should select **Save as PDF** in the print dialog. External stylesheet `href` values are resolved to absolute URLs before the document is written to the blank window so styles load correctly, and the print dialog is delayed until stylesheets have loaded. It does not use html2pdf, html2canvas, or any rasterization library.

Direct high-quality PDF download should be implemented by UMI.CMS/backend using a server-side renderer such as headless Chrome, Puppeteer, wkhtmltopdf, or an equivalent tool. `html2pdf` / `html2canvas` intentionally is not used for this legal statement because it rasterizes the document, producing heavier PDFs without a reliable selectable text layer. The `data-doc-field` and `data-doc-check` attributes on the template elements serve as stable data-binding hooks for the backend renderer.

### Document Wizard

`pages/document-wizard.html` is a static demo wizard for additional client documents. The normal entry point is the subject card → Documents tab → "Открыть Document Wizard". The wizard reads `?subject=<id>`, shows the selected demo subject summary, links back to the correct subject card, and filters documents by subject kind.

**The Document Wizard is now PDF-template-oriented.** Documents are generated from **local PDF templates** with [pdf-lib](https://pdf-lib.js.org/). The old HTML print flow (fetch template → fill → open print dialog → "Save as PDF") is **removed from the active wizard**. There is no `html2pdf`, `html2canvas`, screenshot/rasterization, CDN, or external conversion service. Local pdf-lib is the only PDF library.

The active wizard uses one rendering-strategy dispatch for authoritative overlay maps, unchanged static package PDFs, the legacy AcroForm fallback, and the operational account-closure flow. All 18 dynamic production-ready documents are offered to the applicable subject kind, including the questionnaires, qualification documents, code-word request, both accession applications and the order forms. `anketa-isbyul` remains hidden and `transfer-requisites` remains unexposed. Legacy HTML templates are reference material and are not used by the active wizard.

The wizard uses static demo subject data and client-side field binding only. Future UMI.CMS integration should replace this with backend subject data binding and, if needed, server-side PDF finalization.

#### Стартовый пакет брокерского договора (one wizard item → three PDFs)

The starter package is represented as **one** wizard row (`brokerage-starter-package`), not several selectable cards. Selecting it generates **three** PDFs together from local templates in `assets/document-pdf-templates/`:

- `client-notifications.pdf` — Уведомления клиента (authoritative 10-page source; the production overlay map fills the reviewed identity/confirmation blocks on pages 9–10, with no appended page, AcroForm or widget).
- `Risks.pdf` — Декларация о рисках (static, no AcroForm fields; returned as-is).
- `brokerage-key-information.pdf` — Ключевая информация о договоре (static, no AcroForm fields; returned as-is).

Step 2 inputs depend on the subject:

- **Individual client (`?subject=c-006`)** enters only `Дата подписания / подтверждения`. All `client-notifications.pdf` identity fields are auto-filled from the individual subject data already in `SUBJECTS` (no representative select, no manual passport/signer fields).
- **Legal entity (`?subject=c-011`)** enters `Дата подписания / подтверждения` and selects a `Представитель / подписант`. The representative is chosen from `subject.representatives` (static demo records reused from `subject-card.html`; future UMI integration will load them from the subject card/backend). The selected representative's passport data fills `client-notifications.pdf` — no manual passport fields. If a company has no representatives, a warning («У субъекта нет представителей для заполнения стартового пакета.») is shown and PDF generation is disabled.

For `client-notifications.pdf`, `clientFullName` is the physical person confirming/signing the notification: the individual client for FL subjects, the selected representative for UL subjects.

#### Local PDF generation (pdf-lib)

- Runtime PDF templates live **only** in `assets/document-pdf-templates/`. `assets/document-templates/` is for legacy HTML templates and must not hold runtime PDFs. Do not use `assets/document-templates/document-pdf-templates/`.
- pdf-lib is bundled **locally** at `assets/vendor/pdf-lib.min.js` and `@pdf-lib/fontkit` at `assets/vendor/fontkit.umd.min.js`, both loaded before `document-wizard.js`. **No CDN** (unpkg / jsdelivr / cdnjs), **no external converter/service**, and **no external runtime dependencies** are used. The UIKit works fully offline.
- "Сформировать комплект PDF" (package) / "Сформировать PDF" (single) generates the PDFs **in the browser**. The payload is built once from exact UMI values plus normalized compatibility fields and reused for every child PDF. Production overlay maps resolve every source through `umi-adapter.js`; static package children are returned byte-for-byte.
- Production documents use explicit overlay field maps, reviewed Word-flow/source suppression and table-row ownership. The older `pdfFieldMap`/AcroForm path remains only as a compatibility fallback for a prepared form that explicitly selects that rendering strategy; it is not the production-ready default.
- **Visible Cyrillic rendering (real font embedding, not viewer-dependent).** Overlay documents embed the local Liberation Serif family used by the source forms. The legacy AcroForm fallback embeds local Inter and flattens its fields. Both paths create selectable PDF text, never a screenshot/canvas; the font files are never fetched from a CDN or external domain.
- **Dates** are inserted Russian-formatted as `DD.MM.YYYY` via the normalized `field.documentDateRu`; raw ISO (`YYYY-MM-DD`) values are never written into a PDF.
- After generation the UI is compact: a one-line status (e.g. «PDF-комплект сформирован: 3 файла. Файлы не отправлялись.»), three short download links («Скачать уведомления», «Скачать декларацию о рисках», «Скачать ключевую информацию»), a short privacy note, and a collapsed `<details>Технические детали` block. All Object URLs are revoked when another document is selected, so blobs never leak.
- Upload happens **only** when an internal endpoint is explicitly configured via `window.CRM_DOCUMENT_UPLOAD_ENDPOINT` or `<body data-document-upload-endpoint="…">`. When no endpoint is configured, sensitive data never leaves the browser: the PDFs are generated locally and offered as download links only. When configured, all generated files are POSTed in **one** `multipart/form-data` request — each blob under `files[]`, plus a `documentsManifest` (JSON array of `{id, title, filename}`) and `subjectId` / `subjectCode` / `subjectName` / `documentType` / `documentTitle` / `source` fields (`credentials: 'include'`, no manually set `Content-Type`).

#### Field classification (auto-filled vs user-entered)

To avoid asking the user to retype data that already exists, every document config splits fields into two groups:

- **Auto-filled (never shown):** client/representative name, passport series/number, issued-by, issue date, registration address, ИНН, КПП, ОГРН, phone, email, company data. These come from `SUBJECTS` (and `subject.representatives` for legal entities), and will come from backend/UMI subject data later.
- **User-entered (shown in step 2):** only document-specific values — signing/confirmation date, selected representative (legal entities), operation type, reason, contract number when not known from context, code-word action, qualification basis, specific declarations/checkboxes.

New wizard configs must keep this split: list only document-specific entries in `fields` / `checkFields`, and resolve everything else from subject/representative data.

#### Wizard control types

`fields[].type` selects the control step 2 renders. Beyond `text`, `textarea`, `date` and `select`:

- **`number`** — a numeric control for a quantity, a price or an amount. With `positive: true` a value of zero or less is refused, so «100 шт.» or «сто» cannot reach a form that asked for a number. `min`, `max` and `step` are passed through.
- **`autocomplete`** — a searchable selector over a reference catalog named by `catalog`. The manager types to search, but only picking a result produces a value: the typed text is not a payload key and never reaches a PDF, while the chosen item's id lands in the field's key and a read-only summary card shows what was selected. Generation is refused when text is present with no selection behind it, which is the case this control exists for.
- **`derived`** — a payload key that belongs to the contract but is never typed. Nothing is rendered (beyond an optional `staticText` note) and the document's own payload step fills it. Used for values a manager must not be able to contradict: an issuer taken from the selected security, a fixed submission kind, a printable validity built from a mode plus a date, an amount spelled out from the figure beside it.
- **`readonly`** — a value the CRM already owns, shown so it can be checked and not so it can be retyped. `valueFrom` is a dotted path into the context the document's `resolveContext(subject, values)` returns, re-resolved on every change: a payout's bank requisites depend on the currency chosen above them. The key still reaches the payload exactly as a typed field would.

`showWhen` accepts a leaf condition (`{ source, equals | notEquals }`) or a combination — `{ allOf: [...] }` / `{ anyOf: [...] }`, nested freely. A hidden control keeps its DOM value, so a branch condition should re-state its parent rather than assume it.

A `checkFields` entry marked `hidden: true` keeps its registry entry and its `defaultChecked` value and is not offered: a mark the form always carries is not a question.

#### Appendix 7 orders

For both client kinds the wizard offers three cards in «Операционные заявки».
The trade order downloads two pages. Venue transfer and bank withdrawal each
download one page. The code, underlying agreement and selected payout record
come from the client card. The form revalidates route, currency, manual choices
and instrument data at PDF generation.

The instrument picker keeps the selected AssetID, FX instrument ID or derivative
series. The calculation module uses decimal ratios and checks the quotation
basis, precision, steps and lot size supplied by the specification. Synthetic
specifications in the demo catalog carry the source `demo-spec-2026-11`.
A limit-order override records the amount, reason and confirmation. Cash
orders support confirmed manual wording and explicit choice among saved banks.

Run `python static-uikit/tools/qa/run_order_forms_tests.py` from the repository
root. The [source audit](../handoff/order-forms-2026-11/SOURCE_AUDIT.md) and
[field ledger](../handoff/order-forms-2026-11/FIELD_MAPPING.md) identify the
approved pages and all measured slots.

#### Word-source templates (DOCX)

Word templates are **source/reference** materials only and live in `reference/document-source-docx/` (not runtime). The active wizard consumes authoritative PDFs from `assets/document-pdf-templates/`; production field maps add selectable text directly to reviewed source geometry and do not require AcroForm fields. Runtime DOCX → PDF conversion in the browser is intentionally not implemented. To activate a document, prepare and audit its final source PDF, add its production field map and catalogue entry, then pass the canonical structural, layout and visual-review gates. See `reference/document-source-docx/README.md` for the source workflow.

## Client-side demo pagination
Registry list pages (subjects, requests, compliance, trading, agents, etc.) include client-side demo pagination driven by `crm-static.js`.

- Page-size chips (25 / 50 / 100) slice visible tbody rows to the selected window.
- Prev / Next buttons navigate between pages; the page indicator updates to show `N из M`.
- Filtering and search narrow the row set first; pagination then slices within that filtered result.
- Sorting reorders all non-filtered rows and resets to page 1.

**This is static preview only.** UMI.CMS integration must replace this with server-side pagination, filtering, and search for real datasets.

Stable HTML hooks used by the pagination engine:

| Element | Hook | Purpose |
|---|---|---|
| Page-size container | `data-page-size-group` | Groups the 25 / 50 / 100 chips |
| Page-size chip | `data-page-size-value="N"` + `.crm-footer-chip` | Chip value and active-state class |
| Page indicator span | text matching `N из N` | Updated by JS to reflect current/total pages |
| Prev button | `aria-label` containing "Предыдущая" | Tagged by JS with `data-pagination-nav="prev"` |
| Next button | `aria-label` containing "Следующая" | Tagged by JS with `data-pagination-nav="next"` |

CSS classes written by JS (safe to style or remove in UMI.CMS):

| Class | Applied to | Meaning |
|---|---|---|
| `.is-filter-hidden` | `<tr>` | Row hidden by an active filter/search |
| `.is-page-hidden` | `<tr>` | Row hidden because it falls outside the current page window |

## Client-side CSV export

Registry list pages (subjects, archive, requests, compliance, brokerage, trading, trust-management, agents, middle-office-clients, etc.) include a client-side CSV export triggered by buttons with `data-action="export-table-csv"`.

- Export collects the currently visible rows only — respects active filters, search, and pagination state.
- Delimiter is `;` (semicolon) for Russian Excel compatibility. File starts with UTF-8 BOM.
- Columns marked `data-export-ignore` on their `<th>` (e.g. "Действия") are excluded from the output.

**This is static demo behavior only.** UMI.CMS integration must replace this with server-side CSV export for real datasets and full filtered result sets (not just the current page window).

Stable HTML hooks used by the CSV export engine:

| Element | Hook | Purpose |
|---|---|---|
| Export button | `data-action="export-table-csv"` | Triggers CSV export for the nearest registry table |
| Export button | `data-export-filename="name.csv"` | Output filename; falls back to `<body data-page>.csv` |
| Export button | `data-export-scope="nearest"` | Documents that nearest-scope table detection is used |
| Column header `<th>` | `data-export-ignore` | Excludes that column (and its cells) from the CSV |

## FIAS-assisted address input

Pages `subject-edit-individual.html` and `subject-register.html` include FIAS-assisted structured address input for Russian-resident individual clients.

**How it works (static demo):**
- `assets/js/pages/fias-address.js` — shared module; initialises every `[data-fias-address-widget]` block on the page with isolated per-widget state.
- `fias.html` — standalone FIAS prototype (reference/demo, kept for handoff context).
- Three address blocks per form: registration (primary), actual/residential, postal/correspondence.
- Actual and postal default to "Совпадает с адресом регистрации" (hidden, mirroring registration values). Unchecking reveals an independent FIAS widget.
- Cascading reset: changing region, division type, or any parent level clears all dependent levels.
- If FIAS API is unavailable, a non-blocking fallback banner is shown and manual text fields are revealed.
- Non-resident and UL flows do not use FIAS widgets; non-resident FL shows simple manual address fields.

**Security / integration note:**
- `MASTER_TOKEN = "pass"` in `fias-address.js` is a static demo placeholder only. Do not use it in production.
- UMI.CMS / backend must provide secure server-side FIAS API access (token, proxy, or integration). The token should never be embedded in client-side JS in production.
- Page-specific CSS for FIAS widgets is in `assets/css/pages/subject-edit.css` and `assets/css/pages/subject-register.css`.

## Known limitations
- Static sample data only.
- Prototype JavaScript only; not backend or business logic.
- Tables intentionally use horizontal scroll on mobile.
- No pages carry redundant direct page CSS links; all page-specific CSS is loaded via `crm-static.css` except for the intentional exceptions listed in "Page-specific CSS" above.

Команда `order-wizard\serve.cmd` запускает этот мастер с чтением QORT через PHP. [Ручные сценарии](tools/qort/README.md)
