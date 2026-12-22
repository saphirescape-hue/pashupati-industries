# Pashupati Industries — Complete App Context & Client Demo Guide

Hand this document to anyone giving a walkthrough of the **Pashupati Industries** web app. It explains what the app does, how every screen and role works, what sample data is loaded, and gives a step-by-step live demo script.

---

## 1. Quick Access & Demo Logins

- **Live Demo URL:** https://pashupati-demo.vercel.app
- **Source Code (GitHub):** https://github.com/saphirescape-hue/pashupati-industries
- **Designed for:** Mobile / Phone-first (`<= 430px` single-column layout — looks like a native mobile app on phones and opens centered in a phone frame on laptops).

### Demo Accounts (Password for all: `pashupati123`)
| Role | Email | What they can see & do |
|---|---|---|
| **Owner** | `owner@pashupati.local` | Full access: Customer PO numbers, Supplier PO IDs (`PP-1`), item rates (`₹/pc`), supplier bills & payable deadlines (inside the order), PO approvals, machine settings, staff roles, demo data reset. |
| **Office** | `office@pashupati.local` | Operations view focused on **Item Code, Description & Quantities**: orders dispatch, job cards, stock ledger, receiving deliveries. **Cannot see** PO numbers, `PP-` IDs, rates, or payable amounts. |
| **Store** | `store@pashupati.local` | Same clean operational view: manages RM reels, FG boxes, loose materials, dispatches, incoming deliveries (GRN), and low-stock alerts. **Cannot see** PO numbers, rates, or payable amounts. |
| **Shop Floor** | `floor@pashupati.local` | Same clean operational view: runs Job Cards across the 7 production stages, types machine counter readings, finishes jobs into FG stock. **Cannot see** PO numbers, rates, or payable amounts. |

> **Tip during the demo:** You do **not** need to sign out to switch users! Tap the **Role pill** (`Owner ▼`) in the top-right header to switch instantly between **Owner**, **Office**, **Store**, and **Shop Floor**. Each switch logs into a real database session with real permissions.

---

## 2. What This Application Does (30-Second Pitch)

**Pashupati Industries** replaces scattered paper registers, WhatsApp messages, and spreadsheets for a corrugated box manufacturing factory with one simple phone-first app:

1. **Customer Orders → Dispatch:** Track customer orders, see instantly what is ready in Finished Goods (`FG`), what is in production (`Prod`), and what still needs a Job Card (`Need JC`).
2. **Job Cards & 7 Production Stages:** Auto-check Raw Material (`RM`) Kraft paper availability against each box's multi-layer recipe before starting production, then track output across all 7 factory machines (**Corrugation → Paper Cutting → Pasting → Rotary → RS4 & Printing → Stitching → Bundling**).
3. **Stock Ledgers (`RM` & `FG`) with Automatic Low-Stock Alerts:** Track **RM Paper Reels** (both reel count and kg), **FG Boxes** (pcs & bundles), and **RM Loose Materials** (stitching wire, gum powder, printing ink). Every ledger supports minimum stock limits (e.g., default **3 reels** and **500 kg** for paper) and fires automatic notifications in the top-bar Bell (`🔔`) when stock drops below minimum—and auto-clears once restocked.
4. **Supplier Purchasing, GRN & Tickets:** Owner creates & approves supplier POs; Store checks in arriving trucks via **GRN** (automatically updating RM stock and opening an issue **Ticket** if anything is defective, short, or wrongly billed).
5. **Strict Role Privacy:** Financial details (payable amounts, supplier invoices, payment deadlines) are visible **only to the Owner** and **only inside the specific Purchase Order**—never on dashboards or other screens. Customer/Supplier PO numbers and item rates are also hidden from Store, Office, and Shop Floor so staff focus strictly on **Item Code, Description, and Quantities**.

---

## 3. Built-In Interactive Help (Tappable Cloud Pop-Ups)

To ensure factory staff never get confused by abbreviations:
- **Inline `?` tags:** Every short tag on screen (`RM`, `FG`, `JC`, `BAL`, `PROD`, `BF`, `GSM`, `GRN`, `BDL`, `MIN`, plus `PO` and `PP` for Owner) has a subtle **`?`** icon right next to it. **Tap any `?` tag** and a small cloud-like pop-up explains what it means in plain English.
- **Top-bar `?` Help button:** Tapping the **`?`** icon in the top header opens the **Quick Tag Guide** with every abbreviation visible to the current role.

