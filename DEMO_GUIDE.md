# Pasupati Corrugated Industry — Complete App Context & Client Demo Guide

Hand this document to anyone giving a walkthrough of the **Pasupati Corrugated Industry** web app. It explains what the app does, how every screen and role works, what real company data is loaded, and gives a step-by-step live demo script.

---

## 1. Quick Access & Demo Logins

- **Company:** **Pasupati Corrugated Industry** · Khudiram Pally, Eastern By-Pass Sevoke Road, Siliguri – 734 006 · GST No: `19AATFP9099H1Z4`
- **Live Demo URL:** https://pashupati-demo.vercel.app
- **Source Code (GitHub):** https://github.com/saphirescape-hue/pashupati-industries
- **Designed for:** Mobile / Phone-first (`<= 430px` single-column layout — looks like a native mobile app on phones and opens centered in a phone frame on laptops; Printable Letterhead POs expand cleanly for A4 PDF printing).

### Demo Accounts (Password for all: `pashupati123`)
| Name | Role | Email | What they can see & do |
|---|---|---|---|
| **Amit Agarwal** | **Owner** | `owner@pashupati.local` | Sees everything **+ gives PO approvals**, edits machine counters, manages staff roles, loads/resets data. |
| **Aman Agarwal** | **Owner** | `aman@pashupati.local` | Sees everything **+ gives PO approvals**, edits machine counters, manages staff roles, loads/resets data. |
| **Bina Agarwal** | **Management** | `bina@pashupati.local` | **Sees everything** (Customer POs, `PCI/RMO/26-27/xxx`, item rates, supplier invoices & payables inside orders, printable letterhead PO), **without PO approval** or admin reset rights. |
| **Office Staff** | **Office** | `office@pashupati.local` | Clean operations view focused on **Item Code, Description & Quantities**: orders dispatch, job cards, stock ledger, incoming material check-in. **Cannot see** PO numbers, rates, or payables. |
| **Storekeeper** | **Store** | `store@pashupati.local` | Same clean operations view: RM paper reels, FG boxes, loose stock, dispatches, GRN check-in, and low-stock alerts. **Cannot see** PO numbers, rates, or payables. |
| **Shop Floor** | **Shop Floor** | `floor@pashupati.local` | Same clean operations view: runs Job Cards across the 7 machines, types counter readings, finishes jobs into FG stock. **Cannot see** PO numbers, rates, or payables. |

> **Tip during the demo:** You do **not** need to sign out to switch users! Tap the **User pill** (`Amit ▼`) in the top-right header to switch instantly between **Amit Agarwal**, **Aman Agarwal**, **Bina Agarwal**, **Office**, **Store**, and **Shop Floor**. Each switch logs into a real database session with real permissions.

---

## 2. What This Application Does (30-Second Pitch)

**Pasupati Corrugated Industry Ops** replaces scattered registers, WhatsApp messages, and spreadsheets with one phone-first app:

1. **Customer Orders → Dispatch:** Track demand across **Alkem Health Science**, **Zydus Wellness Products Limited**, and **SBL Pvt. Limited**; see instantly what is ready in Finished Goods (`FG`), what is in production (`Prod`), and what needs a Job Card (`Need JC`).
2. **Job Cards & 7 Production Stages:** Auto-check Raw Material (`RM`) Kraft paper availability against each box's multi-layer recipe, then run jobs across all 7 machines (**Corrugation → Paper Cutting → Pasting → Rotary → RS4 & Printing → Stitching → Bundling**).
   - **Corrugation:** `1 count = 1 sheet (2-ply paper)`
   - **Paper Cutting:** `1 count = 1 single paper sheet`
   - **RS4 & Printing:** `1 count = 1 box printed`
   - **Pasting & Bundling:** Configurable `pcs/count` multiplier (Bundling set to `10 pcs/bundle` matching `1BDLx10pcs`).
3. **Stock Ledgers (`RM` & `FG`) with Dual Red Alerts:** Track **RM Paper Reels** (72 Kraft specs including half-inch widths like `38.5″`, `39.5″`, `40.5″`, `43.5″`, `47.5″`, `51.5″`), **FG Boxes** (all **168 real items** from `StkGrpSum_Split`), and **RM Loose Materials** (Stitching Wire, Gum Powder, Strapping Rolls, Machine Oil & Mobile).
   - Paper reels trigger automatic red alerts when **either** reel count drops below **`2 reels`** **or** weighed stock drops below **`500 kg`** (customizable per spec).
