import React, { useEffect, useState } from "react";
import api from "@/lib/api";
import {
  BarChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  LineChart,
  Line,
  PieChart,
  Pie,
  Cell,
  Legend,
} from "recharts";
import {
  Coins,
  Package,
  Warning,
  WarningOctagon,
  TrendUp,
  Receipt,
  ArrowsClockwise,
  StackSimple,
} from "@phosphor-icons/react";

const fmtINR = (n) =>
  new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(n || 0);

const KpiCard = ({ label, value, hint, accent, icon: Icon, testid }) => (
  <div
    data-testid={testid}
    className="relative bg-[#121212] border border-[#27272A] rounded-sm p-5 overflow-hidden group hover:border-[#FFC800] transition-colors duration-150"
  >
    {accent && <div className="absolute top-0 left-0 right-0 h-[2px] bg-[#FFC800]" />}
    <div className="flex items-start justify-between mb-3">
      <span className="text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-500">
        {label}
      </span>
      {Icon && <Icon size={18} weight="duotone" className="text-zinc-600" />}
    </div>
    <div
      className="text-3xl font-bold tracking-tight tabular-nums"
      style={{ fontFamily: "Barlow, sans-serif" }}
    >
      {value}
    </div>
    {hint && <div className="text-xs text-zinc-500 mt-2 font-mono">{hint}</div>}
  </div>
);

const ChartCard = ({ title, sub, children, testid, cols = "col-span-2" }) => (
  <div
    data-testid={testid}
    className={`${cols} bg-[#121212] border border-[#27272A] rounded-sm p-5`}
  >
    <div className="flex items-baseline justify-between mb-4">
      <div>
        <h3
          className="text-sm font-bold uppercase tracking-wider"
          style={{ fontFamily: "Barlow, sans-serif" }}
        >
          {title}
        </h3>
        {sub && <p className="text-xs text-zinc-500 font-mono mt-1">{sub}</p>}
      </div>
    </div>
    <div className="h-64">{children}</div>
  </div>
);

const CHART_COLORS = ["#FFC800", "#22C55E", "#3B82F6", "#EF4444", "#A855F7", "#F97316"];

