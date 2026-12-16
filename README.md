# Pashupati Industries — Local Prototype

Phone-first operations prototype built from `PRD.md` using Next.js 16, React 19, Tailwind CSS v4, and a local Docker Supabase stack.

## Quick Start

1. Start Docker Desktop, then start local Supabase (migrations + baseline seed):
   ```powershell
   supabase start
   node supabase/seed-users.mjs
   ```
2. Run the web app:
   ```powershell
   cd web
   npm run dev
   ```
3. Open `http://localhost:3000` (best viewed at mobile width `390×844` or inside the built-in `430px` phone shell).

## Demo Accounts (Password: `pashupati123`)

Use the **1-click Role Switcher** in the top-right bar or sign in on `/login`:

- `owner@pashupati.local` — **Owner** (PO approvals, staff roles, machine counter settings, reset)
- `office@pashupati.local` — **Office** (Customer POs, dispatches, job cards, supplier POs, invoices)
- `store@pashupati.local` — **Store** (Paper reels, weighing, loose stock, GRN)
- `floor@pashupati.local` — **Shop Floor** (Production stages & typed counter readings)

## Testing

```powershell
cd web
npm run typecheck
npm run lint
npm run build
npm test
npm run test:e2e
```
