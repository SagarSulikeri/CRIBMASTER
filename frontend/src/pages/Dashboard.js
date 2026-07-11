import React, { useEffect, useState } from "react";
import api from "@/lib/api";
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell, Legend,
} from "recharts";
import {
  Coins, Package, Warning, WarningOctagon, TrendUp, Receipt, ArrowsClockwise,
  StackSimple, Wrench, ClipboardText, Engine,
} from "@phosphor-icons/react";

const fmtINR = (n) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n || 0);

const KpiCard = ({ label, value, hint, accent, icon: Icon, testid, color }) => (
  <div data-testid={testid} className="relative bg-[#121212] border border-[#27272A] rounded-sm p-5 overflow-hidden hover:border-[#FFC800] transition-colors">
    {accent && <div className="absolute top-0 left-0 right-0 h-[2px] bg-[#FFC800]" />}
    <div className="flex items-start justify-between mb-3">
      <span className="text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-500">{label}</span>
      {Icon && <Icon size={16} weight="duotone" className={color || "text-zinc-600"} />}
    </div>
    <div className="text-2xl font-bold tracking-tight tabular-nums" style={{ fontFamily: "Barlow, sans-serif" }}>{value}</div>
    {hint && <div className="text-[10px] text-zinc-500 mt-2 font-mono">{hint}</div>}
  </div>
);

const ProductionCard = ({ p }) => (
  <div className="bg-[#121212] border border-[#27272A] rounded-sm p-5 hover:border-[#FFC800] transition-colors" data-testid={`prod-card-${p.line_code}`}>
    <div className="flex items-start justify-between mb-3">
      <div>
        <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#FFC800]">Line {p.line_code}</p>
        <h3 className="text-xl font-bold uppercase mt-1" style={{ fontFamily: "Barlow, sans-serif" }}>{p.line_name}</h3>
      </div>
      <Engine size={24} weight="duotone" className="text-zinc-700" />
    </div>
    <div className="space-y-2">
      <div className="flex justify-between border-b border-[#27272A] pb-2">
        <span className="text-xs text-zinc-400 uppercase tracking-wider font-mono">Machines</span>
        <span className="font-bold tabular-nums" style={{ fontFamily: "Barlow, sans-serif" }}>{p.machines_produced}</span>
      </div>
      <div className="flex justify-between border-b border-[#27272A] pb-2">
        <span className="text-xs text-zinc-400 uppercase tracking-wider font-mono">Monthly Cost</span>
        <span className="font-bold tabular-nums">₹{fmtINR(p.monthly_cost)}</span>
      </div>
      <div className="flex justify-between">
        <span className="text-xs text-[#FFC800] uppercase tracking-wider font-mono">Cost / Machine</span>
        <span className="font-bold text-[#FFC800] tabular-nums">₹{fmtINR(p.cost_per_machine)}</span>
      </div>
    </div>
  </div>
);

const ChartCard = ({ title, sub, children, testid, cols = "col-span-2" }) => (
  <div data-testid={testid} className={`${cols} bg-[#121212] border border-[#27272A] rounded-sm p-5`}>
    <div className="flex items-baseline justify-between mb-4">
      <div>
        <h3 className="text-sm font-bold uppercase tracking-wider" style={{ fontFamily: "Barlow, sans-serif" }}>{title}</h3>
        {sub && <p className="text-xs text-zinc-500 font-mono mt-1">{sub}</p>}
      </div>
    </div>
    <div className="h-56">{children}</div>
  </div>
);

