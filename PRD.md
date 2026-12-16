# Pashupati Industries — Context and PRD

**Written:** 16 Dec 2026 · **For:** the developer taking this project over · **Status:** v1 built and tested locally, not deployed.

Read sections 1–4 for the business, 5–8 for what the product must do, 9–13 for how it is built, and 14–17 for what is left. Anything marked **Unconfirmed** is my reading of handwritten notes and has not been checked with the client.

---

## 1. Summary

Pashupati Industries makes corrugated boxes for pharma plants. Today the office runs on two Excel workbooks and paper. This project replaces them with one phone-first web app covering:

1. Customer purchase orders and dispatch.
2. Finished-goods and raw-material stock.
3. Job cards and the seven production stages, with live counts from four machines.
4. Supplier purchase orders, goods receipt, invoices, payables and supplier-issue tickets.

It is a single-company system: one Supabase project, one Next.js app, no multi-tenancy. It is not part of Flow or ISA/SDS and shares no code or database with them.

| | |
|---|---|
| Repo | `~/Desktop/Pashupati Industries` (git on `main`, **nothing committed yet**) |
| Web app | `web/` — Next.js 16.5.1, React 19.3, Tailwind v4, TypeScript |
| Database | `supabase/` — Postgres via Supabase (Auth, REST, Storage) |
| Firmware | `firmware/` — ESP32 Arduino sketch for machine counters |
| Cloud project | none yet |
| Hosting | none yet |

---

## 2. The business

### 2.1 What they make and for whom

Corrugated boxes (shipper cartons), sold to pharma manufacturers. Each customer has several plants ("units"), and some units have sections. A PO is always for one customer and one delivery point.

| Customer | Units | Sections |
|---|---|---|
| Alkem | Unit 1, Unit 2, Unit 3, Unit V, SBL-1 | General, W.F.I, Beta |
| Zydus | Unit 1, Unit 2 | none |

**Unconfirmed:** the notes list the three sections next to the Alkem units without saying which units have them. The seed data gives General / W.F.I / Beta to Unit 2, Unit 3 and Unit V, and none to Unit 1 and SBL-1. Confirm with the client before go-live.

### 2.2 Raw material

- **Paper reels** are the main raw material. A reel is identified by **BF** (burst factor), **GSM**, **width in inches** and **colour**. Stock is counted in reels and weighed in kg. The Excel register has 54 reel specs and 225 reels: 18 BF in 100 and 120 GSM, 20 BF in 150, 180 and 200 GSM, all Kraft, widths 27″ to 62″.
- **Loose material** (stitching wire, gum, ink and similar) is counted in numbers ("nos") or another unit.
- The Excel register has reel counts but **weights are blank** apart from one sample row.

### 2.3 Sales flow (from the client's sketch)

```
Customer PO arrives by email
        │
        ▼
Check finished-goods stock for each item
        │
        ├── all in stock ───────────► dispatch
        ├── part in stock ──────────► dispatch what is there + job card for the balance
        └── none in stock ──────────► job card for the whole quantity
                                              │
                                              ▼
                                   manufacturing ► finished goods ► ready to dispatch
```

PO fields in the sketch: PO No, PO Date, Customer, Unit, Item Code (plus quantity).

### 2.4 Manufacturing and purchase flow

```
Job card
   │
   ▼
Automatic raw-material check (paper needed vs paper in stock)
   │
   ├── enough ──► production starts
   └── short ───► supplier PO drafted (editable)
                     │
                     ▼
                 owner approves
                     │
                     ▼
                 emailed to the chosen supplier
                     │
                     ▼
                 supplier invoice arrives (email or scan) ► payable calculated
                     │
                     ▼
                 goods received (GRN)
                     │
                     ├── all received OK ──► added to raw-material stock
                     └── not received / defect / rate issue ──► ticket ► resolved with remarks
```

### 2.5 Production stages

In order. A tick means the machine already has a counter with a display.

| # | Stage | Counter |
|---|---|---|
| 1 | Corrugation | no |
| 2 | Paper Cutting | yes |
| 3 | Pasting | yes |
| 4 | Rotary | no |
| 5 | RS4 & Printing | yes |
| 6 | Stitching | no |
| 7 | Bundling | yes |

After bundling the boxes go to finished goods. One bundle is 10, 50 or 100 pieces depending on the item.

**About the counters:** the machines are manual. Each ticked machine has a sensor wired to a standalone counter that shows a number on its own display. Nothing is networked today. The client wants those counts on the phone.

### 2.6 What they use today

- `RM Stock Register` workbook: paper reels by BF + GSM + size + colour, in reels and kg; loose material in nos.
- `PO Tracking System` workbook: Item Master, PO Register, Dispatch Register (partial dispatch per PO line). The copy we were given is an **empty template**, so there is no item list, no rates and no order history to import.

