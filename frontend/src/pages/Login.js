import React, { useState } from "react";
import { useAuth } from "@/contexts/AuthContext";
import { Navigate, useNavigate } from "react-router-dom";
import { Wrench, LockKey, User } from "@phosphor-icons/react";

export default function Login() {
  const { user, login, error } = useAuth();
  const [employeeId, setEmployeeId] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const navigate = useNavigate();

  if (user) return <Navigate to="/" replace />;

  const handleSubmit = async (e) => {
    e.preventDefault();
    setLoading(true);
    const ok = await login(employeeId, password);
    setLoading(false);
    if (ok) navigate("/");
  };

  return (
    <div
      className="min-h-screen bg-[#0A0A0A] text-white flex"
      style={{ fontFamily: "'IBM Plex Sans', sans-serif" }}
      data-testid="login-page"
    >
      {/* Left hero */}
      <div
        className="hidden lg:flex flex-1 relative overflow-hidden border-r border-[#27272A]"
        style={{
          backgroundImage:
            "linear-gradient(135deg, rgba(10,10,10,0.92) 0%, rgba(10,10,10,0.55) 100%), url(https://images.unsplash.com/photo-1630288214173-a119cf823388?crop=entropy&cs=srgb&fm=jpg&ixid=M3w4NjA1Mjh8MHwxfHNlYXJjaHwxfHx2b2x2byUyMGV4Y2F2YXRvcnxlbnwwfHx8fDE3ODI1MTM0NTd8MA&ixlib=rb-4.1.0&q=85)",
          backgroundSize: "cover",
          backgroundPosition: "center",
        }}
      >
        <div className="relative z-10 flex flex-col justify-between p-12 w-full">
          <div className="flex items-center gap-3">
            <div className="w-12 h-12 bg-[#FFC800] flex items-center justify-center rounded-sm">
              <Wrench size={26} weight="duotone" color="#000" />
            </div>
            <div>
              <h1
                className="text-2xl font-bold tracking-[0.2em]"
                style={{ fontFamily: "Barlow, sans-serif" }}
              >
                VOLVO
              </h1>
              <p className="text-xs uppercase tracking-[0.2em] text-zinc-500 font-mono">
                Tool Crib System
              </p>
            </div>
          </div>

          <div className="space-y-4 max-w-lg">
            <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800]">
              Industrial · Maintenance · Operations
            </p>
            <h2
              className="text-5xl font-bold tracking-tight uppercase leading-[1.05]"
              style={{ fontFamily: "Barlow, sans-serif" }}
            >
              Built for the shop floor.
              <br />
              <span className="text-[#FFC800]">Trusted by management.</span>
            </h2>
            <p className="text-zinc-400 text-sm leading-relaxed">
              Replace fragmented spreadsheets with a single source of truth for consumables, safety
              stock, small tools, suppliers, audits and cost-per-machine analytics.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-6 max-w-lg border-t border-[#27272A] pt-6">
            {[
              ["Lines", "EXC · RM · WL · PT"],
              ["Stock Status", "Healthy · Low · Critical"],
              ["Currency", "INR ₹"],
            ].map(([k, v]) => (
              <div key={k}>
                <div className="text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-500">
                  {k}
                </div>
                <div className="text-sm font-semibold mt-1">{v}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Right form */}
      <div className="flex-1 flex items-center justify-center px-8">
        <form onSubmit={handleSubmit} className="w-full max-w-sm" data-testid="login-form">
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-3">
            Secure Sign-In
          </p>
          <h2
            className="text-3xl font-bold uppercase tracking-tight mb-2"
            style={{ fontFamily: "Barlow, sans-serif" }}
          >
            Welcome back
          </h2>
          <p className="text-sm text-zinc-400 mb-8">
            Enter your Employee ID and password to access the Tool Crib console.
          </p>

          <div className="space-y-4">
            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-400 mb-2">
                Employee ID
              </label>
              <div className="relative">
                <User
                  size={16}
                  weight="duotone"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
                />
                <input
                  type="text"
                  value={employeeId}
                  onChange={(e) => setEmployeeId(e.target.value)}
                  data-testid="login-employee-id"
                  required
                  autoComplete="username"
                  placeholder="ADMIN001"
                  className="w-full bg-[#121212] border border-[#27272A] focus:border-[#FFC800] outline-none rounded-sm py-2.5 pl-9 pr-3 text-sm transition-colors"
                />
              </div>
            </div>

            <div>
              <label className="block text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-400 mb-2">
                Password
              </label>
              <div className="relative">
                <LockKey
                  size={16}
                  weight="duotone"
                  className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500"
                />
                <input
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  data-testid="login-password"
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  className="w-full bg-[#121212] border border-[#27272A] focus:border-[#FFC800] outline-none rounded-sm py-2.5 pl-9 pr-3 text-sm transition-colors"
                />
              </div>
            </div>

            {error && (
              <div
                className="text-xs text-red-400 bg-red-950/30 border border-red-900/50 rounded-sm px-3 py-2"
                data-testid="login-error"
              >
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={loading}
              data-testid="login-submit"
              className="w-full bg-[#FFC800] hover:bg-[#E6B400] disabled:opacity-60 text-black font-bold uppercase tracking-wider text-sm py-3 rounded-sm transition-colors"
            >
              {loading ? "Signing in..." : "Sign in"}
            </button>
          </div>

          <div className="mt-8 pt-6 border-t border-[#27272A]">
            <div className="text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-500 mb-2">
              Default Admin
            </div>
            <div className="text-xs text-zinc-400 font-mono">
              ADMIN001 / Admin@123
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