4. **Supplier Purchasing, Printable Matrix PO & GRN:**
   - Official PO numbering (`PCI/RMO/26-27/047`) with a **Print / Save PDF Official Letterhead PO** that automatically pivots Kraft paper lines into the exact **Reel Size in Inch × Paper Grade (`18BF/120GSM`, `20BF/150GSM`, `20BF/180GSM`) matrix with Tonnage totals** and GSTIN `19AATFP9099H1Z4`.
   - Store checks in arriving trucks via **GRN** (automatically updating RM stock and opening an issue **Ticket** on defects, shortages, or rate issues).
5. **Strict Role Privacy:**
   - **Payable amounts, invoices, and payment deadlines** appear **only inside the specific Supplier PO** (`/purchase/[id]`) and **only for Owner & Management**—never on Today, Alerts, or list pages.
   - **PO numbers & rupee rates** are hidden from Office, Store, and Shop Floor, who see **Item Code, Description, and Quantities**.
   - **PO approvals** are enforced at the database level strictly for **Owner (Amit & Aman Agarwal)** — Bina sees the draft PO and its rates, while the Approve button is clearly locked for Owners only.

---

## 3. Built-In Interactive Help (Tappable Cloud Pop-Ups)

- **Inline `?` tags:** Tap any short tag (`RM`, `FG`, `JC`, `BAL`, `PROD`, `BF`, `GSM`, `GRN`, `BDL`, `MIN`, `QTY`, plus `PO` for Owner/Management) and a floating cloud pop-up explains what it means in plain English.
- **Top-bar `?` Help button:** Opens the **Quick Tag Guide** filtered to the current user's role.

---

## 4. Real Company Data Pre-Loaded

Both the **Clean Real Masters** reset and the **Sample Demo Data** contain the real company masters:
- **168 Real Box / Plate / Partition Items** from `StkGrpSum_Split` (`1200000400`, `PX9387`, `PX10239-01`, `2019690`, `2075020`, `PMCBMC1160`, `RS SHIPPER BOX`, etc., with `10 pcs/bundle` on 5-ply & 7-ply boxes).
- **3 Major Customers / 9 Delivery Units:**
  - **Alkem Health Science:** `Unit-1`, `Unit-2 · W.F.I`, `Unit-2 · Beta`, `Unit-2 · General`, `Unit-3`, `Unit-V`
  - **Zydus Wellness Products Limited:** `Unit-1`, `Unit-2`
  - **SBL Pvt. Limited:** `Main`
- **7 Real Suppliers:** `KRAFT CORPORATION` (with New Delhi address), `KRAFT INDIA`, `KANHA PAPER MILL`, `MANISHA SALES` (Wire), `SANJEEVANI GUM UDYOG` (Gum), `VIJAY ENTERPRISES` (Strapping Rolls), `ASHOK SALES` (Oil, Mobile).
- **72 Kraft Paper Specs:** Original 54 RM Stock Register specs (225 opening reels) + 18 additional widths from `PCI/RMO/26-27/047` (`38.5″`, `39.5″`, `40.5″`, `43.5″`, `47.5″`, `51.5″`, etc.) with **Min `2 reels` / `500 kg`**.
- **Sample Operational Walkthrough Data:**
  - Active customer orders for Alkem (`ALK/26-27/1042`, `ALK/26-27/1055`), Zydus (`ZYD/26-27/0881`), and SBL (`SBL/26-27/0301`).
  - Live Job Card **`JC-2`** (`2075020`, running on **RS4 & Printing** at start reading `12,400`), **`JC-3`** (`PX9387`, waiting for 20 BF paper), **`JC-1`** (completed), **`JC-4`** (draft).
  - **5 Active Low-Stock Notifications (Bell = `5`):** 2 paper specs at **`1 reel`** (below **`2 reels`** red alert!), 2 FG boxes (`PX10239-01`, `2075020`), and 1 loose material (`Strapping Rolls`).
  - **Real Sample Supplier PO `PCI/RMO/26-27/047`** (`KRAFT CORPORATION`) with all **19 matrix lines (`46 Ton` 18BF/120GSM + `11 Ton` 20BF/150GSM + `8 Ton` 20BF/180GSM = `65 TONNE`)**, 1 open rate ticket, and 2 supplier invoices inside the order (1 overdue, 1 on track).
  - **`PCI/RMO/26-27/048`** (`SANJEEVANI GUM UDYOG`, Sent — ready for GRN check-in).
  - **`PCI/RMO/26-27/049`** (`KANHA PAPER MILL`, **Draft** linked to `JC-3` — ready to demo Amit/Aman approval vs. Bina view-only).