const COLORS = ["#FFC800", "#22C55E", "#3B82F6", "#EF4444", "#A855F7", "#F97316", "#06B6D4", "#EC4899"];

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  useEffect(() => { api.get("/dashboard").then((r) => setData(r.data)).finally(() => setLoading(false)); }, []);
  if (loading || !data) return <div className="p-10 text-zinc-500" data-testid="dashboard-loading">Loading dashboard…</div>;
  const k = data.kpis;

  return (
    <div className="p-8" data-testid="dashboard-page">
      <div className="flex items-end justify-between mb-8 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Operations · Live View</p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>Management Dashboard</h1>
          <p className="text-sm text-zinc-400 mt-2">
            Real-time KPIs · Cost analytics · Production tracking · {new Date().toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}
          </p>
        </div>
        <div className="text-right">
          <div className="text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-500">Current Month Spend</div>
          <div className="text-2xl font-bold text-[#FFC800] tabular-nums" style={{ fontFamily: "Barlow, sans-serif" }}>₹ {fmtINR(k.current_month_spend)}</div>
        </div>
      </div>

      {/* Cost KPIs (PRD spec) */}
      <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-zinc-500 mb-3">Cost Breakdown</p>
      <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3 mb-6">
        <KpiCard label="Total Inventory" value={`₹${fmtINR(k.total_inventory_value)}`} hint={`${k.total_items} items`} accent icon={Coins} testid="kpi-inv" />
        <KpiCard label="Consumable Cost" value={`₹${fmtINR(k.consumable_cost)}`} icon={Package} testid="kpi-cons" />
        <KpiCard label="Safety Cost" value={`₹${fmtINR(k.safety_cost)}`} icon={WarningOctagon} testid="kpi-safety" color="text-green-500" />
        <KpiCard label="Small Tool Cost" value={`₹${fmtINR(k.small_tool_cost)}`} icon={Wrench} testid="kpi-smalltool" />
        <KpiCard label="Fix. & Templates" value={`₹${fmtINR(k.fixtures_templates_cost)}`} icon={StackSimple} testid="kpi-fix" />
        <KpiCard label="Slings & Lifting" value={`₹${fmtINR(k.slings_lifting_cost)}`} icon={StackSimple} testid="kpi-sling" />
        <KpiCard label="Calibration Cost" value={`₹${fmtINR(k.calibration_cost)}`} icon={Wrench} testid="kpi-cal" color="text-purple-400" />
        <KpiCard label="Labour Cost" value={`₹${fmtINR(k.labour_cost)}`} icon={ClipboardText} testid="kpi-labour" />
        <KpiCard label="Improvement" value={`₹${fmtINR(k.improvement_cost)}`} icon={TrendUp} testid="kpi-improv" color="text-blue-400" />
        <KpiCard label="Total Purchases" value={`₹${fmtINR(k.total_purchase)}`} hint={`${k.total_grns} GRNs`} icon={Receipt} testid="kpi-purchase" />
      </div>

      {/* Stock & Operations */}
      <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-zinc-500 mb-3">Operations Status</p>
      <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-8 gap-3 mb-6">
        <KpiCard label="Healthy" value={k.total_items - k.low_stock - k.critical_stock - k.out_of_stock} icon={StackSimple} testid="kpi-healthy" color="text-green-400" />
        <KpiCard label="Low" value={k.low_stock} icon={TrendUp} testid="kpi-low" color="text-[#FFC800]" />
        <KpiCard label="Critical" value={k.critical_stock} icon={Warning} testid="kpi-crit" color="text-red-400" />
        <KpiCard label="Out of Stock" value={k.out_of_stock} icon={WarningOctagon} testid="kpi-out" color="text-red-500" />
        <KpiCard label="Active Assets" value={k.assets_active} icon={StackSimple} testid="kpi-assets" />
        <KpiCard label="Active Tools" value={k.tools_active} icon={Wrench} testid="kpi-tools" />
        <KpiCard label="Cal Overdue" value={k.cal_overdue} icon={WarningOctagon} testid="kpi-cal-over" color="text-red-400" />
        <KpiCard label="Open Actions" value={k.open_actions} icon={ClipboardText} testid="kpi-actions" color="text-[#FFC800]" />
      </div>

      {/* Production Cards (PRD spec) */}
      <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-zinc-500 mb-3">Production Cards · Current Month · Cost per Machine</p>
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 mb-8" data-testid="production-cards">
        {data.production_cards.length === 0 && <div className="col-span-4 text-center text-zinc-500 py-8">No production lines configured</div>}
        {data.production_cards.map((p) => <ProductionCard key={p.line_code} p={p} />)}
      </div>

      {/* Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <ChartCard title="Monthly Expense Trend" sub="Purchases" testid="chart-monthly">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.purchase_by_month}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272A" />
              <XAxis dataKey="month" stroke="#71717A" fontSize={10} />
              <YAxis stroke="#71717A" fontSize={10} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <Tooltip contentStyle={{ background: "#121212", border: "1px solid #27272A" }} formatter={(v) => `₹${fmtINR(v)}`} />
              <Line type="monotone" dataKey="value" stroke="#FFC800" strokeWidth={2} dot={{ fill: "#FFC800", r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Monthly Consumption" sub="Issues by month" testid="chart-consumption" cols="col-span-1">
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.consumption_by_month}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272A" />
              <XAxis dataKey="month" stroke="#71717A" fontSize={10} />
              <YAxis stroke="#71717A" fontSize={10} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <Tooltip contentStyle={{ background: "#121212", border: "1px solid #27272A" }} formatter={(v) => `₹${fmtINR(v)}`} />
              <Line type="monotone" dataKey="value" stroke="#22C55E" strokeWidth={2} dot={{ fill: "#22C55E", r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Calibration Status" sub="Tool readiness" cols="col-span-1" testid="chart-cal">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data.calibration_status_pie} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70} paddingAngle={2} stroke="#0A0A0A">
                {data.calibration_status_pie.map((_, i) => <Cell key={i} fill={["#22C55E", "#FFC800", "#EF4444"][i]} />)}
              </Pie>
              <Tooltip contentStyle={{ background: "#121212", border: "1px solid #27272A" }} />
              <Legend wrapperStyle={{ fontSize: 10, color: "#A1A1AA" }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <ChartCard title="Line-wise Expenses" sub="Consumption by production line" testid="chart-lines" cols="col-span-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.consumption_by_line}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272A" />
              <XAxis dataKey="line" stroke="#71717A" fontSize={10} />
              <YAxis stroke="#71717A" fontSize={10} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <Tooltip contentStyle={{ background: "#121212", border: "1px solid #27272A" }} formatter={(v) => `₹${fmtINR(v)}`} />
              <Bar dataKey="value" fill="#22C55E" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Vendor-wise Expenses" sub="Top 10 suppliers" testid="chart-vendors" cols="col-span-1">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.purchase_by_supplier} layout="vertical" margin={{ left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272A" />
              <XAxis type="number" stroke="#71717A" fontSize={9} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <YAxis type="category" dataKey="supplier" stroke="#71717A" fontSize={9} width={120} />
              <Tooltip contentStyle={{ background: "#121212", border: "1px solid #27272A" }} formatter={(v) => `₹${fmtINR(v)}`} />
              <Bar dataKey="value" fill="#FFC800" radius={[0, 2, 2, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
        <ChartCard title="Audit Status" sub="Completion overview" cols="col-span-1" testid="chart-audit">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie data={data.audit_status_pie} dataKey="value" nameKey="name" innerRadius={40} outerRadius={70} paddingAngle={2} stroke="#0A0A0A">
                {data.audit_status_pie.map((_, i) => <Cell key={i} fill={["#22C55E", "#FFC800", "#EF4444"][i]} />)}
              </Pie>
              <Tooltip contentStyle={{ background: "#121212", border: "1px solid #27272A" }} />
              <Legend wrapperStyle={{ fontSize: 10, color: "#A1A1AA" }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Top consumed items */}
      <div className="bg-[#121212] border border-[#27272A] rounded-sm" data-testid="top-items-table">
        <div className="px-5 py-4 border-b border-[#27272A]">
          <h3 className="text-sm font-bold uppercase tracking-wider" style={{ fontFamily: "Barlow, sans-serif" }}>Top 10 Consumed Items</h3>
        </div>
        <table className="w-full text-sm">
          <thead><tr className="bg-[#1E1E1E] text-zinc-400"><th className="text-left px-5 py-2 text-[10px] font-mono uppercase">#</th><th className="text-left px-5 py-2 text-[10px] font-mono uppercase">Item</th><th className="text-right px-5 py-2 text-[10px] font-mono uppercase">Qty</th><th className="text-right px-5 py-2 text-[10px] font-mono uppercase">Value (₹)</th></tr></thead>
          <tbody>
            {data.top_items.length === 0 && <tr><td colSpan={4} className="px-5 py-8 text-center text-zinc-500 text-sm">No issues yet</td></tr>}
            {data.top_items.map((it, i) => (
              <tr key={it.item_name} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`}>
                <td className="px-5 py-2.5 font-mono text-zinc-500">{String(i + 1).padStart(2, "0")}</td>
                <td className="px-5 py-2.5">{it.item_name}</td>
                <td className="px-5 py-2.5 text-right tabular-nums">{it.qty}</td>
                <td className="px-5 py-2.5 text-right tabular-nums text-[#FFC800] font-semibold">{fmtINR(it.value)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