### Tag Reference Cheat Sheet
| Tag | Full Name | Plain-English Meaning | Visible To |
|---|---|---|---|
| **RM** | Raw Material | Unprocessed inputs: Kraft paper reels, stitching wire, gum powder, printing ink. | Everyone |
| **FG** | Finished Goods | Completed corrugated boxes ready in store for customer dispatch. | Everyone |
| **JC** | Job Card | Factory production ticket (e.g. `JC-2`) tracking one batch through the 7 machines. | Everyone |
| **BAL** | Balance Remaining | Pieces left to dispatch (`Ordered − Sent`). | Everyone |
| **PROD** | In Production | Pieces currently queued or running on active job cards. | Everyone |
| **GRN** | Goods Receipt Note | Store check-in record when supplier material arrives at the gate. | Everyone |
| **BF** | Bursting Factor | Strength grade of Kraft paper (e.g. `18 BF`, `20 BF`). Higher = stronger box. | Everyone |
| **GSM** | Grams per Sq. Meter | Weight/thickness of Kraft paper (e.g. `100`, `120`, `150`, `180`, `200 GSM`). | Everyone |
| **BDL** | Bundle Size | Folded boxes strapped in one standard bundle (e.g. `50 pcs/bundle`). | Everyone |
| **MIN** | Minimum Stock | Alert threshold — dropping below triggers a low-stock notification. | Everyone |
| **PO** | Customer Purchase Order | Official customer order (e.g. `PO ALK/2026/1042`). | **Owner only** |
| **PP** | Supplier Purchase Order | Order sent to a paper mill/supplier (e.g. `PP-1`). | **Owner only** |

---

## 4. Screen-by-Screen Guide

### Bottom Navigation (5 Tabs)
1. **Today (`/`)** — Live factory pulse:
   - Operational tiles: Pending items/PO lines, Ready to dispatch, Need JC, Jobs running, Low stock alerts, Open tickets (+ *Supplier POs to approve* for Owner only).
   - **No payable amounts or financial clutter** appear on Today.
   - **On the machines now:** Shows which machine is actively running which box item & target quantity.
2. **Orders (`/orders` & `/orders/[id]`)** — Customer demand & dispatch:
   - Filter by **Open**, **Ready**, **Need JC**, or **All**.
   - **Owner view:** Shows Customer PO number (`PO ALK/2026/1042`), customer & plant/unit, PO date, item rate (`₹/pc`), and `+ New customer PO`.
   - **Staff view (Office / Store / Floor):** Hides PO number, customer name, PO date, and rate — highlights **Item Code**, **Item Description**, and the 5-number quantity strip (**Order · Sent · Bal · Prod · FG**).
   - Inside an order (`/orders/[id]`): Staff/Owner can **Dispatch pieces** (deducts from FG stock immediately) or **Make job card** for any shortfall.
3. **Jobs (`/jobs` & `/jobs/[id]`)** — Production & 7 stages:
   - Shows **Item Code**, **Job Card (`JC-2`)**, **Description**, **Target Qty**, **RM Issued**, and **Finished FG**.
   - **Owner** sees linked customer PO & linked supplier POs (`PP-3`) plus one-tap **Order short paper (draft PO)**. **Staff** see only item details, RM paper check, and production actions (zero PO IDs).
   - **RM Paper Check:** Compares the box's multi-layer recipe against weighed RM reel stock. If any layer is short, starting the job automatically marks it **Waiting for material**. If paper is available, tap **Issue paper as per recipe** to deduct RM kg in one tap.
   - **7 Production Stages:** Corrugation, Paper Cutting, Pasting, Rotary, RS4 & Printing, Stitching, Bundling.
     - Machines with counters (Paper Cutting, Pasting, RS4 & Printing, Bundling) let operators type **Start** and **End** readings and preview `(End − Start) × Pieces/count − Rejected` live before saving. (In prototype mode, readings are typed manually instead of requiring ESP32 hardware.)
     - Machines without counters (Corrugation, Rotary, Stitching) take direct good & rejected counts.
   - **Finish Job:** Adds finished good pieces directly into **FG** stock.