---

## 3. Goals and non-goals

### Goals for v1

- One place to see every open customer PO line, what is in stock for it and what is in production.
- Stock that is always derived from movements, never typed as a balance.
- A job card that tells the planner immediately whether paper is short, and turns the shortfall into a supplier PO in one tap.
- Supplier POs that cannot be sent without the owner's approval.
- Every supplier problem recorded as a ticket and closed with a remark.
- Live piece counts from the four counter machines on the phone, with typed readings as the fallback.
- Usable on a phone on the shop floor: large targets, short forms, plain words.

### Not in v1

- Reading customer POs from email (they are typed in).
- Sending supplier email from the server (the app opens the phone's mail app with the PO filled in).
- Sales invoicing, GST, e-way bills, accounting or Tally export.
- Printing (challan, job card, PO PDF).
- Costing, wastage analysis, scheduling or machine-load planning.
- Hindi interface.
- Offline use.
- Multi-company support.

---

## 4. Users and roles

Four roles exist in the database (`user_role` enum). The first user to sign up becomes **owner**; everyone after starts as **office**.

| Role | Intended person | Intended work |
|---|---|---|
| owner | Proprietor | Approves supplier POs, manages staff roles, connects counters, sees everything |
| office | Office staff | Customer POs, dispatch, job cards, supplier POs, invoices |
| store | Storekeeper | Goods receipt, reel and loose-material movements, paper issue |
| floor | Shop-floor supervisor / operator | Start and end stages, counter readings |

**What is enforced today** (in the database, not just the UI):

- Only the owner can approve a supplier PO.
- Only the owner can change roles, and the owner cannot demote themself.
- Only the owner can create a counter device key.

Everything else is open to any signed-in user. The office / store / floor split is **not enforced** because the client has not said who does what. See section 16.

New logins are created in the Supabase dashboard (Authentication → Users). There is no sign-up screen and no invite flow.

---

## 5. Functional requirements

"Built" means implemented and exercised in the browser test described in section 13.

### 5.1 Sign in

| # | Requirement | State |
|---|---|---|
| A1 | Email + password sign in | Built |
| A2 | Any page visited while signed out redirects to `/login` | Built |
| A3 | Wrong credentials show "Wrong email or password." and keep the typed email | Built |
| A4 | Sign out from More | Built |
| A5 | Password reset, invite by email | Not built |

### 5.2 Masters

| # | Requirement | State |
|---|---|---|
| M1 | Items: code (unique, upper-cased), description, ply, rate per piece, bundle size | Built |
| M2 | Item recipe: one row per layer with a paper spec and kg of paper per 1,000 boxes | Built |
| M3 | Customers, and units with optional section per customer | Built (add only) |
| M4 | Suppliers: name, email, phone, what they supply | Built (add only) |
| M5 | Papers: BF, GSM, width in inches, colour; unique on all four | Built |
| M6 | Loose materials: name, optional size, unit | Built |
| M7 | Edit or deactivate customers, plants, suppliers, papers, loose materials | Not built |
| M8 | Item dimensions (L × W × H mm) | Columns exist, no form fields |

### 5.3 Customer POs and dispatch

| # | Requirement | State |
|---|---|---|
| S1 | Enter a PO: number, date, customer, unit, notes, one or more item lines with quantity | Built |
| S2 | PO number is unique per customer | Built (DB constraint) |
| S3 | The same item cannot appear twice on one PO | Built |
| S4 | Line rate is copied from the item at entry time | Built |
| S5 | Each line shows ordered, dispatched, remaining, in production, in finished goods | Built (`v_order_lines`) |
| S6 | Dispatch a quantity against a line with an optional challan number | Built |
| S7 | Dispatch cannot exceed the remaining quantity or the finished-goods stock | Built (checked in the app, see 16.2) |
| S8 | Dispatch reduces finished goods automatically | Built (trigger) |
| S9 | Create a job card for the balance from the PO line | Built |
| S10 | Edit or cancel a PO | Not built (`sales_orders.cancelled` exists, no screen sets it) |

### 5.4 Job cards and production

| # | Requirement | State |
|---|---|---|
| J1 | Job card for an item and quantity, linked to a PO line | Built |
| J2 | Paper check per recipe layer: kg required, kg available, kg short | Built (`v_job_material_check`) |
| J3 | Start production: goes to "In production", or "Waiting for material" if any paper is short | Built |
| J4 | "Order short paper": pick a supplier, get a draft supplier PO with one line per short paper | Built |
| J5 | "Issue paper as per recipe": takes the recipe kg out of reel stock against the job | Built |
| J6 | Seven stage rows per job; each can be started and ended, more than once | Built |
| J7 | Ending a stage records good and rejected pieces | Built |
| J8 | A machine can run only one job at a time | Built (unique index + check) |
| J9 | Finish the job with a good quantity: adds to finished goods, marks the job done | Built |
| J10 | A job cannot be finished while a stage is still running | Built |
| J11 | Cancel a job that has not started | Built |
| J12 | A job cannot be finished unless every stage has been run | Not built — deliberate, see 16.4 |
| J13 | Job cards not tied to a PO (make for stock) | Schema allows it, no screen |

### 5.5 Machine counters

| # | Requirement | State |
|---|---|---|
| C1 | Each counter machine reports its running total to the server | Built, tested with HTTP calls; firmware untested on hardware |
| C2 | Each device has its own secret key; a wrong key is rejected | Built |
| C3 | The key is shown once when created and cannot be read back | Built |
| C4 | Machines screen shows Live / Offline / Counter not connected, refreshing every 5 s | Built |
| C5 | While a stage runs, the job card and Today show pieces made against the job quantity | Built |
| C6 | "Pieces per count" multiplier per machine (for example one pulse per bundle of 50) | Built |
| C7 | With no live feed, the operator types the counter reading at stage start and end | Built |
| C8 | Ending a stage with readings and no typed quantity computes good = (end − start) × pieces per count − rejected | Built |
| C9 | An end reading lower than the start reading is refused | Built |

"Live" means a reading arrived in the last 6 minutes. The device sends every 5 seconds; the server stores a row only when the total changed, or every 5 minutes as a heartbeat.

### 5.6 Stock

| # | Requirement | State |
|---|---|---|
| K1 | Reel stock per paper: reels and kg in, used, balance | Built (`v_reel_stock`) |
| K2 | Record reels in or used, with date and remarks | Built |
| K3 | Cannot use more reels or kg than are in stock | Built (checked in the app) |
| K4 | Enter the total weight for reels that were loaded by count only | Built |
| K5 | Low-stock alert level per paper (default 500 kg) | Built |
| K6 | Loose material in / used with the same over-use check | Built |
| K7 | Finished goods per item in pieces and bundles | Built (`v_fg_stock`) |
| K8 | Finished-goods correction with remarks (plus or minus) | Built |
| K9 | Per-reel tracking (reel number, individual weight) | Not built — stock is per paper spec |

### 5.7 Purchase

| # | Requirement | State |
|---|---|---|
| P1 | Supplier PO with lines for paper (kg, optional reels) or loose material (nos), each with a rate | Built |
| P2 | Lines can be added, edited and deleted only while the PO is a draft | Built (DB trigger) |
| P3 | Status path: draft → approved → sent → partially received → received; cancel from draft or approved | Built |
| P4 | Only the owner can approve; approval needs at least one line | Built |
| P5 | "Open email" opens the mail app addressed to the supplier with the PO as text; "Mark as sent" records it | Built |
| P6 | Supplier invoice: number, date, amount, optional photo or PDF (up to 10 MB) | Built |
| P7 | Amount paid per invoice; payable = invoiced − paid, per PO and in total | Built |
| P8 | Goods receipt: per line, quantity and reels received and a status — OK, not received, defect, rate issue | Built |
| P9 | A line with a problem needs a remark | Built |
| P10 | OK and rate-issue quantities go into stock; not-received and defect do not | Built (trigger) |
| P11 | PO becomes "Part received" or "Received" from the accepted quantities | Built (trigger) |
| P12 | Sending the PO by email from the server, to several suppliers | Not built |
| P13 | Comparing invoice amount with received value | Not built |

### 5.8 Tickets

| # | Requirement | State |
|---|---|---|
| T1 | Any receipt line that is not OK opens a ticket with the issue type and the remark | Built (trigger) |
| T2 | Tickets list shows supplier, material, PO and received quantity | Built |
| T3 | Resolve a ticket with resolution remarks; records who and when | Built |
| T4 | Tickets for anything other than goods receipt | Not built |

### 5.9 Today screen

Eight tiles, each a link: PO lines pending (with pieces to dispatch), Ready to dispatch, Need a job card, Jobs running (with jobs waiting for material), Paper low (or how many sizes have no weight), Open tickets, Supplier POs to approve, Payable. Below them, "On the machines now" lists each counter machine with a running job and its count against the job quantity. Refreshes every 10 s while a machine is running.

---

## 6. Business rules

These are the rules the code implements. Change them deliberately.

1. **Stock is a ledger.** Reel, loose and finished-goods balances are sums of movement rows (`reel_moves`, `loose_moves`, `fg_moves`). Nothing stores a balance.
2. **Finished goods** go up on job finish (`reason = production`) and corrections, and down on dispatch. Dispatch rows are written by a trigger, not by the app.
3. **"Need a job card"** for a PO line means `remaining − max(fg_pcs, 0) − in_production > 0`.
4. **Paper required** for a job = `job qty × kg_per_1000 ÷ 1000`, rounded to 2 decimals, per recipe layer. **Short** = `max(required − kg balance, 0)`.
5. **Unweighed reels count as zero kg.** A paper whose opening reels have no weight shows as short until the weight is entered. The Paper low tile ignores sizes with unweighed reels and reports them separately.
6. **Entering a weight for unweighed reels** puts the whole typed weight on the first unweighed movement and zero on the rest, so the total is right and the rows are no longer "unweighed".
7. **Starting a job** with any layer short sets "Waiting for material"; otherwise "In production". An item with no recipe is never short and starts straight away.
8. **Paper is not taken out of stock automatically.** Someone presses "Issue paper as per recipe" (or records a manual "used" movement). Finishing a job does not touch reel stock.
9. **Rate issue still counts as received.** The goods go into stock and a ticket is opened for the price.
10. **A supplier PO is fully received** when every line's accepted quantity (OK + rate issue) is at least the ordered quantity.
11. **One machine per stage.** Stage rows pick the lowest-id machine for that stage.
12. **Counter totals are running totals, not increments.** The device sends its lifetime total; the job's count is `(latest total − total at stage start) × pieces per count`. A dropped message is corrected by the next one.
13. **Document numbers shown in the UI:** job cards `JC-<id>`, supplier POs `PP-<id>`. Customer POs use the customer's own PO number.

---

## 7. Screens

Bottom tabs: **Today · Orders · Jobs · Stock · More**. Everything else is reached from More or by drilling in.

| Route | Screen | Main actions |
|---|---|---|
| `/login` | Sign in | sign in |
| `/` | Today | tiles and running machines |
| `/orders` | Open PO lines | link to new PO |
| `/orders/new` | New customer PO | create |
| `/orders/[id]` | PO detail | dispatch a line, make a job card, dispatch history |
| `/jobs` | Job cards by status | — |
| `/jobs/[id]` | Job card | start, cancel, order short paper, issue paper, start/end stages, finish |
| `/stock` | Tabs: reels, finished, loose | add paper, add loose material, loose in/used |
| `/stock/paper/[id]` | One paper spec | reels in/used, enter weight, alert level, history |
| `/items` | Items | add item |
| `/items/[id]` | Item | edit details, recipe layers, finished-goods correction |
| `/purchase` | Supplier POs, total payable | new PO |
| `/purchase/[id]` | Supplier PO | lines, approve, open email, mark sent, cancel, invoices, tickets |
| `/purchase/[id]/receive` | Goods receipt | receive |
| `/tickets` | Tickets | resolve |
| `/suppliers` | Suppliers | add |
| `/customers` | Customers and units | add customer, add unit |
| `/machines` | Machines | pieces per count, make counter key (owner) |
| `/staff` | Staff | change role (owner) |
| `/more` | Menu | sign out |

Design rules followed so far: one column, large touch targets, Indian number format (`en-IN`), dates as `16 Dec 2026`, plain labels ("Waiting for material", not `awaiting_material`), every refusal says what to do next.

---

## 8. Non-functional requirements

| Area | Requirement |
|---|---|
| Devices | Phones first (tested at 390 × 844), works on desktop |
| Install | PWA manifest so it can be added to the home screen; no service worker, no offline |
| Language | English only |
| Security | Nothing readable without signing in; the only anonymous entry point is `record_count` |
| Data safety | Stock checks must hold under concurrent use (not fully met, see 16.2) |
| Files | Invoice files private, read through short-lived signed URLs |
| Freshness | Counter screens refresh on a timer (5–10 s); no realtime subscription |

---

## 9. Architecture

```
Phone browser ──► Next.js app (server components + server actions)
                        │  Supabase JS client with the user's session cookie
                        ▼
                  Supabase: Postgres (RLS) · Auth · Storage bucket "invoices"
                        ▲
ESP32 on a machine ─────┘  POST /rest/v1/rpc/record_count  (anon key + device key)
```

- **No API layer of our own.** Pages query Supabase directly on the server; writes go through server actions in one file.
- **No service-role key anywhere in the app.** Everything runs as the signed-in user under RLS. Privileged steps are `security definer` Postgres functions.
- **Business rules live in Postgres** where they must not be bypassed (approval, line locking, receipt → stock, stage and finish logic) and in server actions where they are convenience checks.

### 9.1 Repo layout

```
README.md                     quick start
docs/PRD.md                   this file
supabase/
  config.toml                 from `supabase init`
  migrations/
    20261208000000_init.sql        tables, stock views, RLS
    20261216000000_operations.sql  roles, purchase guards, stages, counters
    20261216000100_invoice_files.sql  storage bucket + policies
  seed.sql                    customers, units, 7 machines, 54 papers, 225 opening reels
  gen-types.py                writes web/src/lib/database.types.ts
web/
  next.config.ts              cacheComponents, 10 MB server-action body limit
  src/proxy.ts                session refresh + redirect to /login
  src/lib/supabase/server.ts  db() — server Supabase client
  src/lib/supabase/me.ts      myRole()
  src/lib/database.types.ts   generated — do not edit by hand
  src/lib/format.ts           number, rupee, date helpers and label maps
  src/components/ui.tsx       Page, Card, Chip, Field, Section, Fold, Flash, Notice, Empty
  src/components/client.tsx   Submit (pending state, confirm), AutoRefresh
  src/components/nav.tsx      bottom tab bar
  src/app/actions.ts          every server action
  src/app/login/              sign-in page and form
  src/app/(app)/              all signed-in screens
firmware/
  counter/counter.ino         ESP32 sketch
  README.md                   parts, wiring, setup
```

### 9.2 Web app conventions

Read `web/AGENTS.md` first: **Next.js 16 differs from older versions** and its docs are in `web/node_modules/next/dist/docs/`.

- `src/proxy.ts` is what older versions called middleware.
- `cacheComponents: true` is on. Anything that reads the request (cookies, pathname) must be inside `<Suspense>` or awaited in a dynamic context. `db()` calls `await io()` from `next/cache` so the Supabase client's clock read happens per request; removing it floods the server log with prerender warnings.
- **Read through views with flat selects.** Do not use Supabase embedded relations (`select("*, items(*)")`); the generated types have empty `Relationships` on purpose.
- **Server actions** validate, write, then either `done(path)` (revalidate everything and redirect) or `back(path, message)` (redirect with `?error=`). Pages render `<Flash>` to show the message.
- Two forms (`login`, `orders/new`) use `useActionState`-style handlers that return `{ error }` and are submitted by hand so typed values survive a failed submit. All other forms lose typed values on a server-side refusal.
- After adding a route run `npx next typegen` or `PageProps<"/route">` will not type-check.
- Checks before finishing work: `npx tsc --noEmit`, `npx eslint`, `npx next build`.

---

## 10. Data model

All ids are `bigint` identity except `profiles.id` (the auth user's uuid). Full definitions are in the migrations; this is the map.

### 10.1 Enums

| Enum | Values |
|---|---|
| `user_role` | owner, office, store, floor |
| `production_stage` | corrugation, paper_cutting, pasting, rotary, rs4_printing, stitching, bundling |
| `job_status` | draft, awaiting_material, in_production, done, cancelled |
| `purchase_status` | draft, approved, sent, partially_received, received, cancelled |
| `grn_line_status` | ok, not_received, defect, rate_issue |
| `ticket_status` | open, resolved |
| `fg_reason` | opening, production, dispatch, adjustment |
| `stock_direction` | in, used |

### 10.2 Tables

**People and masters**

| Table | Key columns | Notes |
|---|---|---|
| `profiles` | id → auth.users, full_name, role | Row created by trigger on sign-up. Users can edit only their own `full_name`. |
| `customers` | name (unique) | |
| `plants` | customer_id, unit, section | Unique on (customer, unit, section) with nulls treated as equal |
| `items` | code (unique), description, ply, length/width/height_mm, rate, bundle_size, active | |
| `papers` | bf, gsm, width_inch, width_mm (generated), colour, low_stock_kg | Unique on (bf, gsm, width_inch, colour) |
| `loose_materials` | name, size_inch, unit | |
| `item_papers` | item_id, layer, paper_id, kg_per_1000 | The recipe. Unique on (item, layer) |
| `suppliers` | name (unique), email, phone, supplies, active | |
| `machines` | name, stage, has_counter, pcs_per_pulse, device_linked, current_job_card_id | |
| `machine_devices` | machine_id (pk), device_key | **No access for any app role.** Only `record_count` and `new_device_key` touch it |

**Sales**

| Table | Key columns | Notes |
|---|---|---|
| `sales_orders` | po_no, po_date, customer_id, plant_id, notes, cancelled | Unique on (customer, po_no) |
| `sales_order_lines` | order_id, item_id, qty, rate | Unique on (order, item) |
| `dispatches` | order_line_id, dispatch_date, qty, challan_no | Insert trigger writes the negative `fg_moves` row |

**Manufacturing**

| Table | Key columns | Notes |
|---|---|---|
| `job_cards` | order_line_id (nullable), item_id, qty, status, completed_at | |
| `job_stage_logs` | job_card_id, stage, machine_id, counter_start, counter_end, good_qty, reject_qty, started_at, ended_at | One row per run of a stage. Partial unique index: one open row per machine |
| `machine_counts` | machine_id, job_card_id, total, recorded_at | Counter feed. `total` is the device's running total |

**Purchase**

| Table | Key columns | Notes |
|---|---|---|
| `purchase_orders` | supplier_id, status, job_card_id, approved_by/at, sent_at | |
| `purchase_order_lines` | po_id, paper_id **or** loose_material_id, reels, qty, rate | Exactly one of the two material ids. qty is kg for paper, nos for loose |
| `supplier_invoices` | po_id, invoice_no, invoice_date, amount, paid_amount, file_path | `file_path` is the object path in the `invoices` bucket |
| `grns` | po_id, received_date, notes | One goods receipt |
| `grn_lines` | grn_id, po_line_id, reels, qty, status, remarks | Insert trigger does stock, ticket and PO status |
| `tickets` | grn_line_id, issue, status, remarks, resolution_remarks, resolved_at/by | |

**Stock ledgers**

| Table | Key columns | Notes |
|---|---|---|
| `reel_moves` | paper_id, direction, move_date, reels, kg (nullable), job_card_id, grn_line_id | `kg` null = not weighed yet |
| `loose_moves` | loose_material_id, direction, move_date, qty, job_card_id, grn_line_id | |
| `fg_moves` | item_id, qty (signed, never 0), reason, job_card_id, dispatch_id | |

### 10.3 Views (all `security_invoker`)

| View | One row per | Used by |
|---|---|---|
| `v_reel_stock` | paper: reels/kg in, used, balance, `reels_unweighed` | Stock, Today, material check |
| `v_loose_stock` | loose material: in, used, balance | Stock |
| `v_fg_stock` | item: pieces | Stock, order lines |
| `v_order_lines` | PO line: qty, dispatched, remaining, in_production, fg_pcs | Orders, Today |
| `v_job_material_check` | job × recipe layer: kg_required, kg_available, kg_short | Job card |
| `v_job_cards` | job: item, PO, customer, produced, paper_issued_kg | Jobs |
| `v_job_stages` | job × stage (always 7): machine, state, good/reject totals, open log, live_qty | Job card |
| `v_machine_status` | machine: last total, last seen, job_qty, job_target | Machines, Today |
| `v_purchase_lines` | PO line: material name, unit, line value, received_qty | Purchase |
| `v_purchase_orders` | PO: supplier, order value, invoiced, paid, payable, open_tickets | Purchase, Today |
| `v_tickets` | ticket: supplier, material, PO, received qty | Tickets |

### 10.4 Functions and triggers

| Name | Kind | What it does |
|---|---|---|
| `handle_new_user` | trigger on `auth.users`, definer | Creates the profile; first user is owner, the rest office |
| `my_role()` | definer | Role of the caller |
| `set_role(p_user, p_role)` | definer | Owner only; cannot demote self |
| `dispatch_to_fg` | trigger on `dispatches` | Writes the negative finished-goods move |
| `purchase_order_guard` | trigger before update on `purchase_orders` | draft → approved needs owner and stamps approver; approved → sent stamps `sent_at` |
| `purchase_line_guard` | trigger on `purchase_order_lines` | Refuses any change once the PO is not a draft |
| `grn_line_received` | trigger on `grn_lines` | Adds stock, opens a ticket, updates PO status |
| `start_stage(p_job, p_stage, p_counter_start?)` | invoker | Job must be in production; machine must be free; takes the start reading from the argument or the latest counter total |
| `end_stage(p_log, p_good?, p_reject, p_counter_end?)` | invoker | Closes the run; computes good from readings if not typed |
| `finish_job(p_job, p_good)` | invoker | Refuses if a stage is open; marks done and adds finished goods |
| `record_count(p_device_key, p_total)` | definer, **callable by anon** | Counter intake |
| `new_device_key(p_machine)` | definer | Owner only; returns a 64-hex-character key once |

---

## 11. Security model

- **RLS is on for every table.** Policy `staff_all` gives any `authenticated` user full access. Exceptions: `profiles` (read all, update own name only) and `machine_devices` (no access at all).
- **`anon` has no table access** and can execute exactly one function: `record_count`.
- **Views are `security_invoker`**, so they obey the caller's RLS.
- **Device keys** are per machine, 64 hex characters, stored only in `machine_devices`, returned once by `new_device_key`. Making a new key replaces the old one.
- **Storage:** bucket `invoices` is private; authenticated users may read and insert. There is no update or delete policy, so invoice files cannot be replaced or removed from the app.
- **Secrets:** the web app needs only the project URL and the anon key (`web/.env.local`, git-ignored). No service-role key is used. The ESP32 holds the anon key, the device key and the Wi-Fi password in its firmware.

Threats to keep in mind: the anon key is public by design; anyone with a device key can post any total for that machine. A leaked key can corrupt one machine's counts but cannot read anything. The sketch uses TLS without certificate checking (`setInsecure()`).

---

## 12. Machine counter bridge

One ESP32 per counter machine. It does not replace the existing counter; it listens to the same sensor.

- **Electrical:** sensor signal → resistor → PC817 optocoupler → GPIO 27 (internal pull-up, falling edge). The 12–24 V sensor line never touches the ESP32 directly. Wiring for NPN and PNP sensors is in `firmware/README.md`.
- **Counting:** interrupt with 20 ms debounce (about 50 counts per second at most).
- **Persistence:** running total saved to flash (NVS) every 50 counts or every 60 s, so a power cut loses at most that much.
- **Reporting:** every 5 s, `POST {SUPABASE_URL}/rest/v1/rpc/record_count` with headers `apikey` and `Authorization: Bearer <anon key>` and body `{"p_device_key": "...", "p_total": 12345}`.
- **Setup per machine:** owner taps "Make counter key" on the Machines screen, pastes the key plus Wi-Fi and Supabase details into the sketch, flashes it.

**Not verified:** the sketch has never been compiled or run on a board. The server side was tested with plain HTTP requests. Before fitting four machines, the developer needs to (1) get a photo of a counter and its sensor label to confirm NPN/PNP and voltage, (2) confirm Wi-Fi reaches each machine, (3) bench-test one unit and compare its total with the display for a shift.

Known firmware gaps: credentials are compiled in (no provisioning), no over-the-air update, the ESP32 total and the display total will differ (the app only uses differences, so this is fine unless the display is reset mid-stage with typed readings).

---

## 13. Environments, setup and testing

### 13.1 Run locally

Needs Docker or Colima, the Supabase CLI, Node, and `psql` for the type generator.

```sh
supabase start                         # applies the three migrations and seed.sql
cp web/.env.example web/.env.local     # paste the URL and anon key from `supabase status`
cd web && npm install && npm run dev
```

Create the first user in Supabase Studio (Authentication). That user becomes the owner.

### 13.2 After any schema change

```sh
python3 supabase/gen-types.py          # default target is the local stack
```

Do **not** use `supabase gen types`. It marks every view column nullable, which breaks the app's typing. When a view gains a column that can really be null, add it to `VIEW_NULL_BY` in `gen-types.py`.

### 13.3 Go live (not done yet)

```sh
supabase link --project-ref <ref>
supabase db push --include-seed
```

Then set `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` on the host. The seed is for an empty database only; never re-run it on a live one. Before pushing the seed, confirm the Alkem unit/section list (2.1).

### 13.4 What has been tested

- Migrations and seed apply cleanly on a real local Supabase stack: 54 papers, 7 machines, 13 plants, the `invoices` bucket and its two policies.
- Database scenario checks: first user owner, second office; a non-owner cannot approve a PO, change a role or read `machine_devices`; lines lock after approval; partial receipt gives "Part received" plus a ticket, full receipt gives "Received"; `record_count` accepts a good key and rejects a wrong one; anon cannot read tables; typed readings 5,000 → 5,500 at 2 pieces per count with 10 rejected gives 990 good.
- `tsc`, `eslint` and `next build` pass (24 routes).
- A 25-step browser run (headless Chrome, 390 × 844) against the local stack passed with no server errors: sign-in and refusals, item and recipe, customer PO, job card showing a 600 kg shortfall, supplier PO through approval, email link, receipt with a rate issue and ticket, invoice with a PDF upload and part payment, paper issue, a stage with typed readings, finish, dispatch with over-dispatch refused, stock screens, counter key and live count, sign out.

### 13.5 What has not been tested

- Anything against a cloud Supabase project.
- The ESP32 sketch on hardware.
- Two people doing the same thing at once.
- Real data volumes.

**There are no automated tests in the repo.** The browser script was a throwaway outside the repo and is gone. Adding a Playwright suite under `web/e2e/` that repeats the 25 steps is the first testing task.

---

## 14. Data to load

| Data | Source | State |
|---|---|---|
| Customers and units | Handwritten notes | Seeded, sections **unconfirmed** |
| Machines | Notes | Seeded, 7 machines, 4 with counters |
| Paper specs and opening reels | RM Stock Register | Seeded: 54 specs, 225 reels, **no weights** |
| Reel weights | Physical weighing or supplier invoices | Missing — enter per paper on the Stock screen |
| Loose materials | RM Stock Register | Not seeded |
| Items (boxes) with rates and bundle sizes | Client | **Missing — the workbook was an empty template** |
| Paper recipe per item | Client | Missing |
| Finished-goods opening stock | Client | Missing (`fg_reason = opening` exists for it) |
| Suppliers | Client | Missing |
| Staff list and roles | Client | Missing |

The app is usable without recipes, but then the paper check never reports a shortage. Recipes and reel weights are what make the raw-material check real.

---

## 15. Open questions for the client

1. Which Alkem units have the General / W.F.I / Beta sections?
2. The full box list: item code, description, ply, size, rate, bundle size.
3. For each box, which paper goes in each layer and how many kg per 1,000 boxes. If they do not think in kg per 1,000, how do they work out paper for a job today?
4. Who uses the app, and what should each person be allowed to do?
5. Does the same PO number ever repeat for one customer (amendments, revisions)?
6. Is one PO always for one unit?
7. Supplier email: which mailbox should POs go from, and should one PO go to several suppliers for quotes?
8. Do they need printed documents — challan, job card, supplier PO?
9. Is there more than one machine at any stage?
10. Is every box made through all seven stages, or do some skip Rotary, Printing or Stitching?
11. Counter and sensor model on each of the four machines (photo of the labels). Wi-Fi coverage at each machine.
12. Should rejected pieces be tracked by reason?
13. English only, or Hindi as well?
14. Installed-from-browser app (current) or a store app?

---

## 16. Known gaps and risks

Ordered by how much they matter before real use.

### 16.1 Role enforcement

Only three owner-only rules exist. A floor operator can currently edit rates or receive goods. Once the client answers question 4, tighten RLS per table by role using `my_role()`, and hide screens to match. Keep enforcement in the database; UI checks alone are not enough.

### 16.2 Stock checks are not atomic

Dispatch, reel use and loose use read the balance in the server action and then insert. Two simultaneous requests can both pass and drive stock negative. Likewise `createOrder`, `orderShortPaper` and `receiveGoods` insert a header then lines in two calls, with a compensating delete on failure. Move each into a single Postgres function that locks and checks inside one transaction.

### 16.3 Paper can be issued twice

"Issue paper as per recipe" has no guard against a second press on the same job; it will take the recipe quantity out again if stock allows. Either block it when `paper_issued_kg > 0` or make it issue only the difference.

### 16.4 Finishing does not require the stages

A job can be finished with any good quantity as soon as no stage is running, even if no stage was ever started, and the quantity is not compared with the bundling count or the job quantity. This was left open because we do not know whether every box goes through every stage (question 10).

### 16.5 No edit or undo

Customer POs, dispatches, receipts, invoices and stock movements cannot be edited or reversed from the app. Corrections today mean an opposite movement (stock) or a database edit (everything else). There is no audit trail beyond `created_by` and `created_at` on some tables.

### 16.6 Supplier email

`mailto:` depends on the phone having a mail app set up, sends from whoever is holding the phone, and "Mark as sent" is on trust. A server-side send needs a mail provider and a sender address from the client.

### 16.7 Forms lose input on refusal

Every form except sign-in and new PO clears when the server refuses it. Convert the longer ones (goods receipt, invoice, PO line, stage end) to the return-an-error pattern used by `createOrder`.

### 16.8 Smaller items

- No pagination or search on any list.
- No delete policy on the invoices bucket; a wrongly attached file stays.
- `v_job_stages` assumes one machine per stage.
- Line rates are copied at PO entry; there is no way to override a rate on a PO line.
- No print layouts.
- Timer refresh, not realtime; a counter screen can be up to 10 s behind.
- Nothing is committed to git and there is no remote, CI or backup of the repo.

---

## 17. Suggested order of work

1. **Commit and push** to a private remote.
2. **Go live on a cloud Supabase project** and a host, with the owner's login, so the client can start entering items.
3. **Load masters** with the client: items, recipes, suppliers, staff; enter reel weights.
4. **Make stock writes atomic** (16.2) and guard double paper issue (16.3) before more than one person uses it.
5. **Roles** (16.1) once question 4 is answered.
6. **Bench-test one ESP32** on one machine for a shift, then fit the other three.
7. **Playwright suite** in the repo covering the 25-step flow.
8. Then by client priority: edit and cancel for POs and receipts, server-sent supplier email, print layouts, Hindi, customer PO intake from email.

---

## 18. Glossary

| Term | Meaning |
|---|---|
| BF | Burst factor — paper strength grade |
| GSM | Grams per square metre — paper weight |
| Reel | A roll of paper, identified by BF + GSM + width + colour |
| Ply | Number of paper layers in the board (3, 5, 7) |
| Kraft | Brown unbleached paper |
| RM | Raw material |
| FG | Finished goods |
| PO | Purchase order — "customer PO" is an order received, "supplier PO" is an order placed |
| Job card (JC) | Instruction to make a quantity of one item |
| GRN | Goods received note — the record of a delivery from a supplier |
| Challan | Delivery note that travels with a dispatch |
| Ticket | A recorded supplier problem: not received, defect or rate issue |
| Recipe | Paper needed per layer to make 1,000 boxes of an item (bill of material) |
| RS4 | The printing/slotting machine at stage 5 |
| W.F.I | Water for injection — a section inside a pharma plant |
| Bundle | A tied stack of 10, 50 or 100 boxes |
| nos | Numbers — unit for countable loose material |
