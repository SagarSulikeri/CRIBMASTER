# VOLVO Tool Crib, Asset Management & Cost Management System

## Original Problem Statement
Build a comprehensive industrial Tool Crib system for VOLVO manufacturing operations, originally scoped from a ChatGPT discussion (https://chatgpt.com/share/6a3efdc8-f59c-83ee-bf0f-24ce715c4369) covering 10+ modules including consumables/safety/small-tool inventory, fixtures/slings/assets, monthly audits, calibration management, machine downtime tracking, expense dashboards, employee training, and more.

## Implementation Status (as of 26 Jun 2026)

### ✅ Phase 1 (MVP) — DELIVERED
- **Authentication** (JWT custom login with rate-limiting now in Phase 2)
- **Module 1**: Inventory Management (Consumables, Safety, Small Tools)
- **Module 6**: Expense / Management Dashboard
- **Master Data**: Company, Suppliers, Lines, Stations, Brands, Tool Types, Categories, Employees
- **Transactions**: GRN (multi-line) & Issue logs

### ✅ Phase 2 — DELIVERED
- **🏢 Multi-Tenancy (FULL)** — Tenant model, JWT carries `tenant_id`, all collections scoped by tenant, SuperAdmin can create/switch tenants via sidebar UI, header-based override (`X-Tenant-Id`)
- **🔔 In-App Notifications** — Bell icon with red/yellow severity badges, alert drawer showing critical/low stock + overdue/due-soon calibrations, auto-refresh every 30s, click-to-navigate
- **Module 2**: Assets Register (Fixtures · Slings · Big Assets · Machines) — with **QR code generation** (base64 PNG embedded), calibration tracking (Valid / Due Soon / Overdue / Not Required), asset detail panel with calibration + downtime history
- **Module 3**: Monthly Audit — Line-wise stock verification, full-screen workspace with per-item Actual vs Expected, **photo evidence upload** (camera/file → base64), Match/Variance pills, audit summary cards
- **Module 4**: Calibration Management — Record certificates, auto-compute next-due-date based on frequency, Pass/Fail tracking
- **Module 5**: Machine Downtime — Log incidents (Mechanical/Electrical/Tool/Material/Operator), cost impact tracking, filter by line/category, denormalized machine info
- **Module 7**: Training Matrix — Employee-grouped courses (Safety/Technical/Quality/Compliance), auto-expire based on `valid_until`, scores
- **Module 8**: Document Management — Upload SOPs/Drawings/Certificates/Manuals/Policies (base64, max 5MB), tags, download
- **📊 Cost-per-Machine Card** on Dashboard (consumable cost + downtime cost per line)
- **📥 Excel Exports** — Inventory, Purchases, Issues, Assets (openpyxl-generated XLSX)
- **🔒 Login Rate-Limiting** — 5 failed attempts → 15-min lockout (429), reset on success
- **🎭 Role-Based UI** — SuperAdmin sees tenant switcher + "Create New Tenant"; Administrator-only routes properly guarded server-side
- **📱 Mobile-Friendly** — Dense tables horizontally scroll, dark theme renders crisp on small screens

## Tech Stack
- **Frontend**: React 18, TailwindCSS, Recharts, Phosphor Icons, React Router 6
- **Backend**: FastAPI, Motor (async MongoDB), PyJWT, bcrypt, qrcode[pil], openpyxl, reportlab
- **DB**: MongoDB (`volvo_toolcrib`) — collections: users, tenants, items, purchases, grns, issues, assets, calibrations, audits, downtimes, trainings, documents, suppliers, lines, stations, brands, tool_types, categories, company_settings
- **Auth**: httpOnly cookie + Bearer token fallback, JWT with `sub`, `employee_id`, `role`, `tenant_id`

## User Personas / Roles
1. **SuperAdmin** — Cross-tenant access, can create/delete tenants, switch context
2. **Administrator** — Full access within tenant, manages users, master data, settings
3. **Tool Manager** — Inventory, assets, calibration, downtime
4. **Store Keeper** — Issues stock to production, GRN
5. **Maintenance Engineer** — Downtime, calibration, assets
6. **Production Supervisor** — Approves issues, views dashboards
7. **Auditor** — Conducts monthly audits, read-only on others
8. **Viewer** — Read-only dashboards

## Tested
- **Backend pytest: 44/44 pass** (24 Phase 1 + 20 Phase 2)
- Covers: auth, rate-limit lockout & reset, tenants CRUD + scoping, assets + QR, calibration auto-due, audits, downtime denorm, training auto-expire, documents CRUD, notifications, dashboard new KPIs + cost-per-machine, 4 Excel exports, security (SuperAdmin-only enforcement)
- Frontend E2E: SUPER001/ADMIN001 login → dashboard → all 9 nav routes → bell drawer → tenant switcher modal → asset table with QR codes → all flows working

## Seed Data (auto on startup, idempotent)
- 1 SuperAdmin (SUPER001), 1 Admin (ADMIN001), 5 EMPs
- Default tenant `VOLVO`
- 4 lines, 8 stations, 9 brands, 5 tool types, 12 categories, 5 suppliers
- 12 inventory items, 40 purchases, 60 issues
- 10 assets (Fixtures, Slings, Machines, Big Assets) with calibration data
- 15 downtime events, 20 training records

## Known Limitations / Backlog
- Rate-limit state is in-memory (move to Redis for production multi-instance)
- `server.py` is ~1700 lines — should be split into routers/models packages
- Tenant deletion does not cascade (orphan data invisible due to scoping)
- Audit photos & docs are base64 (consider object storage for scale)
- No email/SMS alerts (user chose in-app only)
- No PDF exports (Excel only)
- No password reset / forgot-password flow
- No audit history versioning (each audit is a snapshot)

## Future Enhancements (P3)
- Object storage (S3/Cloudinary) for QR PNGs, photos, certificates
- Mobile native (React Native) shop-floor scanner app
- Approval workflows for GRN/Issue
- Auto-generated PO drafts from low-stock alerts
- Per-tenant company branding (logo, colors)
- Real-time WebSocket alerts
- Analytics: predictive low-stock forecasting based on consumption velocity

## Credentials
See `/app/memory/test_credentials.md`