4. **Stock (`/stock` & `/stock/paper/[id]`)** — All 3 ledgers under clear **RM** & **FG** headings:
   - **RM Reels (`RM — Raw Material (Paper Reels)`):** 54 Kraft paper specs (`18 BF` & `20 BF`, `100–200 GSM`, `27″–62″`). Tracks reels in/used/balance, kg in/used/balance, unweighed reels (with one-tap weigh-in), and dual minimum thresholds (**default 3 reels & 500 kg**).
   - **FG Boxes (`FG — Finished Goods (Ready Boxes)`):** Tracks pcs, bundles, and editable minimum FG pieces per box item.
   - **RM Loose (`RM — Raw Material (Loose Stock)`):** Tracks stitching wire, corrugation gum powder, printing ink, with inline movement entry and editable minimum stock.
5. **More (`/more`)** — Masters & modules:
   - **Low-Stock Alerts (`/alerts`):** Also accessible via the top-bar **Bell (`🔔`)**. Shows unread stock alerts (`Mark read` / `Mark all read`) and every RM reel, FG box, or loose material currently below minimum.
   - **Box Items & Recipes (`/items` & `/items/[id]`):** Catalog of boxes (ply, dimensions, bundle size, min FG stock, multi-layer RM paper recipe). Selling rate (`₹/pc`) is visible & editable for **Owner only**.
   - **Supplier Purchase Orders (`/purchase` & `/purchase/[id]`):**
     - **Owner** sees `PP-1`, `PP-2`, `PP-3`, creates draft POs, approves drafts (enforced by database trigger—non-owners cannot approve!), emails/sends POs, and **inside the specific PO (`/purchase/[id]`)** sees Order Value / Invoiced / Payable, **Supplier Invoices with Payment Deadlines (`due_date`)**, and **urgent overdue / due-within-3-days deadline alerts** right inside that order.
     - **Staff** see this menu as **Incoming Material (GRN)** — no `PP-` IDs, no rates, no invoices, no payable amounts — just material names, ordered vs accepted quantities, and **Receive goods (GRN)**.
   - **Receive Goods (`/purchase/[id]/receive`):** Store checks in reels/kg/loose qty and marks each line `OK`, `Not received`, `Defect`, or `Rate issue`. `OK` and `Rate issue` add stock immediately; any non-OK status automatically opens a **Ticket**.
   - **Tickets (`/tickets`):** Tracks receipt issues and resolution remarks. (Supplier name & `PP-` link are Owner-only.)
   - **Machines (`/machines`):** Shows all 7 machines, live running job, and Owner-only `Pieces per count` multiplier (e.g., Bundling = `50 pcs/count`).
   - **Owner-only Masters:** **Suppliers (`/suppliers`)**, **Customers & Units (`/customers`)**, **Staff & Roles (`/staff`)**, plus **Load sample demo data** & **Reset prototype to baseline seed** on `/more`.

---

## 5. What Is Pre-Loaded in the Sample Demo Data

Before your meeting, ensure the sample dataset is loaded (see Section 7). It comes pre-populated with realistic Pashupati Industries data:

- **Customers & Plants:** Alkem (11 units/sections) & Zydus (2 units) = 13 delivery plants.
- **Box Items (5):**
  - `ALK-100ML-5P` (Alkem 100 ml Bottle Shipper — 5 ply, FG: **850 pcs**, Min: **500 pcs**)
  - `ALK-BETA-500` (Alkem Beta Capsule Master Carton — 5 ply, FG: **400 pcs**, Min: **500 pcs** → *Low!*)
  - `ALK-WFI-10L` (Alkem W.F.I 10L Heavy Shipper — 5 ply, FG: **0 pcs**)
  - `ZYD-TAB-500` (Zydus Tablet Strip Shipper — 3 ply, FG: **1,200 pcs**, Min: **600 pcs**)
  - `ZYD-SYR-200` (Zydus 200 ml Syrup Carton — 5 ply, FG: **0 pcs**, Min: **300 pcs** → *Low!*)
- **Customer Orders (4):**
  - `ALK/2026/1042` (Alkem Unit 2 General — partial dispatch already done; `800 pcs` of `ALK-100ML-5P` ready to dispatch)
  - `ZYD/2026/0881` (Zydus Unit 1 — tablet cartons ready in FG; syrup cartons running on `JC-2`)
  - `ALK/2026/1055` (Alkem Unit 3 W.F.I — waiting on `JC-3` due to heavy 20 BF paper shortage)
  - `ZYD/2026/0860` (Completed earlier order)