---

## 5. Step-by-Step 5-Minute Client Walkthrough Script

### Step 1 — Start on **Today** as **Amit Agarwal (Owner)** (30 sec)
- Open https://pashupati-demo.vercel.app and sign in as `owner@pashupati.local` / `pashupati123`.
- Point out the clean operational dashboard (**no financial/payable clutter**), Bell = **`5`**, and tap **`?`** in the header to show the **Quick Tag Guide**.

### Step 2 — Show **3-Tier Role Access** Live (60 sec)
1. Tap **`Amit ▼`** → switch to **Bina Agarwal (Management)**:
   - Open **More → Supplier Purchase Orders → `PCI/RMO/26-27/049`** (Draft).
   - **Say:** *"Bina sees everything—PO numbers, rates, invoices, and payables—but notice the Approve button is locked: only Amit or Aman can approve POs."*
2. Switch **`Bina ▼`** → **Storekeeper (Store)** → tap **Orders**:
   - **Say:** *"Store, Office, and Shop Floor never see PO numbers, customers, rates, or payables—only **Item Code, Description, and Quantities**."*
   - Tap **`Bal ?`** on any card to show the cloud explanation pop-up.
3. Switch back to **Amit Agarwal (Owner)**.

### Step 3 — Official Printable Matrix PO (`PCI/RMO/26-27/047`) & Order-Only Payables (60 sec)
- Open **More → Supplier Purchase Orders → `PCI/RMO/26-27/047`** (`KRAFT CORPORATION`).
- Show the red **Payment deadline alert** & supplier invoices strictly inside this PO.
- Tap **Print / View Official Letterhead PO** → show the exact **Pasupati Corrugated Industry** letterhead, **Reel Size × Grade matrix (`46 Ton` / `11 Ton` / `8 Ton` = `65 TONNE`)**, GSTIN `19AATFP9099H1Z4`, and **Print / Save PDF** button.

### Step 4 — Dispatch Boxes & Live Low-Stock Alert (45 sec)
- Tap **Orders** → open `PO ALK/26-27/1042 · 1200000400` (`In FG: 850`, min `500`).
- Dispatch **`400` pcs** → FG drops to `450`, instant amber **Low stock alert** flashes, Bell jumps **`5 → 6`**.

### Step 5 — Live Job Card & Machine Counters (45 sec)
- Tap **Jobs → `JC-2`** (`2075020`, running on **RS4 & Printing** — `1 count = 1 box printed`).
- Enter **End reading `13900`** and **Rejected `10`** → live preview calculates **`1,490 good pcs`** → tap **End stage**.
- Show **More → Machines & Counters** to point out **Corrugation** (`1 count = 1 sheet of 2-ply paper`), **Paper Cutting** (`1 count = 1 single paper sheet`), and **RS4 & Printing** (`1 count = 1 box printed`).

### Step 6 — **Stock (`RM` & `FG`)** with **Min 2 Reels** Red Alert (30 sec)
- Tap **Stock** → point out **`RM — Raw Material (Paper Reels)`**, **`Min 2 reels / 500 kg`**, and filter by **Low** to show the 2 paper specs at `1 reel` triggering the red alert.
- Tap **More → Box Items & Recipes** to show all **168 real items** from their sheet searchable in real time.

---

## 6. Resetting Before or After a Client Meeting
1. Switch to **Amit Agarwal** or **Aman Agarwal** (`Owner`).
2. Go to **More → Account & Prototype**:
   - **Load sample demo data** → restores the clean walkthrough dataset (168 real items + sample orders/jobs/`PCI/RMO/26-27/047`) in ~2 seconds.
   - **Reset to clean real masters** → wipes sample orders/jobs/POs while keeping all **168 real items**, **3 customers / 9 units**, **7 suppliers**, **72 paper specs**, and **225 opening unweighed reels** ready for live factory use.
