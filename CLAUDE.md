# CLAUDE.md

Guidance for Claude Code when working in this repository.

## Where things stand (2026-12-28)

Written so work can continue on another laptop. Update or delete it when it is out of date.

- **Finished**: Tasks, mockups D1–D9, and the **Timeline tab** (Gantt), mockups G1–G13 (see Projects → Tasks →
  Timeline). Both were tested through the API, in a browser (manager, team member, viewer; English and Georgian)
  and by the cross-company test, and the production build passes. No known bugs.
- **On another laptop**: the code and this file come with git; the database and `backend/.env` don't. The
  migrations (`ProjectExpenseSetup` is the newest) run at the backend's first start. No new npm packages, no new
  settings. The throwaway test scripts were not saved.
- **Open: CloudWatch on the user's AWS server.** The repo side is done and the old Grafana / Alloy files are
  gone. The AWS side is the user's, was explained but not confirmed as done, and the user said they would come
  back to it: create the log group `webapp1`, give the instance's role the `write-logs` policy, deploy, send the
  "hello" test line, then add the `COMPOSE_FILE` line to the server's `.env`. Steps in that order:
  `deploy/aws/MONITORING.md` → Setup. Real sending to AWS has never been tested. Afterwards: the practice
  scenarios in the same file, starting with 1 (don't give away the answer).
- **Waiting for the user's mockups or decision**: bulk actions on tasks, notifications, global search, Undo on
  the Tasks tab, the Budget and Files tabs, Projects Home and Reports, and what happens to the project stages
  from templates (they are no longer shown anywhere).

**How the user wants to work** (these were in Claude's local memory, which doesn't travel with git):
- **Push back** on a requested change that looks wrong, with the reason and a better option, before building it.
- **No comments in the source code**; explain in the chat.
- Don't remind them about uncommitted work or offer to commit / push: they handle git.
- When a Georgian text changes, change the English and Russian to match.
- Mockups come as Georgian screenshots: read them all and ask the open questions first, then build.
- AWS and server steps: give step-by-step instructions; the user does every step themselves.
- Never try out write actions on Demo Company or the Risk Test companies: make a throwaway company and delete it.

## Project Overview

A new internal app, built from scratch: Angular 20 (frontend) + NestJS (backend) + PostgreSQL.

Visually, the app started from the look of `/home/david/Desktop/Job/RetailApp/retailapp-frontend`
(`src/App.css`); on 2026-10-23 it was restyled from the user's mockups to a **compact, rectangular**
look: 13px base text, 3-4px corners, blue accent `#0e86ba` (was `#1a9bd7` until 2026-12-30, changed app-wide at the tester's request), white page-header bar, grid tables
(grey header row, lines between rows and columns), small bordered square row actions, Noto Sans
Georgian font, white 292px collapsible sidebar. All colours, corners and greys are CSS variables
on `:root` in `src/styles.css` (`--accent`, `--radius`, `--line`, `--ink`, ...): use them in every
new style instead of literal values. **Only the visual styling was copied — no
RetailApp functionality, business logic, or code was reused.** RetailApp is a separate, unrelated
project (a full POS/WMS/restaurant management system) — do not pull in its features or assume
this app should grow in that direction.

Direction: a multi-company ("tenant") product, CRM/ERP-style. A **superuser** (the person who sells
the app) "sells" modules to **companies**; each company's **system admin** runs HR plus the modules
it bought. See "Accounts, roles and access" below, which every module and endpoint must follow.

Current scope: a sidebar with expandable modules, each with submodules. More modules and
submodules are planned, so keep to the structure below.
- **HR** → **Employees** (list with search [name / personal ID / phone / email] and a role filter
  [incl. "No role"], "Add employee" modal, remove; a new person appears in the table at once). Fields:
  first name, last name, personal ID [11 digits, unique per company], email, phone, date of
  birth, hire date, optional end date, **position** [free text: developer, worker, ...; its own table
  column, independent of the role] and **modules with a role in each** (see "Modules and roles per
  person" under Accounts: one person can be e.g. a Store cashier and a Projects manager). The Add form
  gives one module + an optional role [`admin` = module admin / `manager` / `cashier` / `viewer`;
  cashiers are Store only, viewers Projects only]; more modules only through the system admin's
  **Modules and roles** pop-up on the row. Roles are only about permissions and views: **a person with
  no role anywhere has no access to the app** (no login). Anyone with a role gets a
  login automatically when added (credentials shown once); "Create login"/"Reset password" on a row
  covers people who lost the password. **Edit** (pencil on the row, 2026-12-14) opens the Add pop-up in
  edit mode with the personal fields only (no role / module / workplaces, no quick-add filling;
  `PATCH /hr/employees/:id`, allowed for whoever may change that person, see `assertCanChange`); the
  audit entry lists the changed fields (`changes` lines), and an unchanged save writes nothing. An end
  date today or earlier makes the person former and closes their login. The Role column lists one badge per module; the module name
  next to it is shown to the system admin and to people who run HR for several modules. **Status**
  (`active`/`former`, Georgian გათავისუფლებული = Former) is NOT stored: it's computed from the end
  date (former once the end date is today or past) in the entity's `@AfterLoad` hook and mirrored
  live in the form. All fields except end date are required for new employees (the backend enforces
  it); the DB columns are nullable only because the first employees predate those fields.
  Search/filter happen in the browser (fine at this size; move server-side if the list gets big).
  SMS brand was deliberately left out.
  **TEMPORARY quick-add mode**: the Add employee form currently disables everything except first
  name, position, role (+ module / stores) and fills the rest with random valid data when it opens,
  so test people can be added fast. It is the `QUICK_ADD` constant at the top of
  `features/hr/employees/employees-list/employees-list.ts`; set it to `false` for the full form
  (and delete the quick-add code once the user says so).
- **WMS** → **Warehouses** (CRUD by the **WMS admin only**; the system admin sees all warehouses
  read-only: name, code, branch, type [`main`/`sales`], address, manager, products, stock, total
  price, status [`active`/`inactive`], actions View / Edit / Delete). Top right: **Import** (below)
  and **+ Add warehouse** (dark button; the form is a modal, also used by Edit). **Names are unique
  per company**, ignoring capitals and extra spaces (`assertNameFree`, same rule as products, shared
  helper `common/name-key.ts`; added 2026-10-21, no duplicates existed). Codes are generated by the
  backend from the type and numbered:
  `WH-MAIN-01`, `WH-SALE-01`, `WH-SALE-02`, … Changing a warehouse's type gives it a new code.
  **Branch** is one free-text name (a warehouse has one address; it was a list until 2026-10-15).
  A **sales** warehouse must have a branch; a **main** warehouse serves all branches, so it has none
  (`applyBranchRule` in the service clears it; the form hides the field and the table shows "All
  branches" in grey). Several main warehouses are allowed (e.g. regional hubs). The user wants
  branch to stay simple free text (no Branches list / dropdown): typos like "Vake" vs "Vake1" are
  the creator's responsibility. **Products, stock and total price are not stored**:
  `WarehousesService.withTotals` sums them from `product_warehouses` (product count; stock = pcs + kg
  added together as one plain number, as the user asked; total price = Σ quantity × **cost** price). **View**
  (`/wms/warehouses/:id`) is an empty page for now. Each warehouse has
  one **manager** (dropdown of active HR employees with role manager + module WMS); one manager can run
  several warehouses, and a manager sees (and can open) only his own warehouses, read-only. Which people work in a warehouse is stored
  (`warehouse_employees`, set when a WMS manager adds someone in HR) but not shown on this page.
  **Import / Export** (2026-10-21; see "Excel import / export" below for how both pages work):
  `warehouses/warehouse-excel.service.ts`. Template sheets: "Warehouses" (Name *, Type *, Branch,
  Address *, Manager, Status), "Instructions", "Managers" (names of the active WMS managers; the
  Manager cells have a dropdown pointing at that list). The manager column is the manager's **full
  name** (the user chose names over personal IDs on 2026-10-21: no personal data in the files),
  matched ignoring capitals / extra spaces against the **active WMS managers only**; anything else
  is an error that lists the valid names (up to 10). Two WMS managers with the same name → error
  (leave it empty, set the manager with Edit). A branch on a main warehouse is ignored with a warning.
  Codes continue the numbering (`WarehousesService.createMany`, advisory lock, `warehouse.import`
  audit entry). **Export** is for everyone who sees the page (a manager gets only his warehouses):
  Code, Name, Type, Branch, Address, Manager, Status, Products, Stock, Total price.
- **WMS** → **Products** (CRUD by the **WMS admin only**; the system admin sees them read-only;
  managers don't see this page): name, **barcode** [შტრიხკოდი; text, unique per company],
  **category** (broad, e.g. Sweets; picked from the Categories list) and an optional **group** (narrower,
  inside the category, e.g. Chocolate; picked from that category's groups, `products.group_id`), **supplier** (picked from the Counterparties marked as supplier), **production status**
  [`active`/`inactive`, shown as Active / Not active], **use** [`sale`/`ingredient`/`both`],
  **POS status** [`storage` = Storage only / `pos` = Available at POS], **unit** [ერთეული:
  `kg`/`pcs`], **cost price** [თვითღირებულება] and **sale price** [გასაყიდი ფასი] (₾ per unit,
  2 decimals). **Names are unique per company** too, ignoring capitals and extra spaces (the user
  chose to block, not warn; checked in `ProductsService.assertNameFree`, only on create / rename).
  The product form is the **catalogue only**: no quantities (unit is locked while the
  product has stock; a product with stock history can't be deleted, only set Not active). Category
  and supplier are **dropdowns** of the active entries (a product keeps an inactive one, shown
  "(inactive)"); group is a dropdown of the chosen category's groups with **+ New group** beside it;
  changing the category clears the group. Top right:
  **Import** (WMS admin), **Export** (system admin + WMS admin) and **+ Add product** (the form is a
  modal, also used
  by Edit). Import / Export (2026-10-21, `products/product-excel.service.ts`): columns Name *,
  Barcode * [Text], Category * and Supplier * (names of active ones, matched like the warehouse
  manager: dropdowns from the template's Categories / Suppliers sheets, anything else is an error
  that lists the valid names), Group (optional; must be an active group of that row's category, see
  the template's Groups sheet; anything else is an error, never created by the import), Unit * (pcs/kg), Use * (For sale / Ingredient /
  Both), POS status (default Storage only), Production status (default Active), Cost price *, Sale
  price * (≥ 0, 2 decimals, comma or dot); the same rules as the form; name and barcode must not
  repeat existing products or other rows; quantities are never imported. Export adds In stock,
  Warehouses (count with stock) and Value at cost. `ProductsService.createMany`, `product.import`
  audit entry. Actions:
  View / Edit / Delete. **View** (`/wms/products/:id`): details, stock by warehouse, stock history.
  The table's **Warehouses** column shows "3 warehouses"; clicking it opens a pop-up
  (`products/product-stock/`): quantity per warehouse, share, value at cost, last change, and what is
  in transit (a `transfer_out` movement with no `transfer_in` / `transfer_cancel` for that document).
  POS status is only stored: the Store POS still sells its own `store_products` catalog.
- **WMS** → **Products** → tabs **Products / Categories** (2026-10-21; `products/product-tabs/`).
  Frontend `/wms/products/categories` (so the sidebar keeps Products highlighted; declared before
  `products/:id`), code in `features/wms/categories/`, API `/wms/categories` (a deliberate exception
  to "the URL follows the folder": a path under `/wms/products` would collide with `products/:id`).
  Same access as Products: the WMS admin manages, the system admin reads, managers get 403 (they
  see category / supplier names through `GET /wms/products/options`). Suppliers were a third tab
  until 2026-11-09, now see **Counterparties**; the old URL redirects there.
  - *Categories* (`product_categories`): name (unique ignoring capitals / spaces), optional
    description, status, product count.
  - *Groups* (`product_groups`, 2026-11-09, `categories/product-group.entity.ts`, API
    `/wms/categories/:categoryId/groups`; free text on the product until then, the 63 distinct texts
    became rows): belong to one category, name unique within it ignoring capitals (the same name
    under another category is fine), status, product count, shown by expanding a row on the
    Categories page. Optional on a product (the user's choice). Products point at them by a
    composite key `(company_id, group_id)`. An inactive group can't be picked, but a product may keep
    it. `GET /wms/categories` returns each category's `groups`.
  - **Deleting** a category or group with products opens a "move them first" dialog and moves them
    in one transaction (`DELETE /wms/categories/:id?moveToCategoryId=&moveToGroupId=`,
    `DELETE .../groups/:id?moveToGroupId=` or `?noGroup=true`); without a target the API answers 409.
    Products are never deleted this way. Deleting an empty category also deletes its groups.
  - Products link to them by `category_id` / `supplier_id` (required, `ON DELETE RESTRICT`); a
    category / supplier with products can't be deleted (set it Inactive); an inactive one can't be
    picked for a new product or a change, but a product may keep it. The API returns
    `category` / `supplier` as `{ id, name, status }` only.
  - Until 2026-10-21 both were text columns on `products`; they were moved into these tables
    (Demo Company: 9 categories, 39 suppliers, created with only a name) and the text columns were
    dropped. Receipts still have a **free-text supplier**: linking it to the Suppliers list is
    the obvious next step (not done yet).
  **Scales** (label-printing scales, as in RetailApp's DIGI export) was removed from Products on
  2026-10-21: scales belong to a store and only make sense once the Store POS sells WMS products (then:
  a PLU on the product, a Store → Scales export per store, the POS reading `2x…` weight barcodes).
- **WMS stock** (`wms/stock/`, API `/wms/stock`; no sidebar page yet). The design the user agreed to
  (2026-10-15), used by every inventory system: **products** (catalogue) and **warehouses** (places)
  are independent; **stock** links them. `product_warehouses` (`ProductWarehouse`) is the current
  balance per product + warehouse; `stock_movements` (`StockMovement`) is the history (+ in / − out,
  balance after, kind, document id, note, who, when), never edited. **Quantities change only through
  `StockService.post(manager, actor, lines, { kind })`**, inside the caller's transaction: it checks
  the company, whole pcs and that no warehouse goes below zero, locks the balance row, updates it and
  writes the movement. Nothing else may write `product_warehouses`. The product's `quantity` and the
  warehouse totals are computed from the balances. The quantities that existed before were recorded
  as `opening` movements (by "System"); rows with 0 were dropped. A warehouse with history can't be
  deleted either (set Inactive). Read endpoints: `GET /wms/stock?warehouseId=` (products in a
  warehouse) and `GET /wms/stock/movements?productId=|warehouseId=` (admins; a manager only for his
  own warehouses). The warehouse View page shows details, totals, its products and history; product
  and warehouse pages share `stock/movement-history/`.
  **Roadmap** (steps the user agreed to, in order): 1–2 done (history, read-only stock); 3. Receipts
  and Transfers done (below); next: Write-off (ჩამოწერა), Stock count (ინვენტარიზაცია), Import
  (catalogue, receipts), POS sales reduce the store's sales warehouse (done 2026-11-18). Each document is a new
  movement kind and posts through `StockService.post`. Until write-offs / sales exist, stock only
  comes in and moves around; nothing takes it out of the company except cancelling a receipt.
- **WMS** → **Receipts** (მიღება, `wms/receipts/`, `/wms/receipts`, numbers REC-000001 per company):
  goods from a supplier into one warehouse. Header: warehouse, **supplier** (from the Suppliers
  list, `supplier_id`, required; until 2026-10-22 it was free text, the old texts were linked to
  suppliers and Demo Company got a supplier named "xxx" for its four test receipts), waybill /
  invoice no., date, note; lines: product, quantity, price per unit. The editor's supplier dropdown
  uses `GET /counterparties/supplier-options` (active suppliers, WMS managers allowed).
  **Receipt from an RS waybill** (2026-10-22): on RS → RS waybills the **WMS admin** clicks "Create
  receipt" on a purchase waybill (RS types 2 / 3 / 6, status active or closed, not rejected; not
  4 = distribution: that is the seller's own document for a loaded van, the buyer receives its
  sub-waybill 6, so allowing both could bring the same goods in twice; agreed with the user),
  picks the warehouse, and `POST /wms/receipts/from-rs/:waybillId` makes a **draft** from the
  waybill as RS returns it right then: supplier found by the seller's identification code,
  else left empty like an unlinked line (`receipts.supplier_id` is nullable only for RS drafts; the
  seller is kept as `rs_seller_tin` / `rs_seller_name`; since 2026-10-23, before that a 409
  `SUPPLIER_MISSING` question auto-created it). In the editor the WMS admin picks a supplier or
  **+ New supplier** (the shared `shared/counterparties/counterparty-form/` with `[supplierOnly]`, pre-filled from the seller; a seller already listed only as a client is marked as a supplier too); picking one
  without a code gives it the seller's code, one with a different code is refused. Waybill no. and date from RS, one line per
  goods line with an RS snapshot (`rs_name`, `rs_barcode`, `rs_unit_id`, `rs_unit`) and the
  product matched by a remembered link (`rs_product_links`: seller code + barcode, or the name when
  there's no barcode) or by barcode, else left empty. `receipts.rs_waybill_id` links it; a partial
  unique index allows one non-cancelled receipt per waybill. On such a draft **quantities, prices,
  lines, number and date are locked**; only the warehouse, supplier, note and each line's product
  change, and every link made is remembered for that seller. **Posting** first requires a supplier, every
  line linked and RS unit = product unit (ცალი = pcs, კგ = kg; RS's unit 99 "სხვა" counts too when the seller typed კგ / ცალი as its text, `rsProductUnit`; any other RS unit blocks it), then
  re-reads the waybill (refused if it changed in RS), **confirms it in RS** (`confirm_waybill`,
  skipped if already accepted; sets `rs_confirmed_at`), and only then posts stock; if RS refuses,
  nothing is posted. `POST /wms/receipts/from-rs/:waybillId/reject` rejects it in RS
  (`reject_waybill`) and deletes its draft; refused once a receipt is posted. `GET
  /wms/receipts/rs-links` feeds the RS page's Receipt column. Prices are taken as on the waybill
  (incl. VAT), the user's choice. The WMS receipt code depends on the RS module
  (`RsWaybillsService.companyCredentials`, `RsClient`), a deliberate exception like HR's
  `Employee`: RS is an always-included core module. The RS frontend page calls those receipt
  endpoints through its own `rs.service.ts` instead of importing WMS code. **Draft** (editable, changes
  nothing) → **Post** (stock in, kind `receipt`; locked) → optional **Cancel** (stock back out, kind
  `receipt_cancel`; refused if the goods already left). Posting sets each product's cost price to the
  **weighted average** ((on hand × cost + received × price) / total, over all warehouses); cancelling
  leaves cost prices alone. Not-active products can't be received.
  The editor has **+ New product** (WMS admin only, by the user's choice): the shared
  `products/product-form/` component (also used by the Products page modal) in a pop-up; the new
  product is added to Products and straight onto the receipt.
- **WMS** → **Transfers** (გადაადგილება, `wms/transfers/`, `/wms/transfers`, TR-000001): two steps.
  **Draft** → **Send** (stock leaves the source, kind `transfer_out`; status In transit) → **Receive**
  (the destination enters what arrived, ≤ sent; that goes in, kind `transfer_in`; any shortfall stays
  visible as "missing"; final). **Cancel** only while in transit (goods back to the source, kind
  `transfer_cancel`); a received transfer is undone with a new transfer back. One line per product.
  **Transfer from an RS internal waybill** (2026-10-22; the user chose importing over the app
  issuing waybills itself): on RS → RS waybills, a შიდა გადაზიდვა (type 1, seller = buyer, status
  active or closed) gets "Create transfer" for the **WMS admin**; they pick From and To (RS only has
  the two addresses as text, shown as hints), and `POST /wms/transfers/from-rs/:waybillId` makes a
  draft with the waybill's lines (RS snapshot + products matched like receipts, through the shared
  `wms/stock/rs-matching.ts` and `rs_product_links`), `rs_waybill_id`, `waybill_number`,
  `rs_seller_tin`. Quantities and lines are locked; warehouses, note and line products change.
  **Send** re-reads the waybill (still active, unchanged) and changes nothing in RS. **Receive** is
  in full only (the waybill fixes the quantities) and first **closes the waybill in RS**
  (`close_waybill_vd` with the Tbilisi delivery time; `1` = OK, already closed is fine); if RS
  refuses, nothing is received. **Cancel** while in transit is allowed only after the waybill was
  cancelled / deleted in RS. `GET /wms/transfers/rs-links` feeds the RS page's Document column.
  **Transfer issued from the app** (2026-11-08; a colleague of the user said the transfer should be
  made here and then show up in RS, not the other way round; the import path above stays for waybills
  somebody else issued). When the company has an RS connection, **Send** on a transfer made here
  issues an internal waybill in RS; without a connection it sends as before, with no waybill. The
  editor has a "Driver and car" card (`driver_name`, `driver_id` = 11-digit Georgian personal ID,
  `car_number`; required to send when RS is connected, **simple on purpose**: no vehicle list, road
  transport only, `TRANS_ID` 1). The waybill's start / end addresses are the two warehouses'
  addresses, prices are the products' cost prices, begin time is now, `CHEK_DRIVER_TIN` is 1 so RS
  checks the driver against its registry (and replaces the name we typed with the registered one).
  Order inside `TransfersService.send`: stock leaves first, **RS last, all inside the database
  transaction**, so not enough stock never calls RS and an RS refusal rolls the stock back. RS calls:
  `save_waybill`, then `send_waybil_vd` (RS's own spelling); if activation fails the saved waybill is
  deleted (`del_waybill`), and if the commit fails after RS accepted, it is cancelled (`ref_waybill`).
  `transfers.rs_issued` marks these (`rs_waybill_id` / `waybill_number` are filled at Send, so a
  draft never has them). **Receive** closes the waybill like for imported ones (in full only);
  **Cancel** while in transit cancels the waybill in RS itself (an imported waybill still has to be
  cancelled in RS first). Code: `rs-client.ts` (`saveWaybill`, `activateWaybill`, `cancelWaybill`,
  `deleteWaybill`, `refusal` = RS error codes in English), `wms/transfers/rs-transfer-waybill.ts` (the
  XML, modelled on RetailApp's `buildRsTransferWaybillXml`, only the fields), `RsWaybillsService.issuer`
  (service user + the `un_id` / `s_user_id` RS gave at the connection check). Tested 2026-11-08
  against RS's test company with the Demo company's saved connection: issued, received (closed) and
  cancelled, plus a refusal and not-enough-stock; that left waybills 1020332851 (closed) and
  1020332897 (cancelled) in RS's shared test company, and TR-000001 / TR-000002 in Demo Company.
  Not covered: transport by something other than road, a foreign driver, transport cost, and
  issuing for a manager's warehouses was not tried (it uses the same code).
- **Who does documents**: the WMS admin everything; a WMS manager only for warehouses he runs (receipts
  into them; transfers: prepares / sends / cancels from his warehouse, receives into his warehouse,
  sees transfers touching his warehouses); the system admin read-only. Pickers use
  `GET /wms/products/options` (active products, managers allowed) and `GET /wms/warehouses/options`
  (all warehouses, minimal, `mine` flag). Numbers come from `nextDocumentNumber` (advisory lock per
  company + kind). Editors are full pages (`/new`, `/:id/edit`) with `stock/product-picker/` (type or
  scan a barcode + Enter); if saving a new draft works but posting / sending fails, the editor moves
  to that draft's edit page instead of creating a second one. Stock history rows link to their
  document. Demo Company has REC-000001 and TR-000001 from the UI test.
- **Counterparties** (its own top-level module since 2026-12-14; under Parameters until then) (კონტრაგენტები / Контрагенты; called Partners until 2026-11-11
  in the UI and until 2026-11-18 in the code: the migration `PartnersBecomeCounterparties` renamed
  the tables (`counterparties`, `counterparty_contacts.counterparty_id`), the enums, the constraints
  and the audit action codes `partner.*` → `counterparty.*`. Use "counterparty" everywhere, never
  "partner". The old frontend URL
  `/parameters/partners` and `/parameters/counterparties[/:id]` redirect) (`/counterparties`, a sidebar
  link with no submenu; always included like HR and RS; backend `counterparties/` (registered in
  `app.module.ts`, no URL prefix), API `/counterparties`, access key `@Access('counterparties')`
  (was `'parameters'`); frontend `features/counterparties/` (`counterparties.routes.ts`), and
  `shared/counterparties/` for the model, service and form because WMS uses them; 2026-11-09,
  renamed from WMS Suppliers). The businesses and people **a tenant** buys from or sells
  to (not `companies`, which already means the tenants). One list, each entry a
  supplier, a client or both (`is_supplier` / `is_client`, at least one, also a DB check): one firm,
  one row, one identification code. Fields: name (unique ignoring capitals / spaces),
  **organization type** `company` / `individual` (`organizationType`, column `organization_type`,
  enum `OrganizationType`; "type" until 2026-11-18), identification code (since 2026-12-29 any 1–30 letters and digits, stored
  without spaces and upper-cased, for foreign counterparties; unique per company; a digits-only code that isn't 9 for a
  company / 11 for an individual gets an orange "Georgian code has N digits" hint in the forms and a warning in the import,
  never an error; the forms show "This identification code already belongs to X" under the field while typing, from
  `GET /counterparties/code-owner?code=&exceptId=`, `shared/counterparties/identification-code.ts`), VAT payer, contact person, phone, email, address, **category** (optional, picked
  from the company's **Counterparty categories**, see below), optional **note** (multi-line), status.
  **Counterparty categories** (2026-12-29; free text on `counterparties.category` until then; backend
  `counterparties/categories/`, API **`/counterparty-categories`** [not under `/counterparties`, whose `:id` would catch it],
  table `counterparty_categories`, migration `CounterpartyCategories` [also in `runDataMigrations`]; page
  `/parameters/counterparty-categories`, frontend `features/parameters/counterparty-categories/`, a copy of the Project types
  page: Name / Active switch / Used "N counterparties" / pencil + trash only when unused, History drawer, audit
  `counterparty_category.*`). `counterparties.category_id` points at it by a composite FK RESTRICT; the API returns
  `categoryId` + `category` (the **current** name, set in `Counterparty.setCode` from the `categoryRecord` relation, which the
  list / page load; create / update set it by hand). Names unique per company ignoring capitals; an inactive category can't be
  picked but a counterparty keeps it. **Defaults** (`DEFAULT_COUNTERPARTY_CATEGORIES`, by line of business so they fit clients and
  suppliers alike): Catering and food, Venues and hotels, Decoration and flowers, Sound, light and stage, Photo and video, Artists
  and entertainment, Printing and advertising, Transport and logistics, Equipment and furniture rental, Goods and materials,
  Finance and banking, Public sector, Other; made in the reader's language the first time the list (or the import template) is
  read. The migration gave every company that had category texts the defaults (system admin's language) plus its own texts
  and linked them. Admins only (`@Access('counterparties')` + `ADMIN_ROLES`); managers see the name on counterparties. The form
  and the counterparty page's inline edit use `shared/counterparties/category-picker/` (a dropdown of the active ones + a **+**
  that adds one in place and selects it). Import: the Category cell must be an active category's name (dropdown from the
  template's Categories sheet), else an error listing up to 10 valid names; never created by the import. Sidebar: Parameters →
  "Counterparties" → Counterparty categories, for any admin who has Counterparties.
  **Deferred payment** (2026-11-18, ka კონსიგნაცია, ru Отсрочка платежа: the client pays later, not
  consignment stock): `deferred_payment_days`, null = pays at once, else a whole number of calendar days from the
  sale, 1–3650 (2026-12-30: the tester wanted no upper limit, the user chose a generous cap against typos; was 1–365). One check everywhere, `shared/counterparties/deferred-payment.ts` (`deferredPaymentProblem`): empty "Enter the deferred payment term in days", 0 / negative / fraction "The term must be greater than 0", over 3650 "The term can be at most 3650 days", the same text under the field and at the bottom of the form; the API (`@IsInt` + `@IsPositive` + `@Max(3650)`) and the import use the same texts. Clients and "both" only: the form shows the checkbox + days only for them, and the backend
  clears it whenever the counterparty isn't a client (`applyDeferredPaymentRule`); the import
  column "Deferred payment, days" is optional (on a supplier row it's ignored with a warning).
  Nothing uses it yet (no sales to clients). Changes show in History as an edit.
  **More details** (2026-11-18, migration `CounterpartyDetails`, all optional): an automatic
  **internal code** `CP-000001` per company (`number` column + `nextDocumentNumber`, now in
  `common/document-number.ts`; `code` is set in `@AfterLoad`; existing rows were numbered by
  creation date; not editable, never imported, export-only column), **legal form**
  (`LegalForm`: company → LLC / JSC / Cooperative / Other, individual → Individual entrepreneur /
  Natural person, `LEGAL_FORMS_BY_TYPE`; one that doesn't fit is refused when sent and cleared when
  only the type changed), **actual address** (null = same as the legal `address`), client terms
  **discount %** (0–100) and **credit limit** (₾), supplier terms **supplier payment term** (days),
  **delivery term** (working days) and **bank account** (IBAN, spaces removed, upper-cased,
  mod-97 checked, `common/iban.ts`). `applyDetailRules` clears client terms when the counterparty
  isn't a client and supplier terms when it isn't a supplier. The Add / Edit form has legal form and actual
  address on Main information; the client / supplier terms are **only** edited inline on the
  counterparty page (a Terms tab in the form was removed on 2026-11-18 at the user's request: not in
  the mockups), so the form never sends them and saving it leaves them alone; the Excel import / export has them as
  optional columns after Status (terms on the wrong kind of row are ignored with a warning).
  **Price list** is deliberately not built (no price lists exist yet; the user's choice).
  **Only the fields with an asterisk are required** (2026-11-14, following the mockup; from 2026-11-11
  to 2026-11-13 every field except the note was): name, counterparty type, identification code,
  organization type, VAT status and status. Category, contact person, phone, email, address and note
  are optional in the form, the inline sections of the counterparty page, the API and the import
  (checked only when filled in; blank is saved as null, `blankToNull` in `counterparty.dto.ts`). The
  form uses the same names as the table: since 2026-12-29 **Counterparty role** (supplier / client; field
  `counterpartyType`) and **Counterparty type** (company / individual; field `organizationType`), in all three
  languages (ka კონტრაგენტის როლი / ტიპი, ru Роль / Тип контрагента); until then the English was Counterparty type /
  Organization type. The code names didn't change. The import has no aliases for the old headers (strict), its text boxes have no example placeholders, Category
  is a dropdown with a + (see Counterparty categories), and VAT
  status starts as "VAT payer".
  **Page layout follows the reviewer's mockup** (2026-11-13): header Import / Export / Add; a filter
  card (Search, Counterparty type, Status, "Additional filters" → Organization type, VAT status,
  Category; Clear also clears column filters); toolbar Views ▾ / hint / Columns; columns
  Counterparty name, Counterparty type, Category, Identification code, Organization type, VAT status, Contact person, Phone, Email, Status (table id `counterparties`; no Products
  column, no address under the name). "Counterparty name" is its own English key so Georgian can
  say დასახელება while `Name` stays სახელი elsewhere. Form: two columns in the mockup's order, Counterparty type
  is a dropdown (Supplier / Client / Supplier and client; not stored, `counterpartyTypeOf` derives it
  from `is_supplier` / `is_client`; called "role" until 2026-11-18), Address and Note are textareas, Cancel /
  Save bottom right, tabs Main information / Contacts (a History tab was removed on 2026-12-29: history is the counterparty page's History button).
  **History** (2026-11-13): `audit_log` got `entity_id` and `source` (`form` / `import` / `rs`);
  counterparty changes record their id (`counterparty.create`, `counterparty.update`, `counterparty.status` when
  the status changed, `counterparty.supplier` when an RS receipt marks a client as supplier,
  `counterparty.import` one row per imported counterparty plus the old summary row, `counterparty.delete`).
  `GET /counterparties/:id/history` (date, user, action, source, `changes`). **Field-level lines** (2026-12-29, the
  tester's mockup): `counterparty-history.ts` snapshots the counterparty (English labels for enums) before / after an
  update and stores `{ field, from, to }` lines (`counterparty.status` when only the status changed, else
  `counterparty.update`; nothing when nothing changed); contacts give `contact` lines (a removed + an added one are
  paired as old → new), bank accounts `bankAccounts` / `mainAccount`, files `document`, the RS supplier mark
  `counterpartyType`. Managers don't get term / bank / file lines (`MANAGER_HIDDEN_HISTORY_FIELDS`). Older entries have
  no lines and show "Record: <action>". Shown in the shared drawer (520px, source badge UI / Excel import / WMS receipt
  for `form` / `import` / `rs`, "System" when there is no author). The company audit log hides
  the per-row import entries (`AuditService.find`). Changes before 2026-11-13 have no link, so older
  counterparties start with an empty history. The RS "+ New supplier" form sends `source: 'rs'`. The RS "+ New supplier" form is the
  same form, so a seller can be saved with just the mandatory fields.
  **Additional contact persons** (2026-11-11, `counterparty_contacts`, `counterparty-contact.entity.ts`,
  composite key to the counterparty, deleted with it): first name, last name and phone required,
  position and email optional (since 2026-12-29, migration `ContactOptionalFields`; shown "—" when empty). The form has two tabs, **Main information** / **Contacts** (`.form-tabs` in `styles.css`);
  contacts are kept in the form and sent with the counterparty as `contacts` on Save, which **replaces the
  whole list** (`saveContacts`, same transaction); a PATCH without `contacts` leaves them alone. The
  list returns each counterparty's `contacts`. Each row has **View**, Edit and Delete. Contacts are not in the
  Excel import / export.
  **Projects variant, current View page** (2026-12-08). A new module **Projects** is coming, sold in
  two variants: **Projects** and **Projects + WMS** (two separate modules; a company buys one; the
  counterparty page depends on which). WMS and Store are frozen meanwhile (kept, not developed).
  `counterparty-view/` is now the **Projects** page, shown to every company for now (the modules
  don't exist yet); the old page below moved to `counterparty-view-wms/` (`CounterpartyViewWms`,
  no route) for Projects + WMS later. From the user's two mockups: a client or "both" gets the
  identity card (code · organization type · ID · VAT · address), three stat cards (Projects,
  Income (year), Receivables, each with a green PM tag), tabs Main information / Contacts /
  Projects PM / Invoices PM / Transactions, and side cards Projects summary (PM, green), Settlement,
  Files, Activity; a supplier only gets tabs Main information / Contacts and Files + Activity.
  The client tabs **Projects** (Code, Project name, Role in the project [only when the counterparty
  is also a supplier, per the designer's note], Type, Event date, Project manager, Status, Amount;
  "+ Project" disabled), **Invoices** (Invoice, Project, Type, Date, Amount, Paid, Remaining,
  Payment due, Status) and **Transactions** (balance movement: Date, Document, Source, Description,
  Debit, Credit, Balance; debit = invoices and payments to suppliers, credit = client payments and
  purchase documents, balance = debit − credit; Export disabled) have their header and columns with
  an empty table (no projects / invoices / payments exist yet). The mockups' grey boxes are designer
  notes, not UI. Main information and Contacts are still blank.
  **Every figure is "—" on purpose** (to be filled step by step); Files is real
  (the counterparty documents: attach, download by clicking the name, delete). Edit and History
  open the same pop-ups as before; the Add form is unchanged.
  **Main information tab** (2026-12-08, from the mockups): *Main details* (Counterparty type shown as
  "Client, Supplier", Organization type, Identification code, VAT status, Category, Deferred
  payment [clients only: "N days" / "No"], Note, Internal code, Created = date · Manually / Import /
  RS from the history) and *Contact and address* (contact person, phone, email, address), each with
  "Change" (a pen icon button since 2026-12-29) = inline editing of that section (one at a time; PATCH with only its fields; the type can
  be changed there and the tabs follow). *Bank accounts*: `counterparty_bank_accounts`
  (`counterparty-bank-account.entity.ts`, `CounterpartyBankAccountsService`, migration
  `CounterpartyBankAccounts`; RLS + composite key to the counterparty, deleted with it): optional bank
  name, IBAN (required, spaces removed, upper-cased; a `GE…` number must be 22 characters, then the
  mod-97 check of `common/iban.ts`; the frontend mirrors it in `ibanProblem`), currency GEL / USD /
  EUR / GBP, optional note, **Main** (at most one per counterparty: a partial unique index; making one
  main clears the other). As many as you like; the same IBAN twice on one counterparty is refused,
  on **another** counterparty it's only an orange warning (`GET :id/bank-accounts/used-elsewhere?iban=`).
  Inline add / edit row (✓ / ✕), delete with a confirmation. Endpoints `GET|POST
  /counterparties/:id/bank-accounts`, `PUT|DELETE .../:accountId`; audited as
  `counterparty.bank_account_add|update|delete` (History). The mockup's note about separate "view /
  edit bank details" permissions is **not** built (there are no per-field permissions; everyone who
  sees the page may edit). The older single `counterparties.bank_account` column (supplier terms,
  Excel column "Bank account", old WMS page) is left as it was: it was empty everywhere on
  2026-12-08; remove or merge it when Projects + WMS is done. Not in the cross-company test yet.
  **Old (WMS) view page** (2026-11-18, `/counterparties/:id`, now `counterparty-view-wms/`, `GET
  /counterparties/:id`; was a pop-up), from the reviewer's mockup: back arrow + name,
  History button (pop-up) and Edit; an identity card (initial, Client / Supplier chips, status,
  code · organization type · legal form · ID · VAT); four stat cards (Balance, Sales / receipts, Last operation, Average
  sale); tabs Main information / Contacts / Documents / Sales receipts / Receipts and sales /
  Transactions; sections Main details, Contact and address, Client terms (clients only), Supplier
  terms (suppliers only), each with "Change" = **inline editing** of that section only (the user's
  choice; one section at a time, Cancel / Save, PATCH with just that section's fields); the Edit
  button opens the full form, and the Contacts tab's Change opens it on Contacts (`startTab`);
  a side column Balance + Activity. **Most of it is a placeholder on purpose** (the user's choice:
  "keep them for show, we'll fill it step by step"): stats, balance, overdue, activity and price
  list show "—" / "Not set up yet" / "Coming soon", never sample numbers. Everything else is real
  (the side card's credit limit too). **Pinned until their data exists** (the user's decision,
  2026-11-18): the **Sales receipts** tab (ჩეკები, needs POS sales linked to a client), the
  **realization** half of Receipts and sales (sales / deliveries to clients; nothing sells to
  clients yet) and the **Transactions** tab (payments + sales per counterparty; there is no
  payments feature: `company_payments` is the superuser's billing of tenants). Transfers don't
  belong on this page (no counterparty).
  **Receipts and sales tab** (2026-11-18): the counterparty's WMS receipts, from `GET
  /wms/receipts?supplierId=` (so WMS access and a manager's warehouse scope still apply; people
  without WMS see a note instead). The page calls it through `CounterpartyService.receipts` with a
  minimal `CounterpartyReceipt` type in `shared/counterparties/` instead of importing WMS frontend
  code. Columns: document (links to the receipt), type, date, basis (placeholder), warehouse,
  lines, amount, RS waybill (= `waybillNumber`), status; a type filter (Sales: coming soon); the
  summary's received total counts **posted** receipts only. "+ Add receipt" (WMS admin, active
  supplier) opens `/wms/receipts/new?supplier=<id>`: the editor's `supplier` input (query param
  via `withComponentInputBinding`) preselects the supplier.
  **Documents tab** (2026-11-18, `counterparty_documents`, `counterparty-document.entity.ts`,
  `CounterpartyDocumentsService`): files attached to an existing counterparty (no upload in the
  Add form: a file needs a saved counterparty). Name, type (Contract / Extract / Power of
  attorney / Other), optional valid-until date (red "Expired" once past; "N files · M expired"),
  uploaded by (display name), date, size; download and delete. **Stored in PostgreSQL** (`bytea`,
  `select: false`, so lists never carry the content; RLS + composite key to the counterparty;
  backed up and exported with the database, `data:export` handles it). At most 10 MB
  (`DOCUMENT_UPLOAD`), PDF / JPG / PNG / Word / Excel by extension; multer's latin1 file names are
  turned back into UTF-8 (Georgian names). Downloads are always `attachment` with `nosniff`.
  Endpoints `GET|POST /counterparties/:id/documents`, `GET .../:documentId/file`,
  `DELETE .../:documentId` (same access as the page). Audited as `counterparty.document_add` /
  `counterparty.document_delete`, so they show in the counterparty's History. If files ever get
  big or many, move the content to object storage and keep the table. Covered by the
  cross-company test.
  **Table look** (2026-12-30, the tester's Figma notes): "Found X / Y" above the table; name 12px semibold with the internal code (CP-…) under it; role as one tag per role (Client, Supplier); identification code plain text; status a 7px green / red dot + text; headers 11px semibold on `--th-surface`, 32px, sort + filter icons at the right edge (page CSS `counterparties-list.css`, class `cp-table`). The Figma colours are `:root` variables (`--text-primary`, `--text-secondary`, `--th-ink`, `--tag-*`, `--dot-*`, `--control-line`, `--icon-ink`, `--scroll-thumb*`). Not done, by the user's decision (2026-12-30): the tester's bluish palette for page / lines / texts, removing the group cards' grey left edge, a full-width title bar, and search / Filters inside the table card. Rows are 46px. Shared, so every list: the toolbar's Filters button has a 12px funnel icon and a blue count badge, and Views has no arrow. Shared, so every page: row action buttons (`--icon-ink` icons, the same grey border on Delete, icon centred), the pager (32px buttons and select, select 64px, page number semibold) and `.table-scroll`'s thin 6px scrollbar without arrows.
  **Search** (2026-12-30, the tester's request): name and identification code only (phone, email, contact and category were dropped), placeholder "Name, identification code", box 340px (`<app-list-toolbar [searchWidth]>`, default 300) so the Georgian text fits.
  **Delete** (2026-12-30, the tester's mockup L3): the list's trash opens a pop-up "Delete the counterparty" ("Its contact persons and bank accounts will be deleted with it", Cancel / red Delete) instead of the browser's confirm; a server refusal (client on projects / requests, supplier on products / receipts) is shown inside the pop-up and Delete is disabled. The list returns `productCount`, `receiptCount`, `projectCount` and `requestCount` (one grouped query over `projects` + `project_requests`), the trash is greyed out when any is above 0, and its tooltip lists every reason ("Supplier on 3 products and on 2 receipts, client on 8 projects and on 1 request: set it to Inactive instead", built in `deleteTitle`; an inactive one gets "…, so it can't be deleted" without the advice).
  **Always included, like RS, and not separated by module** (the user's agreement): the system admin
  and every module admin see and edit all of the company's counterparties (`@Access('counterparties')`); hiding
  them by module would cause duplicates or "already exists" errors about invisible rows.
  **Managers read them** (2026-12-14, the user's decision): Store, WMS and Projects managers get
  Counterparties **read-only** (`inModule` gives `counterparties` to any manager role; only the
  list, `GET :id` and `GET :id/history` are `atLeast(MANAGER)`, everything else stays admin). They see the
  whole company list (not scoped to their projects), but `forReader` drops the client / supplier terms and
  the old bank account field, History leaves out bank-account and document entries, and they get no
  bank accounts, files, categories, Import / Export, Add / Edit / Change / Delete (greyed out with "Only
  admins can change counterparties"). Clicking a client on a project or request opens this page for them.
  Reasons stays admin-only. Cashiers and viewers have no page; WMS managers also get id + name + code from `GET /counterparties/supplier-options`
  (`@Access(WMS)`). Every change is audited. Products and receipts still use `supplier_id` (only
  entries marked supplier can be picked); a counterparty on products or receipts must stay a supplier and
  can't be deleted (set it Inactive). Clients are **only a list so far**: nothing uses them yet.
  **Import / Export** (`counterparty-excel.service.ts`, same admins as the page): Counterparty name,
  Counterparty type (Company / Individual), Counterparty role (Supplier / Client / Both), Category,
  Identification code [Text], VAT status (VAT payer / Not a VAT payer), Contact person, Phone, Email,
  Address, Note (optional), Status (the same names as the page's columns since 2026-11-14; the import is
  **strict**: files with the old headers Name / Type / Role / VAT payer or Yes / No values are
  rejected, by the user's choice, confirmed 2026-11-19); required columns marked `*` like every other template (2026-12-29, the tester asked for it;
  the `markRequired` option is gone). `GET import/example` is the template with three
  sample rows (the import window's "Download example"). Name and code must not
  repeat an existing counterparty or another row, a code that does not have the Georgian length for its type is only a warning; every problem is listed
  (Excel row, column, value). The export has the same columns (no Products / Receipts since
  2026-11-13; old files with them still import). `CounterpartiesService.createMany`.
  The counterparties service reads the WMS `Product` and `Receipt` entities for the counts, and WMS
  imports `CounterpartiesModule`, a deliberate exception like HR's `Employee`.
- **RS** → **RS waybills** (its own module since 2026-10-22, first built under WMS the same day;
  backend `rs/rs.module.ts` + submodule `rs/waybills/`, API `/rs/waybills/...`, frontend
  `features/rs/rs.routes.ts` + `features/rs/waybills/`, pages `/rs/waybills` (received) and
  `/rs/waybills/connection` with tabs `rs-tabs/`). **Like HR, RS is never sold: every company has
  it** (`@Access('rs')`: the company's modules aren't checked; the system admin and every module
  admin may use it; managers and cashiers get 403; the superuser screens show "RS · always
  included"). A **read-only** view of the waybills (ზედნადები) other companies issued to this
  company in RS (rs.ge, the Revenue Service). *RS connection*: the **system admin** enters the company's
  RS **service user** (`name:identification-code`) and password; `PUT /rs/waybills/connection` checks it
  with RS (`chek_service_user`) **before saving** and stores the password AES-256-GCM encrypted
  (`common/secret-box.ts`, key `SECRETS_KEY` env, falling back to `AUTH_SECRET`); it is never sent
  back to the browser (`rs_connections`, one row per company). The password is **not trimmed**: the
  test user's password ends in a period, and losing it once cost a long debugging detour. Module
  admins can only see the status and "Check now". *Received waybills*: a created-date period (at most
  92 days; quick 7 / 30 / 90 days), `GET /rs/waybills/received?from&to[&refresh=true]`
  (`get_buyer_waybills`) and `GET /rs/waybills/:id` (`get_waybill`, with goods lines); filters
  (search, type, RS status, your confirmation) in the browser. RS is slow on a **new** query (≈20 s,
  sometimes more) and fast on a repeated one, so the client allows 90 s for the list and the service
  caches each period for 5 minutes per company (Refresh bypasses it). `rs-client.ts` holds the SOAP
  calls (SOAP 1.1, `https://services.rs.ge/WayBillService/WayBillService.asmx`, override with
  `RS_WAYBILL_SERVICE_URL`), the regex XML parsing, and RS's type / unit names (`get_waybill_types`,
  `get_waybill_units`, cached 12 h). Status codes shown as 0 Saved / 1 Active / 2 Closed / −1
  Deleted / −2 Cancelled; `IS_CONFIRMED` 0 / 1 / −1 = waiting for you / accepted / rejected. RS
  error −100 means wrong service user or password. **A service user only works from the IP
  addresses allowed for it in RS** (this machine: 5.178.128.217); a deployed server needs its own IP
  added. Test account: RS's shared test company 206322102 (≈1,200 waybills a month from everyone's
  tests); the user's test service user is `david.gogi:206322102` (password: ask the user, never
  write it down). Built on top of it: receipts from purchase waybills (confirm / reject in RS) and
  transfers from internal waybills (close in RS); see WMS → Receipts / Transfers. The page's
  Document column links each waybill to its receipt or transfer. In the shared test company,
  purchases come from სატესტოk სატესტოk (12345678910) and internal transfers from სატესტო კოდი1
  (206322102, the company itself, usually ₾0.00). Internal-transfer waybills are now also issued by the
  app (see WMS → Transfers). Not built yet: sales waybills (see RetailApp's `src/rs-waybill/`). RS dates come in two formats
  (`2026-10-22T14:04:39` and `22-OCT-26`); `rsDate` in `rs-client.ts` turns both into ISO.
- **Store** → **Stores**, **Cash register**, **POS**, **Sales**, **Reports**, **Transactions**, **Recording an expense**
  (2026-11-18: სალარო + საცალო POS, rebuilt from RetailApp's `cashier/` and `sales/` logic, simplified by the
  user's choice). **Store requires WMS** (the superuser can't sell Store without it; the company form ticks
  WMS with Store): the POS sells **WMS products** from the store's **sales warehouse**.
  - *Stores* (CRUD by the **Store admin only**; the system admin sees all stores read-only): name,
    address, **number of cash registers** (default 1, max 50), one manager (picked from HR; a manager can run
    several stores) and one **sales warehouse** (`stores.warehouse_id`, a WMS warehouse of type sales, active,
    composite FK, unique: one warehouse per store; required for new stores; stores made before 2026-11-18
    have none until edited, and their registers can't open). The warehouse can't change while a register is
    open; WMS refuses to make that warehouse main / inactive or delete it (`storeUsing` in the warehouses
    service, a raw query so WMS doesn't import Store). A store with register history can't be deleted.
    Who works in a store (`store_employees`) is set only when a Store manager adds someone in HR.
  - *Roles* (see **Role hierarchy**): cashier = opens any free register of a store he works in (no fixed
    register per cashier, the user's choice), sells, adds / takes out cash, closes his own; manager = all of
    that in his stores, plus returns, covers shortages, closes anyone's forgotten register in his store; Store
    admin = all of that in every store, plus stores, managers and the expense catalogue; the system admin =
    everything the Store admin can.
  - **PIN** (`users.pin_hash`, scrypt like passwords, `select: false`): 4 digits, asked **only to open and to
    close a register** (the user's decision; RetailApp also asked it to enter the page). Set / changed on the
    Cash register page (`PUT /store/cash-register/pin`, the current PIN is needed to change it). "Reset PIN" on
    an HR row (`POST /hr/employees/:id/pin-reset`, whoever may reset that person's password) clears it and the
    person sets a new one. A manager closing someone else's register confirms with **his own** PIN.
  - *Cash register* (`cash-register/`, a shift = one `register_sessions` row): open with opening cash + optional
    note + PIN; one open session per register and per person (partial unique indexes). During the shift
    **cash in / out** (`register_cash_moves`, note required; out can't exceed the cash that should be there).
    **Expected cash** = opening + cash sales − cash refunds + cash in − cash out − active cash expenses (card never
    counts). The tab links **Ongoing / Cash register history** are `?tab=ongoing|history` on `/store/cash-register`
    (2026-11-24): two routes with the same path, the History one has `canMatch: [historyTab]` (reads the query
    param from `Router.currentNavigation()`), the old `/cash-register/cash-register-history` URL is a guard
    redirect (a plain `redirectTo` kept showing Ongoing). The two pages are near-copies (shared PIN / notices /
    dialog code duplicated): merging them is a pending cleanup. The pill-style tabs are `.pill-tabs` in `styles.css`. **Ongoing** (2026-12-03) shows *My register* and, for managers and up, **Open registers**
    (`GET /store/cash-register/sessions/open`: the stores they manage with their register count, and every open
    session in them, no period): a red **Forgotten** box on top (a session is `forgotten` when it was opened
    before today, Tbilisi day; computed in `toViews`), then one row per store (open / total, expected cash,
    forgotten count) that expands into its registers, with View / Close (closing someone else's register uses
    the closer's own PIN). Search by person, store filter, "Only forgotten"; the pager counts stores; stores start
    collapsed for every role and expand while a filter is on. Cashiers see only their own register. **Close**:
    counted cash + PIN; `expected_cash` and `variance` (counted − expected) are stored, a note is required when
    they differ, and a shortage gets `coverage_status` uncovered. **Shortage coverage** (`shortage_coverages`,
    CV-000001, by the store manager or Store admin, partial or full → partly_covered / covered) **also records an
    expense** like RetailApp (2026-11-24): `expenses.source = 'shortage'`, no type / category (shown as "Shortage
    coverage" / "Cash register"), `session_id` = the closed register, linked by `shortage_coverages.expense_id`
    (composite FK). It doesn't change the closed register's figures or cash movement (cash maths count only
    `source = 'cash'`); its date is the day the register was opened. Transactions lists coverages from their expenses
    (kind `coverage`, EX number, money out). The comment is **required** (2026-11-25, `CoverageDto.note`; a line's purpose serves as it). Three ways to make one
    (all through `CashRegisterService.coverLocked`):
    the shift page's Cover, the "Shortage coverage" card → "Cover a shortage" pop-up on Recording an expense (closed
    registers with money still missing, shortage / covered / left, amount starting at what's left, comment; no type),
    and (2026-11-25, RetailApp's backend path) an **ordinary table line** whose "Paid from" is "Shortage · register N,
    store, date (left ₾X)" (`source: 'shortage'` + `sessionId`): the chosen type / category / supplier / purpose are
    kept, the purpose becomes the coverage note, all lines on one register together ≤ what's left. Store manager /
    Store admin only. **Deleting** a coverage expense in Transactions (store manager / Store admin, any time)
    **undoes the coverage** (`uncoverLocked` removes the `shortage_coverages` row and recomputes the status); the
    voided expense stays listed. Note: RetailApp's own expense page has this row / pop-up in its code but never shows
    it (`toPostingExpenseCategories` filters the system type out first); its working button is on the Cashier page. Migration `ShortageCoverageExpense` recreates the `expense_source` enum
    (rename + create + convert, because a value added with `ADD VALUE` can't be used in the same transaction) and
    backfills an expense for every older coverage (tested on real rows in a rolled-back transaction). **Comment**: edits the opening
    note on an open shift, the closing note on a closed one; empty clears both. Shift page
    `/store/cash-register/:id`: figures, notes, the **cash movement** (every operation with cash before /
    change / after) and coverages. Row access: admins all, manager his stores (+ his own shifts), cashier his
    own. Sales lock the open session `FOR SHARE`, close / cash moves / coverage lock it `FOR UPDATE`.
  - *POS* (`pos/`): `GET /store/pos/catalog` = active WMS products with POS status "Available at POS" and use
    sale / both, with the stock of the store's warehouse and their categories; search, category chips, barcode
    scan + Enter. Price = the product's sale price (from the server). kg products take typed weights (3
    decimals), pcs whole numbers. **Cash** (amount received, change; ≥ total) or **card**, one method per sale.
    `POST /store/pos/sales` posts stock through `StockService.post` (kind `sale`), so **not enough stock blocks
    the sale** (the user's choice). No discounts, no customer, no split payment, no receipts printing, one cart
    (all deliberately left out for now).
  - *Sales* (`sales/`, `/store/sales`, `/store/sales/:id`): one `sales` table for sales **S-000001** and returns
    **R-000001** (`kind`, numbered separately: `nextDocumentNumber` takes a column filter now), lines keep a
    snapshot (name, barcode, unit, price). **Returns** (`POST /store/sales/:id/returns`): **managers only**
    (cashiers can't: approving by a manager's PIN was dropped when the PIN became open / close only), on the
    manager's own open register **in the store of the sale**; whole sale or chosen lines, never more than sold
    minus already returned; the last part of a line gets the rest of its total (no cent drift); money back the
    way the sale was paid (cash comes out of the manager's register); goods back into the sale's warehouse
    (kind `sale_return`). No voids.
  - *Reports* (`reports/`, `/store/reports`, admins + managers): **daily sales summary** per store and day
    (sales / returns by cash and card, net, cash in / out; days in Asia/Tbilisi) and **cash movement by
    register** (every shift with opening, expected, counted, difference); Excel exports `GET
    /store/reports/daily/export` (sheets Days + Shifts) and `GET /store/reports/cash-movement/:sessionId/export`.
    Periods are at most 366 days (`store-scope.ts`).
  - WMS stock history shows the kinds "Store sale" / "Store return" and links them to the sale for people with
    Store access.
  - *Recording an expense* (2026-11-24, `store/expenses/`, `/store/record-expense`, API `/store/expenses`; modelled
    on RetailApp's `cashier/expenses`, simplified): money paid out, **EX-000001** per company (`expenses`). Each
    expense has a **type** (`expense_types`) inside a **category** (`expense_categories`; names unique ignoring
    capitals, types unique within their category), a store, an optional **supplier** (an active counterparty marked
    supplier; stored as id + name snapshot, **no foreign key**, so deleting the counterparty isn't blocked), a date,
    an amount (> 0), a purpose (required) and a **source**: `cash` = the poster's **own open register** (cashier or
    manager; date = today; all cash lines of one post together can't exceed the register's expected cash) or `bank`
    = a **bank account** (`bank_accounts`: name, optional IBAN checked by `common/iban.ts`, opening balance; balance
    = opening − active bank expenses, computed, may go negative) chosen with a store (Store admin any store, a
    manager his stores; date ≤ today). The page follows RetailApp: a **table entry** (one line per active type,
    tick / type an amount to select, "Pay out" with a confirmation, all lines in one transaction, all or nothing),
    a single **Add** form, and for the **Store admin only** New category / New type / New bank account plus a
    catalogue (edit, Active / Inactive, delete only when unused). The system admin reads only. Not taken from
    RetailApp: category codes, payment methods for bank expenses, supplier debts / payables, paying a closed
    register's shortage through an expense (WebApp1 keeps its own coverage document). **Deleting** an expense =
    voiding (`status` voided + who / when / reason; it stays in lists): Store admin or the store's manager, a cash
    expense only while its register is still open (a closed register's figures are frozen). Cash expenses show in
    the shift's cash movement (`expense` rows) and its "Expenses" figure. Who sees which expenses: admins all, a
    manager his stores + his own register, a cashier those of his own registers (`ExpensesService.visibleExpenses`).
    Migration `StoreExpenses` (the three catalogue tables share the enum `expense_item_status`; the duplicate
    `CREATE TYPE` was removed by hand). A store with expenses can't be deleted.
  - *Transactions* (2026-11-24, `store/transactions/`, `/store/transactions?tab=transactions|operations`, read-only
    API `GET /store/transactions` and `/store/transactions/operations`, period ≤ 366 days): **Transactions** = one row
    per document (sale, return, expense, shortage coverage), **Operations** = one row per thing inside a document
    (each sale / return line with product, quantity, price; each expense; each coverage). For expenses and coverages
    the two lists match; they differ for sales with several lines (the user knows this and wanted both). In Operations
    the name opens the sale, the shift (coverage) or an expense detail pop-up; in Transactions expenses have Delete
    (void, with an optional reason). Filters in the browser (search, type, payment cash / card / bank, show deleted),
    money in / out / net of the shown non-deleted rows. Same row visibility as Sales / registers. The tab is the page's
    `tab` input (router input binding); one page component, not two.
- **Restaurant** → **Table service**, **Menu management**, **Kitchen screen**, **Waiter view**
  (`/restaurant/table-service`, `/restaurant/menu-management`, `/restaurant/kitchen-screen`,
  `/restaurant/waiter-view`). Empty shells for now: frontend only, "Coming soon". Only admins can reach
  it (no other roles exist for it yet).
- **Projects** (2026-12-09/10; a module the superuser sells like WMS / Store, `AppModuleName.PROJECTS`,
  migration `ProjectsModule` added `projects` to the `app_module` enum). Sidebar (from the user's mockups
  P1–P1d): **Home**, **Requests**, **Projects**, **Reports** (ანგარიშები; the user chose "Reports");
  Projects and Requests have content, Home and Reports are "Coming soon" pages. The "Projects + WMS" variant is
  not a module yet. Roles for now: **module admin**, **manager** and a temporary **viewer** (cashiers stay
  Store-only); the system admin or the Projects admin adds them in HR (Projects managers have no HR page).
  - **Viewer** (2026-12-10, mockup P1f "view mode"; the user called it temporary, real permissions come
    later): role `viewer` (`UserRole.VIEWER` / `EmployeeRole.VIEWER`, migration `ProjectCard` added it to
    `user_role` and `employees_role_enum`), Projects module only ("Viewers belong to the Projects
    module"), the **lowest rank** (below cashier, so `atLeast(CASHIER)` never lets it in), login
    `projects-viewer.<company>.NNNN`. Sees **all** the company's projects (the user's choice), their
    pages and history, read-only: no Add, no status menu, no dragging, no Edit / team buttons; the
    API refuses every write and `options` with 403 (controller `@Roles(atLeast(VIEWER))` on the class,
    `atLeast(MANAGER)` on each write).
  - *Projects* (`projects/projects/`, API `/projects/projects`, frontend `features/projects/projects/`,
    table `projects`, migrations `Projects` and `ProjectForm`; the form follows mockups P2–P2d, 2026-12-10):
    - **Code**: a plain unique text per company (`code` column, at most 40, compared ignoring capitals;
      no format rules yet). The form proposes the next `PRJ-<year>-NNN` (`nextCode`: highest
      `PRJ-<year>-…` + 1, advisory lock `project:<companyId>`). The form sends `code` only when the user
      changed it; otherwise the server assigns the next free one on save. It can be edited later too.
    - **Fields**: name; **project type** (`type_id`, a dropdown of the company's **active** project
      types, see Project types below; a project or request may keep an inactive one, shown "(inactive)";
      the forms have no "+ New type" since 2026-12-16).
    - **Client or internal**: **client** (a counterparty marked client, active when picked; composite
      FK, `ON DELETE RESTRICT`), or **Internal project** (`is_internal`) with an **initiator** (any active
      HR employee, shown as "name · position"; DB check `project_client_or_initiator`).
    - **People**: **project manager** (an active Projects manager, Projects module admin or the system admin's employee row)
      and **assistant managers** (`project_assistants`, the same pool, composite FKs).
    - **Status** and dates: **status** `planned` / `in_progress` / `completed` / `cancelled`;
      **priority** low / medium (default) / high; **start date** (required); optional **end date**
      (≥ start, DB check `project_end_after_start`); optional **event date** (no rule ties it to the
      other dates).
    - **Details**: optional number of guests, location and description.
    - Required: name, type, client or initiator, manager, status, start date.
    - **Amount was removed** (the user's choice, 2026-12-10); instead there is an optional **estimated
      budget** (mockup P1g, 2026-12-11; `estimated_budget` numeric(14,2), migration
      `ProjectEstimatedBudget`, ₾, ≥ 0, 2 decimals, set in the form). Mockup: "visible only with the right
      to see budget amounts"; there are no per-field permissions, so for now **manager and up** see it
      (only on projects they run: not as a team member) and **viewers never get it**: the API leaves
      `estimatedBudget` out of the list / project and drops budget lines from their history.
      On the list it is a column hidden by default, switched on with **Columns** (see below), last,
      **left-aligned** like every number (the user's choice over the
      mockup's right alignment), "—" when empty, and a **Total** row per group. Also in the project
      page's Details and the counterparty Projects tab.
    - The 28 Demo projects kept their codes and got start date = event date − 21 days.
  - **Access**: `@Access(projects)`, manager and up.
    - **Admins** (module admin, system admin) see and change all projects, pick any eligible manager and
      delete (with a confirmation).
    - **Team members** (any role on the team) see the project **read-only**, without the estimated
      budget (the API returns `canEdit: false`; writes are 403). Nobody is on a team twice: a member
      who becomes manager or assistant manager is moved off the team list (recorded in History).
    - A **manager** sees and changes the projects where he is the manager or an assistant manager. He
      can't change the manager (403; the form shows the field locked with a lock icon) and can't delete.
      Someone else's project is a 404.
    - **Only admins create projects** (2026-12-15, the user's decision: `POST /projects/projects` is
      `ADMIN_ROLES`). A manager's project always comes from a request an admin approved, so approval is
      a real control; admins may still create one directly (agreed or internal work). Managers see no
      "+ Add" on the list or in the groups, no "+ Project" on the counterparty page, and `?client=`
      opens nothing for them.
    - Managers read Counterparties but can't add one (2026-12-14, the user's decision): the form's
      **"+ New counterparty"** (the shared counterparty form with `clientOnly` + `createWith`, `POST
      /projects/projects/clients`, always an active client only) is **admins only**; managers pick
      existing clients.
    - `GET /projects/projects/options` gives clients, eligible managers, active employees, types,
      `nextCode` and `self` (the caller's employee id, the default manager for a manager).
  - **Page** (P1): groups by status in a fixed order (Planned, In progress, Completed, Cancelled;
    Completed and Cancelled start collapsed), each a card with a coloured left edge, count, header info
    (Events: first – last / Last event / Cancelled: N in YEAR, from the event dates), the table (Code,
    Project, Client (name only; the company / person / house icons were removed 2026-12-14, also on Requests) or "Internal" + the initiator's name,
    Type, Manager (name only; the initials badge was removed 2026-12-14), Status, Event date or "—"; rows sort by event date, else start date), "Show N more" after
    20 rows, "+ Add" (opens the form with that status) and a footer (N projects, date range). Search
    (code, name, client, initiator, type, manager, assistants), Filters (Type, Manager, Client) with removable chips, Clear,
    **Group by** (P1e/P1f, 2026-12-10): Status (fixed order, coloured edges, all four groups even when
    empty), Manager and Type (alphabetical, only groups with projects, neutral grey edge), Month (the
    event date's month, else the start date's; in date order) and No grouping. The choice and the
    collapsed groups are remembered per browser (`projects:groupBy`, `projects:collapsed:<grouping>`).
    A group shows 20 rows, the rest open with the "⌄ N" chip. "+ Add" in a group pre-fills its status,
    manager (admins, or a manager's own group; hidden in other managers' groups) or type; Month groups
    have no "+ Add". An empty group shows only its header, except Planned with no projects at all ("No
    projects yet" + "+ Add"). When search / filters find nothing: "No search results" + Clear.
    Dragging works only with Group by: Status (the user's choice). **Status change**: click the badge → menu (P1b), or **drag a
    row onto another group** (P1d, HTML5 drag and drop); both PATCH `{ status }` and move the row at
    once (undone if the server refuses, with a toast bottom right: red "The change couldn't be saved. Try
    again", orange "The project was changed by another user…" for a 409 `PROJECT_CHANGED` or a 404).
    **Concurrent edits**: `projects.version` (migration `ProjectVersion`) goes up by one on every
    change; the list's status change and the Edit form send the version they loaded, and `update`
    locks the row (`FOR UPDATE`) and refuses a different one with 409 `PROJECT_CHANGED`. Without
    `version` the PATCH isn't checked. Moving to **Cancelled** (menu, drag, project page or the form's
    status) opens the **cancel dialog** (P4, `cancel-dialog/`, also worded for several projects for the
    future bulk change): a required **cancellation reason** ("Enter the cancellation reason"); Close
    changes nothing. Stored as `projects.cancel_reason` (migration `ProjectCancelReason`), required by the
    API whenever a project *enters* Cancelled (or the reason is sent), cleared when it leaves Cancelled
    (older cancelled projects have none and stay editable), shown in the page's Details and in History.
    Other moves don't ask. Clicking the name, or anywhere on the row except its buttons / links / status badge (2026-12-14, like Requests; Ctrl / ⌘ + click opens a new tab), opens the **project page** (below; the user's choice once it existed), which
    has the Edit pop-up (`project-form/`, also used for Add; Delete in it for admins). **Pinned** (the user's choice): the checkboxes + bulk bar (P1c), other groupings, the
    footer progress bar, Export (button disabled), more filters, the mockup's top bar.
  - **Columns** (P1h, 2026-12-11): the list's "Columns" button opens a list of every column with a
    checkbox and drag handles (reorder by dragging); "Project" is always shown. Default: Code, Project,
    Client, Type, Manager, Status, Event date; optional: Assistant managers, Start, End, Location,
    Guests, Priority, Request, Created date, Estimated budget, Budget. **Request** shows the source
    request's code; **Budget** is always "—" until budgets exist (the user's choice to list it anyway). The two budget columns are offered to manager and up only. Order + shown columns are
    remembered per browser (`projects:columns`). Code: `features/projects/columns-menu/` (`ColumnSet`
    + `<app-columns-menu>`, shared by Projects and Requests, its own simpler thing than
    `shared/column-order/`). Table cells don't wrap; a wide table scrolls sideways inside its group.
    **Column filters** (2026-12-29, the tester's mockup): a funnel at the right of every header except Budget, the shared
    `app-column-filter` (values with checkboxes, like Counterparties); several columns combine, the active funnel is blue,
    each filter is a removable chip next to the toolbar's chips ("Client: Alpha, Beta" / "N selected"), and Clear removes
    them all. Values are the shown text (`columnValue` in `projects-list.ts`); dates sort by date, numbers by value, empty
    last. Not remembered per browser.
  - **Requests** (P1 / R1b / R2 / R2b, 2026-12-11; `projects/requests/`, API `/projects/requests`, table
    `project_requests`, entity `ProjectRequest`, migrations `ProjectRequests` + `RequestForm`; frontend
    `features/projects/requests/`): a client's enquiry **before** it becomes a project (the sales /
    intake stage). Lifecycle: Draft → Send for review (Under review) ⇄ To clarify → Approved (= a
    project is made from it) / Rejected (we said no) / Lost (the client went elsewhere).
    - **Fields** (R2): code (`REQ-<year>-NNN`, proposed, editable, unique ignoring capitals), project
      type, name, Internal project (then an initiator instead of a client, like projects), client,
      responsible person, deadline (= when the project must be finished), event date, number of
      guests, estimated budget (manager and up only, like projects), location, description; registrar
      (`registrar_id` + `registrar_name`, **no FK**) and registration date are automatic.
    - **Save vs Send for review**: Save needs only the name (a draft may lack type / client); "Send for
      review" sets Under review and needs every `*` field. The backend requires type + client (or
      initiator) only for **Under review / To clarify**; a draft can go straight to Rejected / Lost.
      The form has no status field: status changes through the list's badge menu or the request's
      buttons.
    - **Moves** (R3, 2026-12-11; `MOVES` in `requests.service.ts`, mirrored as `REQUEST_MOVES` /
      `canMove` in `request.model.ts`): Draft → Under review (editor), Rejected (admin), Lost (editor);
      Under review → Approved (admin, only by creating the project), To clarify (admin, a **required
      note** `clarify_note`, `ClarifyDialog`), Rejected (admin), Lost (editor); To clarify → Under
      review ("Resend", editor), Rejected (admin), Lost (editor). "Editor" = manager and up who may
      see the request; "admin" = module / system admin. **Approving, returning for clarification and
      rejecting are admin-only** (confirmed by the user 2026-12-15, together with "only admins create
      projects directly"). Approved / Rejected / Lost are **final**: no more moves and no editing (409 "This request
      is closed"). Stored with who / when (migration `RequestReview`): `submitted_at` (last sent for
      review), `clarify_note` + `clarified_by_name` / `clarified_at`, `decided_by_name` / `decided_at`
      (Approved / Rejected / Lost). Other moves are 400.
    - **Reject / Mark as lost** (R5b / R5c, `decision-dialog/`): a required reason from the active
      reasons of that kind (in the Reasons page's order; **"Other"** is built in, always last below a
      separator, `reasonId: 'other'`) and an optional comment (≤ 1000, required with Other). Stored as
      `decision_reason_id` (composite FK RESTRICT to `request_reasons`, null for Other),
      `decision_reason` (the name at that moment, "Other" for Other) and `decision_comment`. The
      request shows the reason's **current** name (R6b: a rename reaches every request; the
      snapshot is the fallback and History keeps the old text) in the red box (R3e / R3f: reason,
      comment, who, when; the stepper's last box red with ×). The same dialogs open from ⋯ (items
      with a caption, R5a), the list's status badge, and **dragging a row onto a status group**
      (Group by Status, only moves the user may make; Approved opens the project form, To clarify the
      note dialog). An inactive reason or one of the other kind is refused. **Return for
      clarification** (R5): comment required, ≤ 1000.
    - **Delete** (R5d, 2026-12-11): **drafts only**, by whoever may see and edit the request (admins
      any draft, a manager his own; the user's choice), from ⋯ → Delete (`delete-dialog/`) or the form;
      the panel closes and the row disappears. Requests past Draft are never deleted.
    - **Project types** (mockups T1–T2, 2026-12-16; backend `projects/types/`, API `/projects/types`,
      table `project_types`, entity `ProjectType`, migration `ProjectTypes`; page at
      **`/parameters/project-types`**, frontend `features/parameters/project-types/`, sidebar Parameters →
      "Project management" → Project types, first, and `/parameters` opens it). Until then the type was free
      text on `projects.type` / `project_requests.type` (popular English keys translated in the UI); the
      migration (also in `runDataMigrations`) gave every company with projects or requests the nine popular
      types in its system admin's language plus its own texts, linked the rows and dropped the text columns.
      Projects (`type_id` required) and requests (`type_id` nullable, required from Under review) point at
      them by a composite FK `(company_id, type_id)` RESTRICT; the API returns `typeId` + `type` (the
      **current** name, so a rename reaches every project and request; History keeps the old text). Names
      are data, never translated: a company with no types gets the nine defaults (`DEFAULT_PROJECT_TYPES`)
      in the reader's language the first time the list or the forms' options are read (`ensureDefaults`).
      Page: Name / Active (switch, saves at once, toast "Type … deactivated") / Used ("N projects · M
      requests" or 0) / pencil (+ trash only when unused, confirmation "Delete type"); "+ Add" puts an
      editable row on top (✓ / ✕, Enter / Esc; Add and the other rows are disabled meanwhile); sorted
      alphabetically, no dragging. Names unique per company ignoring capitals / spaces, inactive ones
      included: "Such a type already exists" under the field, the row stays open. An inactive type can't be
      picked for a new project / request or a change. History button → drawer from `GET
      /projects/types/history` (audit actions `project_type.create|update|status|delete`, one sentence per
      entry built and translated in the browser, `AuditService.byPrefix`). Admins only (module / system
      admin); managers get the active types through the projects / requests `options`. Covered by the
      cross-company test.
    - **Project templates and teams** (mockups S1–S5, 2026-12-16; backend `projects/templates/` +
      `projects/teams/`, APIs `/projects/templates` and `/projects/teams`, migration `ProjectTemplates`;
      pages `/parameters/project-templates[/new|/:id]` and `/parameters/project-teams[/new|/:id]`,
      frontend `features/parameters/project-templates/`, `project-teams/` and the shared
      `project-setup/` (model, service, `ps-` styles, history drawer)). A **team** (`project_teams` +
      `project_team_members`: employee + optional role) is a named group of people; a **template**
      (`project_templates`, one project type, composite FK RESTRICT) has individual members
      (`project_template_members`), whole teams (`project_template_teams`, CASCADE: deleting a team
      removes it from templates) and **stages** (jsonb: name, start rule, end rule). Rules
      (`stage-rules.ts`, mirrored in `setup.model.ts`): none, project start day, N days before the event,
      event day, N days after the event, project end day, N days after an earlier stage ends, N days from
      the stage's own start (end only); `stageProblem` checks them (also refused, 2026-12-17: From the start
      with no start, following a stage that can never have an end, incl. chains, project end → project start,
      and both sides after the same stage with fewer days for the end; the form mirrors it, hides "After a
      stage ends" when no stage above has an end, lists only stages with an end, and refuses dragging a
      stage above the one it follows). People pool: like project
      team members (`projects/team-pool.ts`: Projects module or no module). Names unique ignoring
      capitals ("Such a team / template already exists"). Delete is always allowed (projects already
      made don't change); a project type used by a template can't be deleted (Types page "Used" shows
      templates too). Admins change them; **Projects managers see both pages read-only** (the user's
      choice; Types and Reasons stay admin-only, viewers get nothing); the sidebar shows Parameters to
      Projects managers and up, and `/parameters` opens Types for admins, Templates for managers. Audit
      `project_template.*` / `project_team.*` with `changes` (member / team / stage / stage.start /
      stage.end / stageOrder as JSON), History drawer per template / team.
      **Using a template**: New project (not Edit) offers the active templates of the chosen type
      ("Use the template: „X“" ticked when there is one, a dropdown when several); `templateId` on `POST
      /projects/projects` adds the template's people (individuals first, then active teams' members, no
      duplicates, never the manager / assistants) as team members with their roles, and its stages as
      **`project_stages`** (name, start / end date, position; composite FK CASCADE) computed from the
      project's start, end and event dates by `resolveStages`. Later template changes don't touch existing
      projects. Each project stage keeps its rules (`start_rule` / `end_rule` jsonb `{rule, days, stageId}`,
      migration `StageRules`; after-stage refers to the project stage's id). A date the rule can't give is
      left empty with a reason (`startNote` / `endNote`: no event date, no end date, the followed stage has no
      end, no start, end before start: then the start is kept and only the end is empty). **Moving stages**:
      when Edit changes the start, end or event date, the form always sends `moveStages: true`, which
      recomputes the rule-based dates in the same transaction and adds one `stage` line per moved stage to the
      `project.update` History entry (a PATCH without it leaves the stages alone). Changing a stage's date by
      hand (API only now) clears that side's rule; deleting a stage clears the rules that followed it. Stages
      made before 2026-12-17 have no rules and never move.
      **Project stages are not shown anywhere** (2026-12-28, the user's decision: the Timeline tab became the
      task Gantt). Until 2026-12-28 they were a Stage / Start / End table on Timeline
      (`project-stages/`, deleted), with a "Move the stages too?" question in Edit and an orange hint in New
      project when the template needed a missing event / end date (both removed too). The backend is unchanged:
      templates still create them, `GET /projects/projects/:id` returns `stages` (the frontend ignores them),
      `POST|PATCH|DELETE /projects/projects/:id/stages[/:stageId]` still work (audit
      `project.stage_add|update|remove`, still shown in History). Decide what happens to them when the
      timeline mockups arrive (bars on the new timeline, or remove them from templates too). Project member roles are nullable now (a template member may have none).
    - **Reasons** (backend `projects/reasons/`, API `/projects/reasons`, table `request_reasons`,
      migration `RequestReasons`; page R6–R6c at **`/parameters/reasons`**, frontend
      `features/parameters/reasons/` with the model / service in `shared/request-reasons/`, sidebar
      Parameters → "Project management" → Reasons, for admins of a company with Projects (the sidebar
      shows Parameters to Projects managers and up and to every admin who has Counterparties, for Counterparty categories;
      `/parameters` opens Project types, Project templates or Counterparty categories, whichever the user may see first; the
      `/parameters` route has no guard of its own);
      `/projects/reasons` redirects): tabs **Rejection reasons** / **Reasons for loss** with counts
      (incl. Other), "+ Add" = an editable row above Other (✓ / ✕, Enter / Esc), columns Name / Active
      (a switch that saves at once, toast "Reason … deactivated") / Used / pencil + trash (trash only on
      unused reasons, with a confirmation dialog), drag rows to reorder (`PUT /projects/reasons/order`
      with every id of that kind). "Other" is a locked system row with its own usage count (`GET
      /projects/reasons/other-usage`). Names
      unique per kind ignoring capitals; "Other" is reserved. `GET` for manager and up (the dialogs),
      changes for admins. **Defaults**: a company with no reasons at all gets three of each the first
      time the list is read or a reason is added (`ensureDefaults`, advisory lock), written in that
      user's language (the names are data, never translated afterwards): the mockup's three rejection
      reasons, and for loss "Chose another company" (mockup) plus "The client cancelled the event" and
      "No reply from the client" (added; not in the mockup). Audited as `reason.create|update|delete` (no History view).
    - **Expense categories and document types** (mockups C1–C3, 2026-12-29; backend `projects/expense-setup/` [one
      service, two controllers], APIs `/projects/expense-categories` and `/projects/document-types`, tables
      `project_expense_categories`, `project_document_types` and the link `project_expense_category_documents`
      [composite FKs: category CASCADE, document type RESTRICT], enum `expense_setting_status`, migration
      `ProjectExpenseSetup`; **not** the Store's `expense_categories`). Pages `/parameters/expense-categories` and
      `/parameters/document-types`, one component `features/parameters/expense-setup/expense-setup-page/` (route `data:
      { kind }`), sidebar Parameters → Project management, after Reasons. Like Project types (inline row, ✓ / ✕, switch,
      trash only when unused, history drawer with sentences built in the browser) plus a **Required documents** column on
      categories: `document-picker/` (checkbox dropdown of the active types; a category keeps an inactive one, shown
      "(inactive)"; a new or added one must be active). Names unique per list ignoring capitals; no defaults (empty state).
      "Used": categories = budgets · expenses (always 0, neither exists yet), types = categories that require it · files
      (files always 0); a type required by a category can't be deleted (409). Admins change them, **Projects managers read
      them** (the mockup's per-person "view" permission isn't built). Errors as in C1g–C1j: 403 → "You don't have
      permission…" and the page turns read-only, 404 → "The record … was deleted" and the row goes, 409 on delete → toast +
      reload, others → "Couldn't save. Try again" with the switch put back. Audit `project_expense_category.*` /
      `project_document_type.*` with `changes` (`name`, `status`, one `document` line per added / removed type). Nothing
      uses them yet (Budget / expenses aren't built). Covered by the cross-company test.
    - **Responsible person** (R2b): a searchable picker (name + position); the pool is active system
      admin, Projects module admins and Projects managers (viewers left out: they can't act); the
      default is the creator; only admins can pick someone else.
    - **Approved = a project**: picking Approved (badge menu) opens New project pre-filled from the
      request (name, type, client / initiator, manager = the responsible person if eligible, event
      date, end date = the deadline unless it is before the event date, guests, budget, location,
      description; **start date left empty and required**, R4; a "From request: CODE "name"" banner
      linking to the request in a new tab, and a read-only Request field); saving it creates the project with `projects.request_id`
      (composite FK RESTRICT, unique per company) and sets the request Approved in the same
      transaction (`ProjectsService.lockRequest`, audit `request.status` "Approved request …" with the lines
      Status Under review → Approved and Project — → code).
      `PATCH {status: 'approved'}` is refused (409), only an admin can do it and only from **Under
      review** (since R3; before, any open request), one project per request, and once it has a project the request's
      status is locked and it can't be deleted. **That project can't be deleted either** (409, "This
      project came from a request. Cancel it instead"), or the request would stay Approved with no
      project. The project page's Details and the Projects list's
      Request column show the request code (links to `/projects/requests?open=<id>`, which opens its
      side panel);
      the Requests list has an optional Project column.
    - **Access like Projects** (the user's choice): admins all + reassign + delete, a manager sees the
      requests where he is responsible or registrar (his new ones are his), viewers read all.
      `request.create` / `request.update` / `request.status` / `request.delete` in the audit log, with
      `changes` lines like projects (`GET /projects/requests/:id/history`, viewers too, budget lines
      hidden from them; `request.status` when only the status / note changed). A counterparty that is the client on requests can't be deleted or stop being
      a client; an HR person responsible for or initiator of requests can't be removed.
    - **Page**: grouped by status (Approved / Rejected / Lost collapsed by default) or no grouping,
      search, Filters (type, responsible, client), Columns (default the ten of P1; optional Project,
      Guests, Location, Estimated budget; `requests:columns`), **drag a column header** to move it (R1b,
      also on Projects; a blue line shows where it lands; the order applies to every group), status
      badge menu (only the moves the user may make; closed requests have none), "+ Add" per group; a
      past deadline is red for Draft / Under review / To clarify.
    - **Side panel and request page** (R3–R3d, `request-detail/` with `layout` `panel` | `page`,
      `request-page/`, route `/projects/requests/:id`): clicking a row or the name opens a 600px panel
      on the right, the list stays behind with the row highlighted. The name is a plain `href` (not
      `routerLink`, which navigates before the click handler can stop it), so Ctrl / middle click
      opens the full page in a new tab. Panel bar: "REQ-… · Request 3 / 8", ↑ / ↓ (also the arrow
      keys) through the list in its visible order, ⤢ full page, history, × / Esc. Content: name,
      badge, "type · Registered date, registrar", actions by status and role (Under review + admin:
      Approve, Return for clarification, ⋯ Edit / Reject / Mark as lost; Draft: Send for review, Edit,
      ⋯; To clarify: Resend, Edit, ⋯; closed: none), a three-step stepper (Draft → Under review / To
      clarify → Approved / Rejected / Lost), a yellow "To clarify" note (text, who, when), a green
      "Approved · project CODE "name" was created" or a red Rejected / Lost box with who / when, a
      summary (client [links to the counterparty for admins] or initiator, event date, deadline + "N
      days left" / overdue, guests, budget [manager+], responsible; six cells in a row on the page),
      Description and Details (Request / Event / Registration: registrar, registration date, sent for
      review, project), pencil = Edit for open requests. History is the shared drawer
      `shared/history-drawer/` (moved from `features/projects/` on 2026-12-29 for Counterparties; inputs `money`,
      `createActions`, `actionLabels`, optional `sourceLabels` [badge + longer subtitle] and `width`; old values are
      struck through; the project page still has its own copy, worth switching).
      Approve opens the pre-filled New project form; after saving, the user **stays on the request**
      (R4): the panel shows the green Approved box and the row moves to the Approved group.
    - **Not built yet**: Export, dragging rows between groups.
  - **Project page** (P3–P3c, 2026-12-10, `project-view/`, `/projects/projects/:id`): breadcrumb, name,
    status badge (menu for those who may edit, version-checked like the list), "code · type · Created
    date", a history button and Edit. Tabs Overview / Tasks / Timeline / Budget / Files. *Overview*: "Time
    left" (days to the event date, else the end date; "N days ago" once past), Description, and on the
    right *Details* (pencil = Edit; Request = the request it was made from, see Requests) and *Team*: the manager, the
    assistant managers and **team members** (`project_members`, `project-member.entity.ts`: employee +
    a role typed per project, e.g. Designer, with suggestions from the company's used roles in
    `options.memberRoles`; the user's choice over the HR position). "+" / "×" for whoever may edit the
    project (`POST /projects/projects/:id/members`, `DELETE .../members/:memberId`); the pool is
    `options.team` (2026-12-14): active people **in the Projects module (any role, or none) or in no
    module at all**, so a Store cashier only appears once the system admin ticks Projects for them
    (`ProjectsService.teamPool`, also enforced on add); the initiator list (`options.employees`) still
    offers every active employee. Someone already manager / assistant / member is refused; members are deleted with the employee (`ON DELETE
    CASCADE`, unlike managers and initiators). *Tasks*: a Table / Board switch (remembered,
    `projects:tasksView`) over the project's **tasks**, grouped in **task stages** in the table (both
    below). *Timeline*: the same tasks as a Gantt chart (see Tasks → Timeline).
  - **Task stages** (`project_task_stages`, `project-task-stage.entity.ts`, `TaskStagesService` in
    `projects/projects/task-stages.service.ts`, migration `ProjectTaskStages`; frontend
    `features/projects/projects/task-stages/`). **Completely separate from project stages** (the Timeline
    ones made from templates; the user's decision, 2026-12-17): templates don't create them, and neither
    list knows the other. A stage always has a start and an end. Start: a date, or **after an earlier
    stage** (`after_stage_id` + `after_days` 0–365: start = that stage's end + N days; only a stage above
    it, no FK, cleared in code). End: a date, or a **duration** (`duration_days` 1–365, **counting the
    start day**: 2 days from 27.12 = 27–28, the user's choice following the mockup's example).
    **Gentle shifting** (`pushDependents`): when a stage is saved, every later stage that follows it
    (chained) moves **only if** the rule would put its start later than it is now, and then exactly to
    the rule date; an end by duration is recomputed, an end by date moves by the same days; never moves
    earlier. Saving a stage itself recomputes its own start from its rule exactly (the form shows it). No
    question asked; the toast says how many dependent stages moved; the History entry lists every moved
    stage (field `taskStage`). A start later than its rule shows "No earlier than N days after …". Rows:
    grip (drag to reorder, `PUT .../task-stages/order` with every id; a stage can't move above the stage
    it follows), open / close arrow ("No tasks in this stage yet"), name (opens the form), dates with the
    rule under them and a ⚠ + tooltip when outside the project dates (a warning, saving isn't blocked),
    ⋯ Edit / Delete, "+ Add stage" and "+ Stage". Delete warns which stages depend on it; their rule is
    removed, dates stay. Endpoints `POST|PATCH|DELETE /projects/projects/:id/task-stages[/:stageId]`,
    same access as the project (manager on his projects / admins edit; viewers ["Director" in the
    mockup], team members and others read-only, the form opens with only Close). Audit
    `project.task_stage_add|update|remove|order`. Status, progress
    and red "overdue" come from the stage's tasks (see Tasks). Covered by the cross-company test. Budget and Files say "Coming soon".
  - **Tasks** (mockups D1–D9, 2026-12-18; backend `projects/tasks/`, API
    `/projects/projects/:projectId/tasks` + `/projects/my-tasks`, migration `ProjectTasks`; tables
    `project_tasks`, `project_task_assignees`, `project_subtasks`, `project_task_dependencies`,
    `project_task_comments`; frontend `features/projects/projects/tasks/` + `shared/my-tasks/`).
    - **Fields**: name (the only required one), status `todo` / `in_progress` / `completed` /
      `cancelled`, optional priority, start, due date (≥ start), stage, description, any number of
      assignees. Subtask: name, done, one assignee, due date, priority. Assignees come from the project's
      people (manager, assistants, team members; active). Someone who leaves the project is taken off its
      unfinished tasks (`former-team.ts`).
    - **Rights** (`TasksService`): whoever may edit the project does everything. There is **no new role**
      for a "team member" (the user's decision): it is anyone with a login who is on the project's team. An
      assignee changes the status of their tasks and ticks their subtasks; every team member comments;
      viewers outside the team only read. Own comments can be edited / deleted, admins delete any.
      `@mention` is only highlighted: nobody is notified.
    - **Dependencies** ("Waits for" / "Blocks"; circles refused). `task-shift.ts`: when a task would begin
      before the due date of one it waits for, it moves to that date (chained, only later, same length).
      Completed / cancelled tasks never move and don't hold others. Completing a task that waits for
      unfinished ones asks first (a question in the browser, not an API rule).
    - **Every write locks the project row** (`FOR UPDATE`) and returns the whole board (`TaskBoard`), which
      the component-provided `TaskStore` swaps in.
    - **Stage status is computed**: nothing started = Planned, all done = Completed, else In progress;
      cancelled tasks aren't counted. Deleting a stage asks where its tasks go
      (`DELETE .../task-stages/:id?moveToStageId=`, none = No stage). Moving a stage doesn't move its
      tasks; dates outside the stage / project show ⚠.
    - **UI**: cells are edited in place (`task-field/`); clicking a name edits it, so editors open a task
      with the panel icon beside the name, read-only people by clicking the row. Rows sort by due date;
      dragging a row changes its stage, a board card its status. Panel (`?task=<id>`), full page
      `/projects/projects/:id/tasks/:taskId`, history drawer. **My tasks** in the top bar (everyone with
      Projects) lists the person's open tasks in unfinished projects; the week ends on Sunday.
    - Audit: `project_task.*` (entity = the task), `project.task_delete` (entity = the project).
    - **Versions** (2026-12-28, migration `TaskVersions`): `project_tasks.version` and `project_task_stages.version`
      go up by one on every change (shifted dependents too). The Tasks tab and the Timeline send the version they
      loaded (`TaskStore.patch` reads it when the queued request leaves; the store sends one write at a time), and a
      different one is 409 `TASK_CHANGED` / `STAGE_CHANGED`: an info toast "The record was changed by another user.
      The tasks (timeline) were updated" and a reload; a 404 says "The task was deleted". Without `version` a
      PATCH isn't checked. A stage PATCH also refuses when any other stage changed since it was read.
    - **Completed / cancelled project = read-only tasks** (the user's decision): every write to its tasks,
      subtasks, links, task stages and restore is 409 "The project is completed or cancelled, so its tasks and
      stages can't be changed" (assignees too), the board says `canEdit: false, closed: true`, and both tabs show
      that sentence. **Comments stay allowed.** Reopening the project makes it editable again.
    - **A task can't start before an open task it waits for is due** (2026-12-28, `checkPredecessors`, only when
      the dates change, for open tasks; 400 "The task can't start before X is due (date)"). Older data that breaks
      it isn't touched until its dates change.
    - **Restore** (`POST .../tasks/restore` `{tasks, subtasks, stages}`, editors only): sets the given dates back
      exactly, after checking each task / stage version, and **shifts nothing**; audited as "Undid a date change
      …". Only the Timeline's Undo uses it.
    - **Timeline** (G1–G13, 2026-12-28; `tasks/task-timeline/` + `tasks/timeline-table/`, shown by `app-tasks-tab`
      with `[timeline]="true"`, so filters, panel, dialogs and store are shared with the Tasks tab). Left: a
      display-only table (stage rows with done / total, tasks, subtasks when expanded, "+ Add task", No stage,
      Cancelled collapsed); right: the chart, Day / Week / Month (`projects:timelineScale`), dashed lines for
      project start / end / event, red Today line, bars coloured by status, red outline when overdue, ⚠ / ⧗,
      elbow arrows for task links and "after stage" rules, names hidden in Month (tooltip). It opens at today, or at
      the project start with a yellow note when today is outside the project (no Today line then). Editors drag
      (pointer events, saved on release, Esc cancels): the bar's middle moves start and due, the edges one of them,
      a subtask box its due date, a stage bar the whole stage (an "after stage" rule gets new days, never before
      the previous stage's end; its tasks stay), the dot at a bar's end onto another task adds "that task waits for
      this one" (would-be circles and existing links are dimmed), and a dateless row takes a click / drag for its
      dates. A task never goes before the due date of an open task it waits for. Right-click on a task arrow →
      Delete link. Every change shows a toast with **Undo** (restore, or re-adding / removing the link); a
      failure puts the bar back with a red toast. Team members and viewers only read; clicking opens the panel.
      Empty project and empty filter have their own messages. Undo is on the Timeline only (the user's choice).
    - **Not built**: row checkboxes + bulk actions (no mockup), notifications (the bell), global search, the
      Timeline top bar's search / bell.
  - **Change history** (P3c): a drawer from the right (overlay; closes with ×, a click outside or Esc),
    `GET /projects/projects/:id/history` (viewers too). `audit_log.changes` (jsonb, migration
    `ProjectCard`) holds `{ field, from, to }` lines: `update` diffs a display snapshot of the project
    (names, English labels for status / priority, ISO dates) before and after and records one entry
    (`project.status` when only the status changed, else `project.update`; nothing when nothing
    changed); team changes are `project.member_add` / `member_remove` with field `team`. The drawer shows
    "Field: old → new" (labels, enum values and dates translated / formatted in the browser), "Record: —
    → Created" for `project.create`; the subtitle is "<name> · what, who, when". No source badge (removed
    2026-12-14 per the P3c remark; requests' drawer too), though `audit_log.source` is still recorded. Entries before 2026-12-10 have no
    lines ("Record: Changed"). The counterparty History uses the shared drawer since 2026-12-29.
  - The **counterparty page** (Projects variant) now uses real projects (P5, 2026-12-10): the Projects
    tab (count in the tab) lists the client's projects (internal ones never: they have no client), with
    Code (links to the project page), Project name, Type, Role in the project ("Client"), Event date,
    Project manager, Status and **Estimated budget** (only for manager and up; was an "Amount —"
    placeholder until 2026-12-11),
    and **"+ Project"** (Projects admins only) for an active counterparty, which opens `/projects/projects?client=<id>`: the
    list's `client` input opens New project with that client picked (the form's `startClientId`), then
    drops the query param. The client's projects (`GET /projects/projects?clientId=`, through `CounterpartyService.projects` and a
    minimal `CounterpartyProject` type; people without the Projects module see a note), and the
    Projects stat card and Projects summary show counts and the next deadline. A counterparty that is
    the client on projects can't be deleted or stop being a client; an HR person who is a project's
    manager, assistant manager or initiator can't be removed (raw query in `EmployeesService.remove`, so HR doesn't import Projects). Covered by
    the cross-company test.

The UI is in English. The user sometimes gives requirements in Georgian (e.g. საწყობი = Warehouse,
გასაყიდი საწყობი = Sales warehouse, ერთეული = Unit, ცალი = pcs, პირადი ნომერი = Personal ID
number, გაფორმების თარიღი = Hire date,
პოზიცია = Position, განთავისუფლების თარიღი = End date).

## Accounts, roles and access

Read this before adding any module, endpoint or page.

- **Companies** (`companies` table) own all data. `modules` lists what the superuser sold
  (`wms`/`store`/`restaurant`; **HR and RS are always included** and never stored in `modules`).
- **Superuser area = the customer / billing side** (2026-10-22, `superadmin/companies/`, frontend
  `features/superadmin/companies/`: list `companies-page/`, full-page form `company-form/` at
  `/superadmin/companies/new` and `/:id/edit`, company page `company-view/` at `/:id`). A company
  has: name in the app (unique), legal name, legal form (`llc` შპს / `jsc` სს /
  `individual_entrepreneur` ი/მ / `other`), identification code (9 digits, 11 for an individual
  entrepreneur; unique), VAT payer, legal address, the system admin's email + phone (the contact),
  **a monthly price per bought module** (`module_prices` jsonb, ₾, HR free; the user's choice),
  subscription start, optional free trial end, notes, and **status** `active` / `suspended` /
  `cancelled`. Every field of the form except notes and the trial is required.
  Companies created before 2026-10-22 had them empty; on this laptop Demo Company and Risk Test A / B
  were filled with made-up details and ₾0 prices on 2026-12-09 (other databases: fill them in Edit). **Payments are recorded by hand** (`company_payments`: paid on,
  amount, method bank transfer / cash / card / other, the period it covers, reference, note, who
  recorded it; deletable for mistakes); no online payments. `billing.ts` computes, never stores:
  paid until = the latest covered day, next due = the day after the paid period or trial (or the
  start), and a state trial / not started / paid / due soon (≤ 7 days) / overdue / no charge /
  suspended / cancelled. **Overdue only warns; the superuser suspends by hand** (the user's choice).
  A suspended or cancelled company's users can't log in (clear message) and their open sessions
  get 401 (`AuthService.toAuthUser`); its data is kept, Reactivate restores access. Every change,
  status change and payment goes to the audit log.
- **Platform admins** (2026-11-10): the superuser is **not** in `users` but in its own table
  `platform_admins` (`auth/platform-admin.entity.ts`: username, password hash, display name,
  language; no `company_id`, so no RLS), and `users.company_id` is **required**: every user belongs
  to a company. `/auth/superadmin-login` looks only in `platform_admins`, `/auth/login` only in
  `users`. Tokens carry their kind (`signToken(id, 'user' | 'platform')` in `auth/token.ts`; old
  tokens without a kind count as company users), so a company user's id can never be read as an
  admin's. In code a platform admin is still an `AuthUser` with role `superuser`. Startup creates one
  if the table is empty, and when `SUPERUSER_PASSWORD` is set and differs from the stored one it
  **changes the password** (before 2026-11-10 the variable only worked the first time). The
  migration moved the existing superuser across with the same id and password.
- **Roles** (`auth/user-role.enum.ts`): `superuser` (a platform admin, see above; no company; own area), `system_admin` (whole
  company: HR + every bought module), `module_admin` (one module + HR limited to that module's people),
  `manager`, `cashier` and `viewer` (never HR except Store / WMS managers; `viewer` is Projects-only and read-only). Everyone, the system admin included, is an
  `Employee` + a `User` (login) linked by `users.employee_id`. Employees without a login are normal
  (people without a role). The system admin's employee row (`employees.is_system_admin`) is created
  with the company (migration `SystemAdminBecomesEmployee` linked the older ones); it exists so he can own
  register shifts, and HR hides it (not listed, 404 on open / change / delete, not counted).
- **Modules and roles per person** (2026-12-14, the user's decision, "aim for a big company"; migration
  `EmployeeModules`, which is also in `runDataMigrations`): `employee_modules` (`EmployeeModule`,
  composite key `(employee_id, module)` + `company_id`, composite FK to the employee, RLS) holds one row
  per module a person works in, with a **role per module** (enum `employee_role`: admin / manager /
  cashier / viewer, or null = member only: listed in that module, e.g. for project teams, no access).
  `employees.role` / `employees.module` and `users.role` / `users.module` were **dropped**: a `User` is
  only the login, roles come from the memberships (`AuthService.toAuthUser` → `AuthUser.roles`, a map
  module → `UserRole`, only modules the company still has). `AuthUser.role` / `module` are the
  **role in the module of the current request**: the guard reads the controller's `@Access(...)` and
  `inModule(user, module)` (`auth/access.ts`) gives a copy with that module's role, so every service's
  `actor.role` / `isAtLeast(actor, ...)` / `@Roles` keeps working per module (a Store cashier who is a
  Projects manager is a cashier in Store and a manager in Projects). HR: the highest admin role, else
  a Store / WMS manager role; RS / Counterparties: any module admin role (Counterparties: else any manager role); no `@Access`: the **primary**
  role (highest rank, also used for the login name and the landing page). The session sends `roles`;
  the frontend mirrors it: `AuthService.sessionUser()` is the whole session, `user()` is
  `inModule(session, module of the current URL)` (set at `GuardsCheckStart`), `accessGuard` checks the
  target module, and anything about **another** module must ask `inModule(user, 'wms' | ...)` (the
  sidebar's per-module checks, counterparty and RS pages do). Only the **system admin** changes
  memberships (`PUT /hr/employees/:id/modules`, the "Modules and roles" pop-up: tick modules, a role
  each, stores / warehouses for Store / WMS; giving the first role issues the login at once, removing
  the last deletes it). It refuses dropping the WMS / Store manager role while the person manages
  warehouses / stores, the Store role while their register is open, and the Projects admin / manager
  role while they run projects / requests (manager, assistant, responsible). Others add people only
  to their own modules (a module picker appears when they run HR for several). HR shows a non-system
  admin only the memberships in their own modules (`alsoElsewhere` / `roleElsewhere` flags); a person
  with a role in another module can only be changed by the system admin, and one with any other
  module can't be removed by them. Removing a module from the company drops only that role: a person
  with another role keeps logging in.
- **Role hierarchy** (2026-12-03, the user's decision; it overrides older notes in this file that say
  "read-only for the system admin", "WMS / Store admin only", "managers only", "can't sell"):
  `viewer < cashier < manager < module_admin < system_admin`. Each role can do everything the roles below it can,
  in its own module (the system admin in every bought module): the system admin and module admins open
  registers, sell, return, cover shortages, create WMS documents, etc. Written in one place,
  `auth/user-role.enum.ts`: `atLeast(role)` for `@Roles(...atLeast(UserRole.MANAGER))`, `isAtLeast(actor,
  role)` in services, `ADMIN_ROLES` = `atLeast(MODULE_ADMIN)`; the frontend mirrors it in
  `core/auth/access.ts`. Store uses `managesStore(actor, store)` (`store-scope.ts`: an admin manages every
  store, a manager his own) and admins "work in" every store. Ownership rules stay: "my open register"
  is still per person. Still system admin only: the audit log and the RS connection. Gap: nobody can reset
  the system admin's register PIN (it needs the current one).
- **Who adds whom**: the superuser creates a company (and its system admin's login) in the superuser
  area. Everyone who has HR can add people **without a role** (no app access). Each role gives only roles
  **below its own** and changes only people below its own role, per module (`assertRoleFits` /
  `assertCanChange` by rank): the system admin gives module admin, manager, cashier (any bought module;
  his role-less people may have a module or none); a module admin gives manager or cashier (Store only)
  in his own module; a Store manager gives cashier; a WMS manager no role. Nobody gives `system_admin`.
  Workplaces: a manager must tick his own stores / warehouses; an admin may tick any of the company's
  (required for a cashier). A manager's HR page shows, and lets him remove / reset the login of, only the
  people of his stores / warehouses.
  Logins: username + one-time password, stored only as a scrypt hash ("Reset password" gets a new
  one). No emails yet: credentials are shown on screen. Manager-scoped HR knows about the Store and
  Warehouse entities (`store_employees`, `warehouse_employees`), a deliberate exception to module
  independence. Personal fields change through Edit on the row; modules and roles through the system
  admin's Modules and roles pop-up.
- **Scoping rules, enforced in the backend** (the frontend only hides things):
  - `auth/auth.guard.ts` is a global guard. Controllers declare `@Access('hr' | 'rs' | 'counterparties' | 'wms' | 'store' |
    'restaurant')` (company must have bought the module and the user must work in it, see
    `auth/access.ts`) and optionally `@Roles(...)` (class or method). `@Public()` skips login.
    `@CurrentUser() user: AuthUser` gives the logged-in user.
  - **Every table that belongs to a company extends `TenantEntity`** (`companies/tenant.entity.ts`,
    adds `company_id`, cascade delete) and **every query must filter by `user.companyId`**. Unique
    constraints are per company (`@Unique(['companyId', 'code'])`). Never accept a company id from the
    client. Services take the `AuthUser` as their first argument.
  - Row-level scoping by role: managers see only warehouses/stores where they are the manager;
    cashiers only their own register sessions (see the services for the pattern). Watch out when
    spreading a scope into `where: { ...scope, id }`: a key present in both (like `id`) is overwritten
    and the scope silently disappears (this was a real bug in manager HR; check membership explicitly).
  - API responses must not leak other people's HR data (managers come back as id + name only).
  - **Row-Level Security** (`database/`) is a second layer under those filters: even a query that
    forgets `companyId` only returns the current company's rows, and writing a row for another company
    fails. **Keep filtering by `companyId` anyway.** Every table with a `company_id` column (24) has RLS
    on and the policy `company_isolation`: a row is visible when `company_id` = the setting
    `app.company_id`, or when `app.all_companies` = `on`. `main.ts` wraps every request in an
    `AsyncLocalStorage` scope (`tenant-scope.ts`, starts as "no company"), the global guard calls
    `scopeTo(user)` (company user → his company, superuser → all), and `installTenantSetting()`
    (`row-level-security.ts`) patches TypeORM's `PostgresQueryRunner.query` to run `set_config(...)` on
    the connection before a query whenever its last setting differs (forgotten after a rollback). Code
    that must look across companies uses `acrossCompanies(() => ...)`: login / token lookup in
    `AuthService`, the superuser bootstrap, `freeUsername`; a new use needs a real reason.
    **The app always runs as the limited role** `webapp_app`, never as the owner: at startup
    `migrateDatabase` (see Database → Migrations) and then `prepareDatabase` connect as the owner
    (`DB_USERNAME`): run the pending migrations, create the role if it is missing and sets its password, (re)creates the policies, grants row rights, disconnects. A new
    tenant table is covered automatically at the next startup. **Only the owner login is configured,
    everywhere** (laptops, CI, Kubernetes): the role's password is an HMAC of `DB_PASSWORD`
    (`deriveAppPassword`), held only in memory and set again at every startup, so changing the owner
    password just works. `DB_APP_USERNAME` / `DB_APP_PASSWORD` are optional overrides. Roles belong to
    the whole PostgreSQL server: pointing a second app or a test at the same server with a different
    owner password changes the role's password under the first one, so test on a separate server or
    with another `DB_APP_USERNAME`. The app refuses an app role equal to the owner and an existing
    role that is a superuser or has BYPASSRLS.
    `data:export` / `data:import` connect as the owner (`DB_CONNECT_AS_OWNER`, which the running app
    refuses). **Not covered**: `companies` only (it has no `company_id`, being the tenant itself). RLS
    protects against bugs in the app, not against someone who can run their own SQL as `webapp_app`
    (they can call `set_config`).
  - **Composite foreign keys** (2026-11-04): RLS doesn't check foreign keys, so `warehouse_employees`,
    `store_employees`, `sales` and `sale_lines` point at their parents by `(company_id, id)`, and the
    database refuses a link across companies. The link tables are real entities now
    (`WarehouseEmployee`, `StoreEmployee`), not `@ManyToMany`: a generated join table can't have a
    `company_id`, so **don't use `@ManyToMany` for company data**. The pattern for a new child table:
    extend `TenantEntity`, add `@Unique(['companyId', 'id'])` to the parent, and use `@JoinColumn([{
    name: 'company_id', referencedColumnName: 'companyId' }, { name: '<parent>_id',
    referencedColumnName: 'id' }])`. `database/company-id-backfill.ts` (`addMissingCompanyIds`) fills
    the new column on these four tables in databases created before this; it runs only when an old
    database is adopted (see Database → Migrations) and goes away with that code.
- **Audit log** (`audit/`): `AuditService.record(user, 'thing.action', 'summary')` for every state-changing
  action. Shown to the superuser (all) and the system admin (own company; HR → Audit log).
- **Auth is a local-development stand-in**: signed tokens are hand-rolled in `auth/token.ts`
  (`AUTH_SECRET` env, 12h), there is no email/invite flow, and the superuser is auto-created on startup
  in `platform_admins` (`superuser` / `superuser`, override with `SUPERUSER_USERNAME` /
  `SUPERUSER_PASSWORD` in `.env`; a changed `SUPERUSER_PASSWORD` is applied at the next startup).
  Replace with a proper provider (and real invite emails) before anything is shared or deployed.
- **Selling a module later**: the superuser ticks it (with a price) in the company's Edit form. The
  backend reads the company's modules on every request, and the company shell re-reads the session
  (`AuthService.refresh` → `GET /auth/me`) at start, every 30 s and when the window gets focus, so a
  bought module appears in the sidebar without logging out; a removed one disappears and its page
  sends the user to their landing page. **Removing a module** closes the logins of everyone whose only role is in it
  (module admin, manager, cashier, viewer; `AuthService.removedModule`; people with a role in another module just lose that one): login is refused with "<company> no
  longer has the <module> module, so you can't log in. Please contact your system admin." and open
  sessions get 401 at their next request. Their HR rows and data stay; selling the module again
  opens the logins again. The system admin only loses the module's pages. Unticking WMS in the
  company form asks before it also unticks Store (Store requires WMS). Status changes (Suspend / Cancel / Reactivate) don't check
  module prices (`checkProfile` checks them only when modules or prices are sent), because older
  companies like Demo Company have none.
- **Sidebar** (`layout/shell/`): modules start **collapsed** (2026-12-14, the user's request); a click
  opens one, and the module of the current page opens by itself on load / navigation (`expandedByPath`).
- **Frontend**: `core/auth/` (session in localStorage, interceptor adds the token and logs out on 401,
  guards, `access.ts` mirrors the backend rules for what to show). `/login` for company users,
  `/superadmin/login` + `/superadmin/*` (own dark layout, `layout/superadmin-shell/`) for the
  superuser; each login page rejects the other kind of account. The sidebar shows only the modules and
  pages the current user may use; route guards (`accessGuard`) protect the URLs.
- **Sample data**: `seed.ts` was **deleted**, so `npm run seed` no longer works (the script is still
  in `package.json` but points at a non-existent file — ignore or remove it). To get sample data now,
  use the superuser area to create a company by hand, or restore data with `npm run data:import` from
  a snapshot. **Demo Company** holds the sample data (filled 2026-10-15 through the API, following
  the role hierarchy): ~37 people, 6 warehouses, 42 products with stock, 4 stores, 8 cashiers (its 36
  old toy sales and register sessions are deleted by the `StoreCashRegisterPos` migration, and its stores
  need a sales warehouse before their registers can open). On 2026-10-15 it was grown to 68 warehouses and 342 products
  (generated names, barcodes 48699…) so pagination, search and filters can be tried out. Only 5 are
  main (WH-MAIN-01..05: Tbilisi, Rustavi, Batumi, Kutaisi, Gori); the rest are sales warehouses. The new logins are in `demo company logins.txt` in the repo root;
  the older Demo Company logins (system admin, Giorgi = WMS admin, Levan = WMS manager) weren't
  changed. Apple no longer exists.
- **Projects sample data on the home laptop** (2026-12-12): in the company **Demo** (system admin
  `admin.demo`; **not** "Demo Company"), made through the API as the system admin, following the role
  hierarchy; no code or migration changed. **The database is not in git, so a push / pull does not carry
  it.** Contents: *5 people* (module Projects, personal IDs 01401000101–105, emails
  `<first>.<last>@demo-projects.test`): Nino Beridze (module admin, Head of Projects), Giorgi Kapanadze,
  Mariam Lomidze and Davit Chkheidze (managers), Ana Tsiklauri (viewer, Accountant); logins
  `projects-admin.demo.7892`, `projects-manager.demo.6656` / `.2464` / `.9050`, `projects-viewer.demo.2038`
  (passwords were shown once; HR → Reset password gives new ones). *8 clients*: TBC Bank 204854595, Silk
  Road Group 204900123, Wissol Group 204550391, Gudauri Resort LLC 405112233, Tbilisi City Hall
  202222333, Nutsa Gelashvili 01001055512 and Lasha & Eka Wedding 01001077788 (individuals), Caucasus
  Sound & Light 405998877 (client **and** supplier). *The default reasons* (3 rejection, 3 loss), created
  by the first read. *9 requests* REQ-2026-001…009: draft 1, under review 4, to clarify 1, rejected 1, lost
  1 (with reasons and comments), approved 1 (REQ-004, whose project is PRJ-001). *12 projects*
  PRJ-2026-001…012: planned 5, in progress 3, completed 3, cancelled 1 (with a reason); PRJ-010 is
  internal (initiator Nino); managers Giorgi / Mariam / Davit; assistants on 001, 002, 003 and 011; team
  members on 003 (Nino, Ana), 004 (Mariam) and 011 (Ana); estimated budgets on all. List the rest with
  `select code, name, status from projects` / `project_requests`. **The office laptop is different**: its
  company is Demo Company, with its own Projects data (28 projects from 2026-12-10 / 11; on 2026-12-14 grown through the API to
  9 Projects people incl. managers Giorgi Beridze / Salome Abashidze, viewer Tornike Kvaratskhelia and
  two role-less team members, 13 clients, requests REQ-2026-001…011 in every status [001 approved →
  PRJ-2026-029] and projects up to PRJ-2026-035 with assistants and team members) and logins in
  `admin democompany den2d8dw2n.txt`. To get this data there, pick one on purpose: (a) leave that
  database alone and treat this as a separate copy; (b) `data:export` here and `data:import -- --yes`
  there (same rows, ids and password hashes, but it **replaces everything** on that laptop, and the audit
  log isn't exported); (c) re-create it through the API in the order used here: HR people
  (`POST /hr/employees`, then `POST /hr/employees/:id/credentials` for the logins) → clients
  (`POST /counterparties`) → `GET /projects/reasons` → requests (as each manager; the admin moves
  them to clarifying / rejected / lost with `PATCH`) → projects (`POST /projects/projects`; the approved
  one with `requestId`) → team members (`POST /projects/projects/:id/members`). The throwaway scripts
  lived in the session scratchpad and were **not** saved in the repo.

## Tenant isolation: what is left

Row-Level Security is in place (see Scoping rules; finished 2026-11-03 after the user studied the
companyId-only version and an optional RLS version). Remaining risks and next steps:
- **Ids sent by the client**: foreign keys don't look at the company, and they ignore RLS, so a row
  could point at another company's row. Every service still has to check each id
  (`assertCategoryUsable`, `assertSupplierUsable`, `checkWarehouse`, ...). Composite keys
  `(company_id, id)` make the database refuse it, but only the link tables, sales and product groups have them so
  far; the other tables (products → categories, receipts → warehouses, ...) still rely on those checks.
- **Cross-company test** (2026-11-06): `backend/test/tenant-isolation.e2e-spec.ts`, `npm run
  test:e2e`. It creates its own database `webapp_e2e_<random>` and limited role on the server in
  `.env` (never touches `webapp1` or `webapp_app`), starts the compiled backend on a free port,
  builds companies A and B through the API (superuser → system admin → WMS admin → category,
  supplier, warehouse, product, receipt), then checks that A's users can't list, open, change,
  delete, issue logins for, or link to B's rows, and that the app role sees no rows without a
  company setting, only A's with it, and can't write B's rows; plus the composite foreign key. It
  drops the database and role afterwards. Shown to catch a permissive RLS policy and a missing
  `companyId` filter (once RLS is also off). CI runs it in its own job (`tenant-isolation`) before
  the image build, so a failure blocks the deploy. Covers HR, Counterparties, WMS (including groups), Projects (2026-12-10, incl. initiators, assistant managers, team members and history; requests and reasons 2026-12-11; project types, templates, teams and stages 2026-12-16; task stages 2026-12-17; tasks, subtasks, dependencies and comments 2026-12-18; task restore 2026-12-28; counterparty categories, expense categories and document types 2026-12-29) and Store (stores, registers, sales, returns; 2026-11-18; expenses, their catalogue and transactions, 2026-11-24) so far: add
  RS when touching it. It also guards the patch on TypeORM's
  internal `PostgresQueryRunner` against upgrades.

**Test data** (created 2026-10-30 through the API on the first laptop's database, so it exists only
there unless that database is exported and imported): *Risk Test A* (WMS: 2 WMS admins, 3 managers,
5 warehouses, 12 products, receipts and transfers in every state) and *Risk Test B*, a smaller
neighbour with obviously "secret" names. Logins are in `risk test logins.txt` in the repo root. These
are deliberate exceptions to "clean up throwaway companies".

## Excel import / export

Used by WMS Warehouses and Products (2026-10-21) and Counterparties (2026-11-09); reuse it for any future import (receipts, stock
count, ...). **.xlsx only** (`exceljs` on the backend; nothing Excel-related in the frontend bundle).
- Endpoints per page: `GET <page>/export`, `GET <page>/import/template`, `POST <page>/import/check`
  and `POST <page>/import` (multipart field `file`, `XLSX_UPLOAD` = 5 MB, at most 1000 rows). Declare
  `export` / `import/...` before `:id` in the controller.
- `common/xlsx.ts`: `readImportFile` (file-level checks, finds the sheet by name or takes the first,
  matches headers by name or alias in any order, `*` ignored, unknown columns are a warning, columns
  that the page's own export adds are ignored silently, empty rows skipped), `rowIssues` (error /
  warning for a row + column), `addTemplateSheet` (styled header, Text columns, dropdowns),
  `addTableSheet`, `addInstructionsSheet`, `workbookBuffer`. Choices are matched case-insensitively;
  templates and exports use the UI labels (Sales, For sale, Not active, ...); imports also accept the
  raw values and Georgian words.
- The report (`ImportReport`): file name, row counts, errors and warnings (Excel row, column, value,
  message), a preview of the valid rows and `imported` (code/barcode + name, set after a real
  import). **All or nothing**: `check` never writes; `import` re-checks and writes only when there
  are no errors at all, in one transaction (`createMany` in the page's service). **Create only**: a
  name / barcode that already exists is an error (no updating through a file yet). An exported file
  can be re-imported (e.g. into another company) because the extra columns are ignored.
- Frontend: `shared/xlsx-import/` (`<app-xlsx-import [source] [columns] [noun] description
  templateName exampleName codeLabel hint (imported) (closed)>`) with the service's `importSource`
  (`example()` optional: the "Download example" button shows only when it and `exampleName` are
  given; `hint` is an optional small line under the buttons, e.g. "fill the code as text"). Choosing a
  file doesn't check it. Since 2026-11-14 the window follows the Counterparties mockup (for **every**
  import page, the user asked for it on that page): description in a dashed box, "Template and file"
  with coloured pill steps (blue Download template, orange Download example, green Choose file, an
  arrow, purple **Check file**, disabled until a file is chosen), the file name (or "No file chosen
  yet") in a box, and only **Cancel** and **Confirm import** (disabled until usable) at the bottom
  right; `saveFile` there
  downloads a blob (exports are named `<page>-YYYY-MM-DD.xlsx`). Exports contain everything the user
  may see, **not** the current search / filters.

## Languages (English / Georgian / Russian)

Added 2026-10-23 (Russian the same day). The ENG / ქარ / РУС switch (`shared/language-switch/`) sits in the sidebar footer, the
superuser top bar and both login pages. It changes the language instantly and is remembered per
account (`users.language`, `PATCH /auth/language`, applied at login; the login pages remember it per
browser in localStorage). **English text is the key**: there are no message ids.
- Frontend: `core/i18n/` holds `I18nService` (`language` signal, `t(text, params)`, `confirm(text,
  params)`), the impure `t` pipe, `ka.ts` (English → Georgian) and `ru.ts` (English → Russian). The two dictionaries are **loaded on demand** (2026-12-17, dynamic `import()` in
  `I18nService.load`; `provideAppInitializer` in `app.config.ts` waits for the saved language before the app
  shows, so there's no English flash): together they had pushed the initial bundle past the 1 MB budget and
  failed the production build in CI. Never import `KA` / `RU` statically anywhere. Templates write
  `{{ 'Add product' | t }}`, `[placeholder]="'e.g. Vake' | t"`, and values with placeholders:
  `{{ '{p0} of {p1} products' | t: { p0: shown, p1: total } }}`. Label maps (`*_LABELS`), messages
  and backend errors are shown through `| t` too; TS code uses `this.i18n.t(...)` and
  `this.i18n.confirm(...)` instead of `confirm(...)`. A missing key just shows the English. **Every
  new UI text needs its line in both `core/i18n/ka.ts` and `core/i18n/ru.ts`.** Dates use numeric formats
  (`dd.MM.yyyy`), because Angular's month names would stay English.
- The frontend sends `Accept-Language: en|ka|ru` on every request (`auth.interceptor.ts`).
- Backend: `common/i18n/` — `ka.ts` / `ru.ts` (exact messages and patterns like
  `Not enough {name} in {code}: {quantity} {unit} available`; captured values are translated too,
  e.g. `pcs`), `translate.ts` (`translate`, `languageOf`, the `@Lang()` parameter decorator),
  `translate.filter.ts` (global: translates every `HttpException` message, class-validator ones
  included, with field names like `firstName`) and `translate.interceptor.ts` (global: translates
  import reports' messages and column names). Services keep throwing English. **A new backend
  message needs its line in both `common/i18n/ka.ts` and `common/i18n/ru.ts`.**
- Excel: templates and exports are written in the user's language: `workbookBuffer(workbook,
  language)` translates sheet names, header rows, the Instructions sheet, dropdown lists, their
  error texts and the data cells of columns marked `translated: true` (Type, Status, Unit, ...;
  never names). Imports accept all three languages: sheet names, headers (`headerKeys`) and choices
  (`choiceKeys`) match the English, Georgian or Russian label.
- **Not translated, by the user's choice**: saved texts (audit log summaries) and data the users typed.

## Verifying changes and known gaps

- The only automated test is the cross-company test (see Tenant isolation). Other access rules were verified with throwaway scripts: create a
  temporary company through the superuser API (`superuser`/`superuser`), build the people you need
  by following the hierarchy, call the API as each role, then delete the company. Never use the
  seeded or real test companies (Apple, Demo Company) for that, and clean up anything you add.
  For UI checks, headless Chrome through the DevTools protocol worked well.
- Not built yet: voiding a sale (a
  wrong scan is undone by a manager's return), real invites / email / auth,
  per-store or per-warehouse editing of members from the admin pages, the empty shells (all Restaurant
  pages), and write-offs / stock counts (see WMS stock → Roadmap). POS: no
  discounts, customers, split payments, receipt printing or fiscal / RS (left out on purpose for now).

## Working state and conventions to know

- **Forms:** the Add employee modal and the create-company modal use **reactive forms** with the
  `notBlank` validator and an error-message table; other pages still use template-driven `ngModel`
  with signals (the user is practising the switch). `FormsModule` stays in a component's imports as
  long as any `[(ngModel)]` remains in its template.
- **The user's editor reformats files on save (Prettier)**, so diffs often contain whitespace-only
  line-wrapping changes. Judge changes by behaviour, not by diff size.
- **The user is learning** Angular and NestJS (comes from React) and often asks "how does this
  actually work" questions. Answer with the real mechanism and point at the real files; verify
  against the code or the database instead of describing from memory. They also asked to be told
  when something they want looks like a mistake (see memory notes).

## Structure

Module = folder, submodule = subfolder, and the URL follows the same path on both sides:
sidebar WMS → Products = frontend route `/wms/products` = API `/wms/products`.

**Backend** (`backend/src/`, NestJS + TypeORM + PostgreSQL):
- `<module>/<module>.module.ts` (e.g. `wms/wms.module.ts`) imports its submodules and sets the URL
  prefix with `RouterModule.register([{ path: 'wms', children: [...] }])`. Controllers use only the
  submodule name (`@Controller('products')`). Register new module groups in `app.module.ts`.
- `<module>/<submodule>/` holds `*.entity.ts`, `*.enum.ts`, `dto/`, `*.service.ts`,
  `*.controller.ts`, `*.module.ts` (see `wms/products/` as the most complete example).
- `common/` — helpers shared across modules (numeric column transformer, unique-violation check,
  `name-key.ts` for "same name ignoring capitals/spaces", `xlsx.ts` for Excel import / export).
- `auth/` (users, login, guard, decorators), `companies/` (company entity, `TenantEntity`, module enum),
  `audit/` (audit log), `superadmin/` (the superuser's `/superadmin/companies` API). HR employees are
  the shared core: other modules may reference the `Employee` entity (managers, cashiers).
- `rs/` has `waybills/` (RS connection + received waybills; `rs-client.ts` talks SOAP to RS).
- `counterparties/` (company-wide list of suppliers / clients, always included like HR and RS).
- `wms/` has `warehouses/`, `products/`, `categories/`, `stock/` (balances, movement history, `StockService`, document
  numbers), `receipts/`, `transfers/` (documents that post through `StockService`).
- `store/` has `stores/`, `cash-register/` (shifts, PIN, cash moves, coverage; also holds the `Sale` /
  `SaleLine` entities), `pos/` (catalogue + checkout), `sales/` (list, view, returns; `SalesService.record`
  writes every sale / return and posts its stock), `reports/`, `expenses/` (expenses + their catalogue),
  `transactions/` (read-only lists over sales, expenses and coverages), and `store-scope.ts` (periods, Tbilisi days).
  Expenses read `Counterparty` (Counterparties is always included).
  Store reads WMS `Product`, `Warehouse` and `StockService`: a deliberate exception, Store requires WMS.
- `data-snapshot.ts` — export/import of the whole database (see Running It). (`seed.ts` was
  deleted; its `npm run seed` script in package.json is now dead.)

**Frontend** (`frontend/src/app/`, Angular 20, standalone components, zoneless, signals):
- `features/<module>/<module>.routes.ts` — the module's submodule routes (default export), lazy
  loaded from `app.routes.ts` with `loadChildren`. Pages use `loadComponent`.
- `features/<module>/<submodule>/` holds `<name>.model.ts` (types only), `<name>.service.ts`
  (HTTP only, URLs built from `core/api.ts`), and one folder per page (e.g. `products-list/`).
- `layout/` — app frames (`shell/` sidebar for companies, `superadmin-shell/`, not-found page).
  `core/` — app-wide config and `core/auth/`.
- `playground/` (now: `zone-demo/` at `/playground/zone`, no login, patches `setTimeout` like Zone.js; disposable) — put learning/experiment pages here, never in `features/`;
  business modules must not import from it.
- `shared/` — reusable components used across modules. Currently `shared/modal/` (`<app-modal
  [open] title (closed)>`, built on native `<dialog>`; used by every pop-up; closes only with × or Esc, never by a click outside, since 2026-12-29; optional `[width]` in px, default 760, the import windows use 880 so the Georgian step buttons fit on one row). Shared styles
  (tables, chips, `code-tag`, status badges, `form-grid`) live in `src/styles.css`; component CSS
  is only for page-specific bits. Modules may share code via `shared/`/`core/`, not by importing each other
  (a submodule may use another submodule of the same module, e.g. Products uses WarehouseService).
  **Emails** (2026-12-29, the tester's request): one rule everywhere, Latin letters only, one @, a dotted domain with a
  letter TLD (`backend/src/common/email.ts`: `@IsValidEmail()` instead of class-validator's `@IsEmail()`, which accepted
  Georgian letters, and `isValidEmail` for imports; `frontend/src/app/shared/email/email.ts`: `validEmail` for reactive
  forms, `isValidEmail` elsewhere). Message "Enter a valid email address" (ka მიუთითეთ სწორი ელფოსტა). Backend
  translation drops a nested `contacts.0.` prefix before translating (`translate.ts`).
  **Dates** (2026-12-20): never use `<input type="date">` (it shows the browser's own format, e.g. US); use `shared/date-input/` (`<app-date-input inputId label [min] [max] [invalid] (dateChange)>`, works with `ngModel` and `formControlName`, shows dd/mm/yyyy, value stays ISO `yyyy-MM-dd`, `(dateChange)` fires only for a complete valid date or when cleared). Unsaved-changes warning on forms: `core/unsaved-changes.guard.ts` (`canDeactivate` + `hasUnsavedChanges()`), used by the template and team forms.
  Also in `shared/`: `credentials-modal/` (one-time login display), `audit-log/` and `xlsx-import/`
  (the Excel import pop-up, see below).
  `shared/column-order/` (`ColumnOrder`): table columns you can drag to reorder and resize by
  their right edge, remembered per browser in localStorage (`columns:<table>` and
  `columns:<table>:widths`), with "Reset columns". Used by **every WMS table and HR Employees**.
  Pattern: `new ColumnOrder('table-id', [{ key, label }], isShown?)` in the component (`isShown` for
  columns that only sometimes appear, e.g. Received on a transfer), `<table [appColumns]>`,
  `@for (column of x.columns()) { <th [appColumn]="column.key" [columnOrder]="x"> }` and the same
  `@for` + `@switch (column.key)` for the cells; `<app-column-tools>` shows the hint / reset
  (`[alone]` when there's no toolbar, `[hint]="false"` in small tables). The Actions column stays
  last and fixed. Row actions there are icon
  buttons (`.icon-actions` / `.icon-action` in `styles.css`: Lucide Package = View, PenLine = Edit,
  red Trash2 = Delete); users who may not edit see Edit/Delete greyed out with a tooltip. Numbers in
  tables are left-aligned (`.cell-figure`), not right-aligned (the user found that ugly).
  Both WMS tables have search + filters + pagination, all in the browser (fine for hundreds of rows;
  move to the server if a company gets thousands). Search covers the text columns only
  (Warehouses: name, code, branch, address, manager; Products: name, barcode, category, group,
  supplier); fixed choices are dropdown filters instead (Warehouses: type, status, manager [admins
  only, incl. "No manager"], stock [has products / empty]; Products: category, group [narrowed by
  the category, reset when it changes], supplier, warehouse [incl. "In no warehouse"], use, POS
  status, production status, unit, stock [in / out of stock]). "Clear" resets search and filters.
  Pagination is `shared/pager/` (`Pagination` class: `new Pagination(() => list, () => [what
  resets to page 1])`, and `<app-pager [pagination]>`: bottom right "Per page [20] Previous Page 3 / 18
  Next", the mockup's style since 2026-11-13, on every table).
  Also in `shared/column-order/` (2026-11-13, used by Counterparties so far): `app-column-filter`
  (funnel in a header: search values, checkboxes, one Select all / Deselect all toggle [acts on the values the search shows] and Apply, 2026-12-29; fixed-position
  panel so the table's scroll doesn't clip it), `app-column-picker` ("Columns": show / hide, stored
  as `columns:<table>:hidden`, plus Reset), `SavedViews` + `app-saved-views` ("Views ▾": named
  snapshots of search, filters and `ColumnOrder.layout()`, per browser in `views:<table>`), and the
  `data-table--compact` table class (tighter rows; the grip dots class `data-table--grips` was removed on 2026-12-29 at
  the tester's request). Counterparties also has a **sort button** after each header name (asc → desc → off, by the
  shown text, empty values last; in the browser, not remembered in Views).
  **List toolbar + Group by on every list** (2026-12-15, the user asked for the Projects list's format on
  all lists): `shared/list-tools/`. `<app-list-toolbar [search] placeholder [filters] [grouping]
  [extraActive] (cleared)>` = search, an optional `[listStart]` slot (date periods, checkboxes), a
  **Filters** button with a panel of dropdowns and removable chips, Clear, and **Group by** on the right
  (content projected after it: Columns, etc.). Filters are `ListFilter[]` (`label`, `value` = the page's
  own signal, `all` value, `choices()`, optional `shown()` and `set()` when changing it must reload or reset
  something). `new ListGrouping<T>(id, options, () => rows)` (options: `key(row)`, `title`, `translate`,
  `emptyTitle` [default "Not set", always last], `order` 'alpha' | 'newest' | fixed list) remembers the
  choice and the collapsed groups per browser (`groupBy:<id>`, `groupBy:<id>:collapsed:<value>`).
  `<app-list-groups [grouping] [rows]><ng-template let-rows [listRows]="rows">…table…</ng-template>`
  renders one grey-edged card per group (20 rows, then "Show N more") or the plain table; the pager is
  hidden while grouped (`@if (!grouping.active())`). **Per-group pager** (2026-12-29, the tester's request, Counterparties only so
  far): `ListGrouping`'s 5th argument `{ pageSize, sizes, resetOn }` replaces "Show N more" with an `app-pager` under each
  group (shown once the group has `pageSize` rows, here 5; sizes 5 / 10 / 20 / 50); each group keeps its own page and size,
  the count stays the group's total, and `resetOn` (the page's filters / search) or a new grouping sends every group to page 1.
  `app-pager` takes any `PagerState` and an optional `[sizes]`. Pages and their filters / groupings: Warehouses
  (type, status, manager, stock / type, branch, manager, status), Products (category, group, supplier,
  warehouse, use, POS, production status, unit, stock / category, group, supplier, unit, use, production
  status), Receipts (status, warehouse, supplier / + month), Transfers (status, warehouse, from, to /
  status, from, to, month), Sales (store, type, payment / store, type, payment, day, cashier), Cash register
  history (store, person, status, coverage / + day), Transactions (store, type, payment / type, store,
  payment, day, who; one grouping per tab), Stores (manager, sales warehouse / manager), RS waybills (type,
  status, confirmation / + seller, day), Counterparties (its five filters, replacing the mockup's filter
  card; Clear also clears column filters / counterparty type, category, organization type, VAT, status),
  HR Employees (role, module, position, status / module, role, position, status; a person in several
  modules or roles is one group like "Store + Projects"), superuser Companies (status, billing, module /
  status, billing, legal form). **Projects and Requests keep their own richer code** (coloured edges,
  drag and drop, "+ Add" per group): Projects gained the Priority filter and Client / Priority groupings,
  Requests the Responsible / Type / Client / Month groupings.
  `.search-input` lives in `styles.css`; style its icon as `lucide-icon.search-input__icon`, because
  Lucide copies the class onto the inner `<svg>` and a bare class selector moves the icon twice.
- New pages: `npx ng g c features/<module>/<submodule>/<page> --skip-tests`, then add a route in
  the module's routes file and a link in `layout/shell/shell.html`. All displayed state must be
  signals (the app is zoneless).

## Environment Quirks (learned the hard way — read before reinstalling anything)

- **Node is v22.22.1, npm is v9.2.0** (the system/apt-packaged npm, not a modern nvm-managed one).
- **Angular CLI**: do NOT use `@angular/cli@latest` — version 22.x hard-requires Node `^22.22.3`
  or newer and will refuse to run (not just a warning). Use `@angular/cli@20` instead, which works
  fine with this Node version.
- **`npm install` in `backend/` fails** with `Cannot read properties of null (reading 'edgesOut')`
  — a known bug in npm 9.2.0's Arborist dependency resolver, triggered by Vitest's peer
  dependencies. Fix: always install with `npm install --legacy-peer-deps` in this repo (both
  initial installs and adding new packages).
- **Backend `tsconfig.json` lists global types explicitly** (`"types": ["vitest/globals", "node",
  "multer"]`): a new `@types/*` package that adds globals (like `Express.Multer.File`) does nothing
  until it is added there. Changing `tsconfig.json` can leave `start:dev` compiled but not
  restarted (old routes keep answering): restart it by hand.
- **Backend uses NodeNext ESM** (`"type": "module"` + `moduleResolution: "nodenext"`) — every
  relative import needs an explicit `.js` extension even though the source files are `.ts`
  (e.g. `import { Employee } from './employee.entity.js'`).
- **RetailApp also uses port 3000** (`/home/david/Desktop/Job/RetailApp`, frontend on 5173). When
  it runs, WebApp1's backend can't start and WebApp1's frontend (4200) would talk to RetailApp's
  API; stop one before running the other (tests here used `PORT=3001`).
- **No `sudo` access** in this environment (passwordless sudo isn't configured, and this session
  can't do interactive password prompts) — ask the user to run `sudo` commands.
- **`ng build` (production) needs internet**: it inlines the Google Fonts stylesheet and fails
  with "Inlining of fonts failed" when offline. Use `npx ng build --configuration development` to
  check that the frontend compiles.
- **VS Code Angular template features (hover / Ctrl+Click in `.html`)** need the Angular Language
  Service to attach to `frontend/tsconfig.app.json`. A stray default `tsconfig.json` in
  `/home/David/Desktop/Job/` once swallowed the whole tree (every project under `Job/`) and broke it;
  the user deleted it. If it breaks again, read the extension log under
  `~/.config/Code/logs/<session>/window1/exthost/output_logging_*/*Angular Language Service.log`
  (look for "Enabling language service for ..." and "Could not determine component").
- **`ng` on this machine is NOT Angular**: `ng-common` (a text editor) was once installed by mistake
  and froze terminals via the Angular completion line in `~/.bashrc` (now commented out). Always use
  `npx ng ...` from `frontend/`.

## Database

- Local PostgreSQL 16 (apt install, not Docker), running on `127.0.0.1:5432`.
- The owner login is the `postgres` superuser (password set by the user; it lives only in
  `backend/.env`, which is git-ignored — never write it into `.env.example`, CLAUDE.md or code). The
  backend uses it only during startup; requests run as `webapp_app`.
- Database: `webapp1`, owned by `postgres`. The old `salesapp` role was deleted (its databases,
  `webapp1` and the other project's `salesapp_backend`, were handed to `postgres` first). The only
  other role is `omniretail`, which belongs to a different project — leave it alone.
- `webapp_app`: LOGIN, not a superuser, no BYPASSRLS; may only read / insert / update / delete rows,
  so RLS applies to it. The backend creates it at startup if it is missing (see Row-Level Security).
- This session can't use `sudo`, so anything needing the OS-level `postgres` account
  (e.g. `sudo -u postgres psql`) has to be run by the user.
- **Migrations, not `synchronize`** (since 2026-11-06). Changing an entity no longer changes the
  database: the change needs a migration (`backend/src/database/migrations/`, run in order at every
  startup by `migrateDatabase` in `database/schema.ts`, recorded in the `migrations` table, which the
  limited role can't touch and snapshots skip). Workflow: change the entity, preview the SQL with
  `npm run migration:check` (writes nothing), then
  `npm run migration:generate -- src/database/migrations/<WhatChanged>` (compares the entities with
  **your local database**, so it must be up to date). **`start:dev` restarts as soon as the file
  appears, so the migration runs at once**: to edit it first (a rename comes out as DROP + ADD:
  rewrite it as `RENAME COLUMN` to keep the data; add any data backfill by hand), stop the dev
  server, generate, edit, start again.
  `npm run migration:check` says whether entities and database differ (CI runs it in the smoke test
  against a fresh database, so a forgotten migration fails the build); `npm run migration:revert`
  undoes the last one. `tsc` skips emitting after `dist/` is deleted unless the `*.tsbuildinfo` goes too. The first migration (`…-Baseline`) creates today's whole schema; TypeORM
  generated `CREATE TYPE "app_module"` twice (`employees` and `users` share that enum) and the
  duplicate was removed by hand: watch for that when two entities share an `enumName`. If you delete
  a migration file, delete its `.js` in `dist/` too (`tsc` doesn't remove it; `start:dev` does).
  **Adopting old databases**: a database built by `synchronize` (has `companies`, no rows in
  `migrations`) is brought up to date once more with backfill + `synchronize` and every migration is
  marked done without running (`fake`). Migrations that move data (suppliers → partners → counterparties, group text
  → `product_groups`, superuser → `platform_admins`, employee role / module → `employee_modules`) run their `up` first (`runDataMigrations`), because `synchronize` would
  otherwise lose that data: **add any new data-moving migration to that list.** This laptop's database was adopted on 2026-11-06 (backup
  before it: `pg_dump` in the session scratchpad); the test cluster's database and other laptops
  adopt themselves at their next startup. Delete that path (and `company-id-backfill.ts`) once every
  database has a `migrations` table with rows.

## Running It

```bash
cd backend && npm run start:dev    # NestJS API, port 3000
cd frontend && npm start           # Angular dev server, port 4200
cd backend && npm run data:export  # write the whole database to backend/data/snapshot.json
cd backend && npm run data:import -- --yes   # DELETE all data in the database, load the snapshot
cd backend && npm run migration:generate -- src/database/migrations/<WhatChanged>  # after an entity change
cd backend && npm run migration:check        # do entities and the database match?
cd backend && npm run test:e2e               # companies can't reach each other's data
```

**Moving data between machines** (`backend/src/data-snapshot.ts`; the committed `backend/data/snapshot.json` was deleted — run `data:export` to make a fresh one):
`data:export` on the machine that has the data, commit, pull on the other machine, then
`npm run data:import` (a dry run that only prints what it would delete) and `... -- --yes` to do it.
Rows keep their ids, timestamps and **password hashes**, so the same logins work everywhere. The audit
log and `platform_admins` are not exported, so the target machine keeps its own superuser. Import wipes everything in the
database named in that machine's `backend/.env`. After a schema change, export again; an old snapshot
may not fit the new tables (the import says so). Tables are discovered from the database, so new
entities are included automatically.

CORS allows `CORS_ORIGIN` (comma-separated, default `http://localhost:4200`; `backend/src/main.ts`).

## Deploying (test environment on Kubernetes)

Added 2026-10-25. This repo only holds the images: `backend/Dockerfile`, `frontend/Dockerfile` +
`frontend/nginx/default.conf.template`. The Kubernetes side lives in the team's infra repo
`webapp-software/webapp-infra` (locally `~/Projects/kube-setup/webapp-infra`, Helm charts picked up
by an Argo CD ApplicationSet): `apps/webappone-postgres`, `apps/webappone-backend` (its README has
the setup steps), `apps/webappone-frontend`, each with `deploy/test.yaml` + `values_test.yaml`;
namespace `webappone-test` on the infra k3s, images `levart/webappone-*` on Docker Hub, tagged with
the WebappOne commit.
- **One origin, no CORS**: the frontend's nginx serves the Angular build and forwards `/api/...` to
  `BACKEND_URL` (env, stripping `/api`). `core/api.ts` uses `http://localhost:3000` under
  `ng serve` (`isDevMode()`) and `/api` in a production build.
- `GET /health` (public) checks the database; the probes use it. Backend `replicaCount: 1` on
  purpose (in-memory RS cache, superuser auto-creation).
- With `NODE_ENV=production` (set in the image) the backend refuses to start without
  `AUTH_SECRET`, `SUPERUSER_PASSWORD` and `DB_PASSWORD`. The database login `DB_USERNAME` must be
  allowed to create and alter roles; otherwise create the role by hand and set `DB_APP_USERNAME` /
  `DB_APP_PASSWORD` (not yet checked against `apps/webappone-postgres`). Secrets come from the hand-made Kubernetes secret
  `webappone-secrets`, never from git. `SECRETS_KEY` must never change once RS connections exist.
- Migrations run at backend startup (see Database → Migrations); `DB_SYNCHRONIZE` is gone (ignored
  if still set). The test database adopts itself at the first startup of this version.
- The image compiles with `tsc -p tsconfig.build.json`, not `nest build` (that hung in Docker).
- Live at **https://one-test.webapp.ge** (2026-10-25): Cloudflare tunnel `sentry` (cloudflared on
  the test server, outside Kubernetes) → ingress-nginx `10.201.238.234:80` → the frontend's Ingress.
  Developers reach the database with `cloudflared access tcp --hostname db-webappone-test.webapp.ge`
  (Cloudflare Access app `webappone-test-db`; steps in the webapp-infra README). The superuser
  password is `SUPERUSER_PASSWORD` in the `webappone-secrets` secret.
- RS only answers from allowed IPs, so the cluster's outgoing IP must be added to the RS service user.
- Data: run `data:import` against the cluster database (through `kubectl port-forward`) or create
  companies by hand in the superuser area.

## Logs, request IDs and monitoring

Added 2026-12-18 for the user's own AWS server; the app part runs everywhere. Guide with setup, searches and
practice scenarios: `deploy/aws/MONITORING.md`.
- Backend `common/logging/`: `request-log.middleware.ts` gives each request an ID (takes nginx's `X-Request-Id`, else a
  UUID; sent back in that header) and writes one line per finished request (5xx error, 4xx warn with the
  `reason`, 499 = the client gave up; successful `/health*` calls are skipped). `request-context.ts` is an
  `AsyncLocalStorage` separate from the RLS one; the auth guard adds user + company. `AppLogger` writes JSON when
  `NODE_ENV=production`, else Nest's normal text with the short ID. Use Nest's `new Logger('X')`: the request's
  fields are added automatically. **Never log bodies, passwords, tokens or query strings.**
- `TranslateExceptionFilter` now catches everything: an unexpected error is logged with its stack and answered "Something
  went wrong on our side. Code: <first 8 of the ID>".
- Frontend `core/error-code.interceptor.ts` gives the same text for failures without a JSON message (nginx
  502 / 413); `core/error-reporter.ts` (the `ErrorHandler`) sends JavaScript errors of logged-in users to
  `POST /client-errors` (once per message, at most 20 per page load).
- Health: `/health/live` (no database), `/health/ready` = `/health` (database, 2 s timeout).
- nginx logs JSON for API calls and failures. `deploy/aws/`: container logs are capped (5 × 10 MB). **CloudWatch** (the
  user's choice over Grafana Cloud, 2026-12-18): `docker-compose.cloudwatch.yml` switches backend, frontend and caddy to
  Docker's `awslogs` driver (log group `webapp1`, one stream per service), only when the server's `.env` has
  `COMPOSE_FILE=docker-compose.yml:docker-compose.cloudwatch.yml`. It is opt-in because a container with that driver won't
  start without the log group and the role's permission; the database log stays local for the same reason.
  `deploy-aws.yml` checks that one ID is in both logs and that the two Compose files merge correctly.
- Known, left for the user to find (scenario 1): nginx allows 6 MB, counterparty files 10 MB.

## Git

One repo for the whole project (backend + frontend). Since 2026-10-23 it lives in the private
repo of the `webapp-software` organization: `git@github.com:webapp-software/WebappOne.git`, branch
`main` (before that: `davidgogi/WebApp1`). Pushing works over SSH. The GitHub CLI (`gh`) is not
installed. `backend/.env` is git-ignored; never commit it.
**Push gotcha** (depends on the machine): on this laptop the key logs in as `davidgogi` and plain
`git push` works (there is no `~/.ssh/config`). Another machine had several GitHub identities and a
`github-davidgogi` alias in `~/.ssh/config`, because its default key (`davidgogiS`) can't write
here; there, push with `git@github-davidgogi:webapp-software/WebappOne.git`. Check with
`ssh -T git@github.com` (it says which account). The repo root also holds a text file with the Apple test
accounts' logins; they are localhost dev passwords and the user chose to commit it.