- **Job Cards (4):**
  - `JC-1` (`ALK-100ML-5P`, `1,250 pcs`) — Completed across all stages
  - `JC-2` (`ZYD-SYR-200`, `1,500 pcs`) — **Live on RS4 & Printing** (start reading `12,400`)
  - `JC-3` (`ALK-WFI-10L`, `2,500 pcs`) — **Waiting for material** (20 BF 180 & 200 GSM paper short)
  - `JC-4` (`ALK-100ML-5P`, `600 pcs`) — Draft stock job
- **RM & Loose Stock + 5 Active Low-Stock Notifications (Bell = `5`):**
  - 54 Kraft paper specs (10 weighed, 44 unweighed opening reels).
  - 2 low paper specs: `20 BF · 180 GSM · 40″ Kraft` (`2 reels / 320 kg`, below `3 reels & 500 kg`) and `20 BF · 200 GSM · 40″ Kraft` (`1 reel / 290 kg`, below `3 reels & 500 kg`).
  - 2 low FG boxes (`ALK-BETA-500` and `ZYD-SYR-200`).
  - 1 low loose material: `Flexo Printing Ink (Black)` (`14 nos` vs min `15 nos`).
- **Supplier POs (3) & Tickets (1):**
  - `PP-1` (`Shree Krishna Kraft Mills`, Part received) — has **2 supplier invoices** inside the order: one **2 days overdue (`₹33,400` payable)** and one **12 days left (`₹11,400`)**, plus **1 open Rate Issue ticket**.
  - `PP-2` (`Gujarat Packaging Consumables`, Sent — ready to demo **Receive goods (GRN)**) — has 1 invoice **due in 2 days (`₹12,950` payable)** inside the order.
  - `PP-3` (`Navrang Paper & Board Co.`, **Draft** linked to `JC-3`) — ready to demo **Owner-only approval**.

---

## 6. Step-by-Step 5-Minute Client Walkthrough Script

Follow these 6 steps in order for a smooth, impressive demo:

### Step 1 — Start on **Today** as **Owner** (30 sec)
- Open https://pashupati-demo.vercel.app and sign in as `owner@pashupati.local` / `pashupati123`.
- **Say:** *"This is the Owner's morning dashboard on their phone—pending orders, boxes ready to dispatch, jobs running on machines right now, low-stock alerts, open receipt tickets, and supplier POs waiting for approval. Notice there's zero financial/payable clutter on the home screen."*
- Tap the **`?`** icon in the top header to show the **Quick Tag Guide**, then close it.

### Step 2 — Show **Role Privacy** Live (45 sec)
- Tap **`Owner ▼`** in the top-right → switch to **Shop Floor** (or **Store**).
- Tap **Orders** in the bottom bar.
- **Say:** *"Look at how clean this is for Store, Office, and Shop Floor—no customer PO numbers, no customer names, no rupee rates, and no payable info anywhere. They only see what they need to do their job: **Item Code, Item Description, and Quantities**."*
- Tap any **`?`** tag right on the card (like **`Bal ?`** or **`FG ?`**) to pop open the cloud explanation bubble!
- Switch **`Shop Floor ▼`** back to **Owner** → point out how `PO ALK/2026/1042` and customer details immediately reappear for the Owner.

### Step 3 — Dispatch Boxes & Trigger an Instant Low-Stock Alert (60 sec)
- Still on **Orders** as Owner, tap `PO ALK/2026/1042 · ALK-100ML-5P`.
- Notice `In FG: 850` (minimum FG stock is `500 pcs`).
- Under **Dispatch**, type **`400`** pcs, enter challan `CH-2026-125`, and tap **Dispatch pieces**.
- **Point out what happens instantly:**
  1. Balance drops `800 → 400`, FG drops `850 → 450`.
  2. An amber **Low stock alert** banner flashes immediately (`ALK-100ML-5P dropped to 450 pcs, min 500 pcs`).
  3. The top-bar **Bell (`🔔`)** jumps from **`5` → `6`**.
- Tap the **Bell (`🔔`)** to show all low-stock alerts across RM Reels, FG Boxes, and Loose Materials in one screen.

