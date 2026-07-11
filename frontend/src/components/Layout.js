import React, { useEffect, useState } from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import api from "@/lib/api";
import {
  ChartBar, Package, Database, SignOut, Wrench, ArrowsClockwise,
  Toolbox, ClipboardText, Engine, GraduationCap, File, Bell, Buildings, X,
} from "@phosphor-icons/react";

const navItems = [
  { to: "/", label: "Dashboard", icon: ChartBar, testid: "nav-dashboard" },
  { to: "/inventory", label: "Inventory", icon: Package, testid: "nav-inventory" },
  { to: "/assets", label: "Asset Management", icon: Toolbox, testid: "nav-assets" },
  { to: "/calibration", label: "Tool Calibration", icon: Wrench, testid: "nav-calibration" },
  { to: "/tool-summary", label: "Tool Summary", icon: GraduationCap, testid: "nav-tool-summary" },
  { to: "/audits", label: "Monthly Audit", icon: ClipboardText, testid: "nav-audits" },
  { to: "/production", label: "Production", icon: Engine, testid: "nav-production" },
  { to: "/transactions", label: "Transactions", icon: ArrowsClockwise, testid: "nav-transactions" },
  { to: "/scrap", label: "Scrap Register", icon: File, testid: "nav-scrap" },
  { to: "/reports", label: "Reports", icon: ChartBar, testid: "nav-reports" },
  { to: "/master", label: "Master Data", icon: Database, testid: "nav-master" },
];

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const [alerts, setAlerts] = useState([]);
  const [bellOpen, setBellOpen] = useState(false);
  const [tenants, setTenants] = useState([]);
  const [showTenants, setShowTenants] = useState(false);
  const [currentTenant, setCurrentTenant] = useState(null);

  const loadAlerts = () => api.get("/notifications").then((r) => setAlerts(r.data || []));
  const loadTenants = () => api.get("/tenants").then((r) => setTenants(r.data || []));

  useEffect(() => {
    loadAlerts();
    loadTenants();
    const t = setInterval(loadAlerts, 30000);
    return () => clearInterval(t);
  }, []);

  useEffect(() => {
    if (tenants.length && user) {
      const t = tenants.find((x) => x.id === user.tenant_id) || tenants[0];
      setCurrentTenant(t);
    }
  }, [tenants, user]);

  const handleLogout = async () => { await logout(); navigate("/login"); };
  const high = alerts.filter((a) => a.severity === "high").length;
  const med = alerts.filter((a) => a.severity === "medium").length;

  const canSwitchTenant = user?.role === "SuperAdmin" || user?.role === "Administrator";

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white flex" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
      {/* Sidebar */}
      <aside className="w-60 bg-[#121212] border-r border-[#27272A] flex flex-col" data-testid="sidebar">
        <div className="px-5 py-5 border-b border-[#27272A]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#FFC800] flex items-center justify-center rounded-sm">
              <Wrench size={22} weight="duotone" color="#000" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-wider" style={{ fontFamily: "Barlow, sans-serif" }}>
                {currentTenant?.name || "VOLVO"}
              </h1>
              <p className="text-[10px] uppercase tracking-[0.15em] text-zinc-500 font-mono">Tool Crib</p>
            </div>
          </div>
          {canSwitchTenant && tenants.length > 0 && (
            <button onClick={() => setShowTenants(true)} className="mt-3 w-full flex items-center gap-2 px-2 py-1.5 bg-[#1E1E1E] border border-[#27272A] hover:border-[#FFC800] rounded-sm text-[10px] uppercase tracking-wider transition-colors" data-testid="tenant-switcher">
              <Buildings size={12} weight="duotone" />
              <span className="flex-1 text-left truncate">{currentTenant?.code || "VOLVO"}</span>
              <span className="text-zinc-500">↕</span>
            </button>
          )}
        </div>

        <nav className="flex-1 py-3 overflow-y-auto">
          {navItems.map(({ to, label, icon: Icon, testid }) => (
            <NavLink
              key={to} to={to} end={to === "/"} data-testid={testid}
              className={({ isActive }) =>
                `flex items-center gap-3 px-5 py-2.5 text-sm font-medium border-l-2 transition-colors duration-150 ${
                  isActive
                    ? "border-[#FFC800] bg-[#1E1E1E] text-white"
                    : "border-transparent text-zinc-400 hover:text-white hover:bg-[#1A1A1A]"
                }`
              }
            >
              <Icon size={16} weight="duotone" />
              <span className="uppercase tracking-wide text-xs">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-[#27272A] p-4 space-y-3">
          <button onClick={() => setBellOpen(true)} className="w-full flex items-center gap-2 px-3 py-2 bg-[#1E1E1E] border border-[#27272A] hover:border-[#FFC800] text-xs uppercase tracking-wide rounded-sm transition-colors relative" data-testid="bell-btn">
            <Bell size={14} weight="duotone" />
            <span>Alerts</span>
            {alerts.length > 0 && (
              <span className={`ml-auto text-[10px] font-bold rounded-full w-5 h-5 flex items-center justify-center ${high ? "bg-red-500 text-white" : med ? "bg-[#FFC800] text-black" : "bg-zinc-700 text-zinc-300"}`}>
                {alerts.length}
              </span>
            )}
          </button>
          <div>
            <div className="text-xs font-mono text-zinc-500 mb-1 uppercase tracking-wider">Signed in</div>
            <div className="text-sm font-semibold truncate">{user?.name}</div>
            <div className="text-xs text-zinc-500 mb-3">{user?.employee_id} · {user?.role}</div>
            <button onClick={handleLogout} data-testid="logout-btn" className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-[#1E1E1E] border border-[#27272A] hover:border-[#FFC800] text-xs uppercase tracking-wide rounded-sm transition-colors">
              <SignOut size={14} weight="duotone" /> Logout
            </button>
          </div>
        </div>
      </aside>

      <main className="flex-1 overflow-y-auto" data-testid="main-content">{children}</main>

      {bellOpen && <AlertsDrawer alerts={alerts} onClose={() => setBellOpen(false)} />}
      {showTenants && <TenantSwitcher tenants={tenants} current={currentTenant} user={user} onClose={() => setShowTenants(false)} onSwitched={() => { setShowTenants(false); window.location.reload(); }} />}
    </div>
  );
}

function AlertsDrawer({ alerts, onClose }) {
  const navigate = useNavigate();
  const sev = (s) => s === "high" ? "border-red-500/30 bg-red-500/10 text-red-300" :
    s === "medium" ? "border-[#FFC800]/30 bg-[#FFC800]/10 text-[#FFC800]" :
    "border-zinc-700 bg-[#1E1E1E] text-zinc-400";

  return (
    <div className="fixed inset-0 z-50 flex justify-end" data-testid="alerts-drawer">
      <div className="flex-1 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="w-[420px] bg-[#0A0A0A] border-l border-[#27272A] flex flex-col">
        <div className="px-6 py-4 border-b border-[#27272A] flex items-center justify-between">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#FFC800]">Alert Center</p>
            <h2 className="text-xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>Notifications</h2>
          </div>
          <button onClick={onClose}><X size={18} className="text-zinc-400 hover:text-white" /></button>
        </div>
        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {alerts.length === 0 && <div className="text-center text-zinc-500 py-12">All clear · No alerts</div>}
          {alerts.map((a) => (
            <button key={a.id} onClick={() => { onClose(); navigate(a.link); }} className={`w-full text-left p-3 border rounded-sm hover:border-[#FFC800] transition-colors ${sev(a.severity)}`} data-testid={`alert-${a.id}`}>
              <div className="flex items-start justify-between mb-1">
                <span className="text-[10px] font-mono uppercase tracking-wider opacity-80">{a.type}</span>
                <span className="text-[10px] font-bold uppercase tracking-wider">{a.severity}</span>
              </div>
              <div className="text-sm font-semibold mb-1">{a.title}</div>
              <div className="text-xs opacity-80">{a.message}</div>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}

function TenantSwitcher({ tenants, current, user, onClose, onSwitched }) {
  const [creating, setCreating] = useState(false);
  const [newT, setNewT] = useState({ name: "", code: "", description: "" });

  const switchTo = async (t) => {
    // For SuperAdmin: switch tenant via header (handled by backend). Store override locally.
    localStorage.setItem("volvo_tenant_override", t.id);
    onSwitched();
  };

  const createTenant = async (e) => {
    e.preventDefault();
    try {
      await api.post("/tenants", newT);
      const r = await api.get("/tenants");
      // refresh local list
      setCreating(false);
      setNewT({ name: "", code: "", description: "" });
      // Trigger UI refresh
      window.dispatchEvent(new Event("tenants-updated"));
      // Reset tenants by reloading parent
      onClose();
    } catch (err) {
      alert(err?.response?.data?.detail || "Failed to create tenant");
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="bg-[#0A0A0A] border border-[#27272A] rounded-sm w-[520px]" data-testid="tenant-switcher-modal">
        <div className="px-6 py-4 border-b border-[#27272A] flex items-center justify-between">
          <h2 className="text-lg font-bold uppercase" style={{ fontFamily: "Barlow, sans-serif" }}>Switch Tenant / Plant</h2>
          <button onClick={onClose}><X size={18} className="text-zinc-400" /></button>
        </div>
        <div className="p-6 space-y-3">
          <div className="space-y-2">
            {tenants.map((t) => (
              <button key={t.id} onClick={() => switchTo(t)} className={`w-full text-left p-3 border rounded-sm transition-colors flex items-center gap-3 ${
                current?.id === t.id ? "border-[#FFC800] bg-[#FFC800]/10" : "border-[#27272A] hover:border-[#FFC800] bg-[#121212]"
              }`} data-testid={`tenant-option-${t.code}`}>
                <Buildings size={18} weight="duotone" className="text-[#FFC800]" />
                <div className="flex-1">
                  <div className="font-semibold">{t.name}</div>
                  <div className="text-xs text-zinc-500 font-mono">{t.code} · {t.description || "—"}</div>
                </div>
                {current?.id === t.id && <span className="text-[10px] text-[#FFC800] uppercase font-bold">Current</span>}
              </button>
            ))}
          </div>
          {user?.role === "SuperAdmin" && (
            <>
              <div className="border-t border-[#27272A] pt-4">
                {!creating ? (
                  <button onClick={() => setCreating(true)} className="vlv-btn-secondary w-full" data-testid="new-tenant-btn">+ Create New Tenant</button>
                ) : (
                  <form onSubmit={createTenant} className="space-y-3">
                    <input placeholder="Tenant name (e.g. VOLVO Pune)" value={newT.name} onChange={(e) => setNewT({ ...newT, name: e.target.value })} required className="vlv-input" data-testid="new-tenant-name" />
                    <input placeholder="Code (e.g. VOLVO-PUNE)" value={newT.code} onChange={(e) => setNewT({ ...newT, code: e.target.value.toUpperCase() })} required className="vlv-input" data-testid="new-tenant-code" />
                    <input placeholder="Description" value={newT.description} onChange={(e) => setNewT({ ...newT, description: e.target.value })} className="vlv-input" />
                    <div className="flex gap-2">
                      <button type="button" onClick={() => setCreating(false)} className="vlv-btn-secondary flex-1">Cancel</button>
                      <button type="submit" className="vlv-btn-primary flex-1" data-testid="new-tenant-submit">Create</button>
                    </div>
                  </form>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