export default function Dashboard() {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api
      .get("/dashboard")
      .then((r) => setData(r.data))
      .finally(() => setLoading(false));
  }, []);

  if (loading || !data)
    return (
      <div className="p-10 text-zinc-500" data-testid="dashboard-loading">
        Loading dashboard…
      </div>
    );

  const k = data.kpis;

  return (
    <div className="p-8" data-testid="dashboard-page">
      {/* Header */}
      <div className="flex items-end justify-between mb-8 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">
            Operations · Live View
          </p>
          <h1
            className="text-4xl font-bold uppercase tracking-tight"
            style={{ fontFamily: "Barlow, sans-serif" }}
          >
            Management Dashboard
          </h1>
          <p className="text-sm text-zinc-400 mt-2">
            Tool Crib · Inventory health · Cost analytics · {new Date().toLocaleDateString("en-IN", {
              day: "2-digit",
              month: "short",
              year: "numeric",
            })}
          </p>
        </div>
        <div className="text-right">
          <div className="text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-500">
            Current Month Spend
          </div>
          <div
            className="text-2xl font-bold text-[#FFC800] tabular-nums"
            style={{ fontFamily: "Barlow, sans-serif" }}
          >
            ₹ {fmtINR(k.current_month_spend)}
          </div>
        </div>
      </div>

      {/* KPI Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-6">
        <KpiCard
          label="Inventory Value"
          value={`₹ ${fmtINR(k.total_inventory_value)}`}
          hint={`${k.total_items} active items`}
          accent
          icon={Coins}
          testid="kpi-inventory-value"
        />
        <KpiCard
          label="Total Purchases"
          value={`₹ ${fmtINR(k.total_purchase)}`}
          hint={`${k.total_grns} GRNs received`}
          icon={Receipt}
          testid="kpi-total-purchase"
        />
        <KpiCard
          label="Active Assets"
          value={k.assets_active || 0}
          hint="Fixtures · Slings · Machines"
          icon={StackSimple}
          testid="kpi-assets-active"
        />
        <KpiCard
          label="Downtime (h)"
          value={k.total_downtime_hours || 0}
          hint="Total hours logged"
          icon={ArrowsClockwise}
          testid="kpi-downtime-hours"
        />

        <KpiCard
          label="Healthy Stock"
          value={k.total_items - k.low_stock - k.critical_stock - k.out_of_stock}
          hint="Above reorder level"
          icon={StackSimple}
          testid="kpi-healthy"
        />
        <KpiCard
          label="Low / Critical"
          value={`${k.low_stock} / ${k.critical_stock}`}
          hint={`${k.out_of_stock} out of stock`}
          icon={Warning}
          testid="kpi-low-critical"
        />
        <KpiCard
          label="Calibration Overdue"
          value={k.cal_overdue || 0}
          hint={`${k.cal_due_soon || 0} due soon`}
          icon={WarningOctagon}
          testid="kpi-cal-overdue"
        />
        <KpiCard
          label="Audits Completed"
          value={k.audits_done || 0}
          hint="This year"
          icon={TrendUp}
          testid="kpi-audits-done"
        />
      </div>

      {/* Charts row 1 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <ChartCard
          title="Monthly Purchase Trend"
          sub="Cumulative spend per month"
          testid="chart-monthly-trend"
        >
          <ResponsiveContainer width="100%" height="100%">
            <LineChart data={data.purchase_by_month}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272A" />
              <XAxis dataKey="month" stroke="#71717A" fontSize={11} />
              <YAxis stroke="#71717A" fontSize={11} tickFormatter={(v) => `₹${(v / 1000).toFixed(0)}k`} />
              <Tooltip
                contentStyle={{ background: "#121212", border: "1px solid #27272A", borderRadius: 2 }}
                labelStyle={{ color: "#FFC800" }}
                formatter={(v) => `₹ ${fmtINR(v)}`}
              />
              <Line type="monotone" dataKey="value" stroke="#FFC800" strokeWidth={2} dot={{ fill: "#FFC800", r: 3 }} />
            </LineChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Category Spend" sub="By main category" cols="col-span-1" testid="chart-category">
          <ResponsiveContainer width="100%" height="100%">
            <PieChart>
              <Pie
                data={data.purchase_by_category}
                dataKey="value"
                nameKey="category"
                innerRadius={50}
                outerRadius={85}
                paddingAngle={2}
                stroke="#0A0A0A"
              >
                {data.purchase_by_category.map((_, i) => (
                  <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />
                ))}
              </Pie>
              <Tooltip
                contentStyle={{ background: "#121212", border: "1px solid #27272A", borderRadius: 2 }}
                formatter={(v) => `₹ ${fmtINR(v)}`}
              />
              <Legend wrapperStyle={{ fontSize: 11, color: "#A1A1AA" }} />
            </PieChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Charts row 2 */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 mb-6">
        <ChartCard
          title="Top Suppliers"
          sub="By purchase value"
          testid="chart-suppliers"
        >
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.purchase_by_supplier} layout="vertical" margin={{ left: 20 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272A" />
              <XAxis type="number" stroke="#71717A" fontSize={11} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <YAxis type="category" dataKey="supplier" stroke="#71717A" fontSize={10} width={130} />
              <Tooltip
                contentStyle={{ background: "#121212", border: "1px solid #27272A", borderRadius: 2 }}
                formatter={(v) => `₹ ${fmtINR(v)}`}
              />
              <Bar dataKey="value" fill="#FFC800" radius={[0, 2, 2, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Line Consumption" sub="Issue value by production line" cols="col-span-1" testid="chart-lines">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.consumption_by_line}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272A" />
              <XAxis dataKey="line" stroke="#71717A" fontSize={11} />
              <YAxis stroke="#71717A" fontSize={11} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <Tooltip
                contentStyle={{ background: "#121212", border: "1px solid #27272A", borderRadius: 2 }}
                formatter={(v) => `₹ ${fmtINR(v)}`}
              />
              <Bar dataKey="value" fill="#22C55E" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>

        <ChartCard title="Stock Value by Category" sub="Current on-hand value" cols="col-span-1" testid="chart-stock-value">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data.by_category_value}>
              <CartesianGrid strokeDasharray="3 3" stroke="#27272A" />
              <XAxis dataKey="category" stroke="#71717A" fontSize={11} />
              <YAxis stroke="#71717A" fontSize={11} tickFormatter={(v) => `${(v / 1000).toFixed(0)}k`} />
              <Tooltip
                contentStyle={{ background: "#121212", border: "1px solid #27272A", borderRadius: 2 }}
                formatter={(v) => `₹ ${fmtINR(v)}`}
              />
              <Bar dataKey="value" fill="#3B82F6" radius={[2, 2, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </ChartCard>
      </div>

      {/* Top consumed items + Cost per Machine */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 mb-6">
        <div className="bg-[#121212] border border-[#27272A] rounded-sm" data-testid="top-items-table">
          <div className="px-5 py-4 border-b border-[#27272A] flex items-baseline justify-between">
            <h3 className="text-sm font-bold uppercase tracking-wider" style={{ fontFamily: "Barlow, sans-serif" }}>
              Top 10 Consumed Items
            </h3>
            <p className="text-xs text-zinc-500 font-mono">By issue value</p>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#1E1E1E] text-zinc-400">
                <th className="text-left px-5 py-2 text-[10px] font-mono uppercase tracking-wider">#</th>
                <th className="text-left px-5 py-2 text-[10px] font-mono uppercase tracking-wider">Item</th>
                <th className="text-right px-5 py-2 text-[10px] font-mono uppercase tracking-wider">Qty</th>
                <th className="text-right px-5 py-2 text-[10px] font-mono uppercase tracking-wider">Value (₹)</th>
              </tr>
            </thead>
            <tbody>
              {data.top_items.map((it, i) => (
                <tr key={it.item_name} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`}>
                  <td className="px-5 py-2.5 font-mono text-zinc-500">{String(i + 1).padStart(2, "0")}</td>
                  <td className="px-5 py-2.5">{it.item_name}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">{it.qty}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums text-[#FFC800] font-semibold">{fmtINR(it.value)}</td>
                </tr>
              ))}
              {data.top_items.length === 0 && (
                <tr><td colSpan={4} className="px-5 py-8 text-center text-zinc-500 text-sm">No issues recorded yet</td></tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="bg-[#121212] border border-[#27272A] rounded-sm" data-testid="cost-per-machine">
          <div className="px-5 py-4 border-b border-[#27272A] flex items-baseline justify-between">
            <h3 className="text-sm font-bold uppercase tracking-wider" style={{ fontFamily: "Barlow, sans-serif" }}>
              Cost per Machine Line
            </h3>
            <p className="text-xs text-zinc-500 font-mono">Consumable + Downtime</p>
          </div>
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#1E1E1E] text-zinc-400">
                <th className="text-left px-5 py-2 text-[10px] font-mono uppercase tracking-wider">Line</th>
                <th className="text-right px-5 py-2 text-[10px] font-mono uppercase tracking-wider">Consumables</th>
                <th className="text-right px-5 py-2 text-[10px] font-mono uppercase tracking-wider">Downtime</th>
                <th className="text-right px-5 py-2 text-[10px] font-mono uppercase tracking-wider">Total Cost</th>
              </tr>
            </thead>
            <tbody>
              {(data.cost_per_machine || []).map((c, i) => (
                <tr key={c.line} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`}>
                  <td className="px-5 py-2.5 font-semibold font-mono">{c.line}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">₹{fmtINR(c.consumable_cost)}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums">₹{fmtINR(c.downtime_cost)}</td>
                  <td className="px-5 py-2.5 text-right tabular-nums text-[#FFC800] font-semibold">₹{fmtINR(c.total_cost)}</td>
                </tr>
              ))}
              {(data.cost_per_machine || []).length === 0 && (
                <tr><td colSpan={4} className="px-5 py-8 text-center text-zinc-500 text-sm">No data</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
