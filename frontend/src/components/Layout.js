import React from "react";
import { NavLink, useNavigate } from "react-router-dom";
import { useAuth } from "@/contexts/AuthContext";
import {
  ChartBar,
  Package,
  Database,
  SignOut,
  Wrench,
  ArrowsClockwise,
} from "@phosphor-icons/react";

const navItems = [
  { to: "/", label: "Dashboard", icon: ChartBar, testid: "nav-dashboard" },
  { to: "/inventory", label: "Inventory", icon: Package, testid: "nav-inventory" },
  { to: "/transactions", label: "Transactions", icon: ArrowsClockwise, testid: "nav-transactions" },
  { to: "/master", label: "Master Data", icon: Database, testid: "nav-master" },
];

export default function Layout({ children }) {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = async () => {
    await logout();
    navigate("/login");
  };

  return (
    <div className="min-h-screen bg-[#0A0A0A] text-white flex" style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}>
      {/* Sidebar */}
      <aside className="w-60 bg-[#121212] border-r border-[#27272A] flex flex-col" data-testid="sidebar">
        <div className="px-5 py-6 border-b border-[#27272A]">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 bg-[#FFC800] flex items-center justify-center rounded-sm">
              <Wrench size={22} weight="duotone" color="#000" />
            </div>
            <div>
              <h1 className="text-base font-bold tracking-wider" style={{ fontFamily: "Barlow, sans-serif" }}>
                VOLVO
              </h1>
              <p className="text-[10px] uppercase tracking-[0.15em] text-zinc-500 font-mono">Tool Crib</p>
            </div>
          </div>
        </div>

        <nav className="flex-1 py-4">
          {navItems.map(({ to, label, icon: Icon, testid }) => (
            <NavLink
              key={to}
              to={to}
              end={to === "/"}
              data-testid={testid}
              className={({ isActive }) =>
                `flex items-center gap-3 px-5 py-3 text-sm font-medium border-l-2 transition-colors duration-150 ${
                  isActive
                    ? "border-[#FFC800] bg-[#1E1E1E] text-white"
                    : "border-transparent text-zinc-400 hover:text-white hover:bg-[#1A1A1A]"
                }`
              }
            >
              <Icon size={18} weight="duotone" />
              <span className="uppercase tracking-wide text-xs">{label}</span>
            </NavLink>
          ))}
        </nav>

        <div className="border-t border-[#27272A] p-4">
          <div className="text-xs font-mono text-zinc-500 mb-1 uppercase tracking-wider">Signed in</div>
          <div className="text-sm font-semibold">{user?.name}</div>
          <div className="text-xs text-zinc-500 mb-3">
            {user?.employee_id} · {user?.role}
          </div>
          <button
            onClick={handleLogout}
            data-testid="logout-btn"
            className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-[#1E1E1E] border border-[#27272A] hover:border-[#FFC800] text-xs uppercase tracking-wide rounded-sm transition-colors"
          >
            <SignOut size={14} weight="duotone" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main content */}
      <main className="flex-1 overflow-y-auto" data-testid="main-content">
        {children}
      </main>
    </div>
  );
}
