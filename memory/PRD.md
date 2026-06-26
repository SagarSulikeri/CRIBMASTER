# VOLVO Tool Crib, Asset Management & Cost Management System

## Original Problem Statement
Build a comprehensive industrial Tool Crib system for VOLVO manufacturing operations, originally scoped from a ChatGPT discussion (https://chatgpt.com/share/6a3efdc8-f59c-83ee-bf0f-24ce715c4369) covering 10+ modules including consumables/safety/small-tool inventory, fixtures/slings/assets, monthly audits, calibration management, machine downtime tracking, expense dashboards, employee training, and more.

## MVP Scope (Iteration 1 — Completed)
- **Module 1**: Inventory Management (Consumables, Safety, Small Tools)
- **Module 6**: Expense / Management Dashboard
- **Master Data**: Company, Suppliers, Lines, Stations, Brands, Tool Types, Categories, Employees
- **Authentication**: JWT-based custom login (Employee ID + Password)
- **Transactions**: GRN (goods receipt) & Issue logs

## Tech Stack
- Frontend: React 18 (.js), TailwindCSS, Recharts, Phosphor Icons, React Router
- Backend: FastAPI, Motor (async MongoDB), PyJWT, bcrypt
- DB: MongoDB (`volvo_toolcrib`)
- Auth: httpOnly cookie + Bearer token fallback

## User Personas
1. **Administrator** — Full access, manages users, master data, settings
2. **Tool Manager** — Manages inventory, issues stock, GRN
3. **Store Keeper** — Issues stock to production
4. **Maintenance Engineer** — Tools owner; consumes inventory
5. **Production Supervisor** — Approves issues for production lines
6. **Auditor** — Read-only audit access (future)
7. **Viewer** — Read-only dashboards

## Design System (Industrial Dark)
- Background: `#0A0A0A` / surface `#121212` / border `#27272A`
- Accent: VOLVO yellow `#FFC800`
- Typography: Barlow (headings, uppercase), IBM Plex Sans (body), IBM Plex Mono (labels)
- Pill-style colored status badges (Healthy / Low / Critical / Out)

## What's Been Implemented (26 Jun 2026)
- ✅ JWT auth (login, logout, /me, create user) with admin seed
- ✅ Idempotent seeders: admin + 5 employees + 4 lines + 8 stations + 9 brands + 5 tool types + 12 categories + 5 suppliers + 12 items + 40 purchases + 60 issues
- ✅ Inventory CRUD with auto-computed `stock_status`
- ✅ GRN (multi-line) with unique invoice+PO constraint, increases stock, builds purchase history
- ✅ Issue Stock with stock-decrement and line/station tracking
- ✅ Item Details side panel — image, suppliers (aggregated last price + total qty), purchase history
- ✅ Dashboard: 8 KPI cards, monthly trend line, category donut, top suppliers, line consumption, stock value by category, top 10 consumed items
- ✅ Master Data: tabbed UI (Company, Suppliers, Lines, Stations, Brands, Tool Types, Categories, Employees)
- ✅ Transactions log (GRN & Issue tables)
- ✅ Login page with VOLVO industrial hero

## Tested
- Backend pytest suite: **24/24 pass** (auth, items, GRN duplicate detection, issue stock validation, dashboard aggregates, master data CRUD)
- Frontend E2E: login → dashboard → inventory → details → master data → logout — **all flows working**
- Bug fixed in test: `useEffect(refresh, [])` returning a Promise → React TypeError; patched to `useEffect(() => { refresh(); }, [])`

## Prioritized Backlog (Next Iterations)

### P0 (next session)
- Module 2: Fixtures / Slings / Big Assets Register (with QR codes, calibration due dates)
- Module 3: Monthly Audit (line-by-line tool verification with checklist + photo upload)
- Reports: PDF/Excel export of inventory + monthly spend

### P1
- Module 4: Calibration Management (frequency, due alerts, certificate upload)
- Module 5: Machine Downtime / Maintenance log
- Cost per Machine analytics card (line-wise machines built × cost)
- Role-based UI (hide admin actions for Viewer/Operator)
- Brute force lockout & rate limiting on login

### P2
- Module 7: Employee Training matrix
- Module 8: Document Management
- Multi-tenant (multiple plants)
- Mobile-friendly responsive shop-floor view
- Push notifications on critical stock

## Known Limitations
- No password reset / forgot password flow (admin-managed)
- No email/SMS alerts on critical stock
- Reports page deferred to next iteration
- Server.py is monolithic (~960 lines) — split into routers when modules expand
- GRN silently skips invalid lines instead of per-line validation errors