### Step 4 — Live Shop-Floor Job Card & Manual Counter Preview (60 sec)
- Tap **Jobs** in the bottom bar → open **`JC-2`** (`ZYD-SYR-200`, running on **RS4 & Printing**).
- Scroll to **5. RS4 & Printing** (highlighted live, Start reading `12,400`).
- Type **End counter reading: `13900`** and **Rejected: `10`**.
- **Point out:** The live preview immediately calculates **`1,490 good pcs`** (`(13,900 − 12,400) × 1 − 10`). Tap **End stage**.
- **Say:** *"For the prototype, operators type the counter number directly—no ESP32 hardware needed yet—and the exact same multiplier math (`50 pcs/count` on Bundling) works automatically."*
- Optionally go back to **Jobs** and open **`JC-3`** (`Waiting for material`) to show the red **Short kg** RM paper check and the 1-tap linked supplier PO (`PP-3`).

### Step 5 — **Stock Ledger (`RM` & `FG`)** with Dual Minimums (45 sec)
- Tap **Stock** in the bottom bar.
- Point out the **`RM — Raw Material (Paper Reels)`** heading (tap **`RM ?`** or **`BF ?`** / **`GSM ?`** to show the cloud pop-ups) and the **`Min 3 reels / 500 kg`** threshold on every paper spec.
- Tap the **Low** filter pill to show the 2 low paper specs (`2 reels / 320 kg` and `1 reel / 290 kg`).
- Tap **FG Boxes** and **RM Loose** tabs to show all three ledgers follow the same clean layout with editable minimum thresholds.

### Step 6 — Supplier PO, Owner-Only Approval & Order-Only Payable Deadlines (60 sec)
- Tap **More → Supplier Purchase Orders**.
- **Say:** *"Notice no payable amounts or bill values leak onto the list screen."*
- Tap **`PP-1`** (`Shree Krishna Kraft Mills`):
  - **Point out:** Inside the order itself (Owner only!), you see the red **Payment deadline alert** (`SKKM/26-27/412 — ₹33,400 — 2d overdue`), the **Order value / Invoiced / Payable** strip, and each supplier invoice with its **Deadline date**, countdown badge (`2d overdue` / `12d left`), and **Record payment / edit deadline** form.
- Go back and tap **`PP-3`** (Draft PO):
  - Tap **Approve PO (Owner)** to demonstrate Owner approval (and mention that if someone switches to Office/Store, approval and invoices are blocked at both UI and database level).
- Optional bonus: Open **`PP-2`** → tap **Receive goods (GRN)** to show store check-in & automatic ticket creation on defects/rate issues.

---

## 7. Resetting Before or After a Client Meeting

After practicing or finishing a walkthrough, reset the demo cleanly in 2 clicks:
1. Ensure you are switched to **Owner** in the top-right header.
2. Go to **More** (bottom-right tab) → scroll to **Account & Prototype**:
   - Tap **Load sample demo data** → restores the exact clean walkthrough dataset (5 low-stock alerts, live `JC-2`, draft `PP-3`, overdue invoice inside `PP-1`, etc.) in ~2 seconds.
   - *(Only if starting fresh for real factory onboarding)* Tap **Reset prototype to baseline seed** → wipes all demo orders/jobs/POs and keeps only the clean 13 plants, 7 machines, 54 Kraft paper specs, and 225 opening unweighed reels.

---

## 8. Common Client Questions & Quick Answers

- **"Can Store or Shop Floor staff see our buying rates, supplier invoices, or customer PO numbers?"**
  No. Customer PO numbers, Supplier `PP-` numbers, item selling rates, supplier rates, and payable/invoice details are hidden from Office, Store, and Shop Floor—and invoice files & payment updates are also blocked server-side for non-Owners.
- **"Where do I see pending supplier payments and deadlines?"**
  Strictly inside each **Supplier Purchase Order** (`More → Supplier Purchase Orders → PP-1`), visible only to the **Owner**, with automatic overdue / ≤ 3-day deadline alerts right at the top of that order.
- **"What triggers a low-stock notification on paper reels?"**
  Either dropping below **3 reels** OR dropping below **500 kg** (both customizable per paper spec, or set to `0` to disable). Finished Goods (`pcs`) and Loose Materials (`kg`/`nos`) also have customizable minimums. Restocking above minimum automatically clears the alert.
- **"Do we need ESP32 sensors right now?"**
  No. The app is built for manual typed counter readings today, using the same `pcs_per_pulse` multipliers, so hardware counters can be plugged in later without changing the workflow.
- **"Does it work on normal Android phones?"**
  Yes—open https://pashupati-demo.vercel.app in Chrome on any phone and tap *Add to Home Screen* for an app-like experience.
