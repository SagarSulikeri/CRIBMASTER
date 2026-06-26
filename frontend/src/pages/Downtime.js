import React, { useEffect, useState } from "react";
import api, { formatApiError } from "@/lib/api";
import { Plus, X, Clock } from "@phosphor-icons/react";

const fmtINR = (n) => new Intl.NumberFormat("en-IN").format(Math.round(n || 0));
const fmtMins = (m) => {
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60); const r = m % 60;
  return `${h}h ${r}m`;
};

export default function Downtime() {
  const [rows, setRows] = useState([]);
  const [machines, setMachines] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [lineFilter, setLineFilter] = useState("All");

  const refresh = async () => {
    const r = await api.get("/downtimes"); setRows(r.data);
  };
  useEffect(() => {
    refresh();
    api.get("/assets").then((r) => setMachines(r.data.filter((a) => a.asset_type === "Machine")));
  }, []);

  const filtered = rows.filter((r) => {
    if (categoryFilter !== "All" && r.category !== categoryFilter) return false;
    if (lineFilter !== "All" && r.line !== lineFilter) return false;
    return true;
  });
  const totalMin = filtered.reduce((s, r) => s + (r.downtime_minutes || 0), 0);
  const totalCost = filtered.reduce((s, r) => s + (r.cost_impact || 0), 0);

  return (
    <div className="p-8" data-testid="downtime-page">
      <div className="flex items-end justify-between mb-6 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Module 05 · Maintenance</p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>
            Machine Downtime
          </h1>
          <p className="text-sm text-zinc-400 mt-2">{filtered.length} incidents · Total downtime {fmtMins(totalMin)} · Cost impact ₹{fmtINR(totalCost)}</p>
        </div>
        <button onClick={() => setShowAdd(true)} className="vlv-btn-primary flex items-center gap-2" data-testid="log-downtime-btn">
          <Plus size={14} weight="bold" /> Log Downtime
        </button>
      </div>

      <div className="flex gap-3 mb-4">
        <select value={categoryFilter} onChange={(e) => setCategoryFilter(e.target.value)} className="vlv-input max-w-[200px]" data-testid="filter-downtime-cat">
          {["All", "Mechanical", "Electrical", "Tool", "Material", "Operator"].map((c) => <option key={c}>{c}</option>)}
        </select>
        <select value={lineFilter} onChange={(e) => setLineFilter(e.target.value)} className="vlv-input max-w-[160px]" data-testid="filter-downtime-line">
          {["All", "EXC", "RM", "WL", "PT"].map((l) => <option key={l}>{l}</option>)}
        </select>
      </div>

      <div className="bg-[#121212] border border-[#27272A] rounded-sm overflow-hidden" data-testid="downtime-table">
        <table className="w-full text-sm">
          <thead className="bg-[#1E1E1E] text-zinc-400">
            <tr>
              <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Date</th>
              <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Machine</th>
              <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Line</th>
              <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Reason</th>
              <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Category</th>
              <th className="text-right px-3 py-2 text-[10px] font-mono uppercase">Downtime</th>
              <th className="text-right px-3 py-2 text-[10px] font-mono uppercase">Cost Impact</th>
              <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Fixed By</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && <tr><td colSpan={8} className="px-3 py-12 text-center text-zinc-500">No downtimes</td></tr>}
            {filtered.map((d, i) => (
              <tr key={d.id} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`}>
                <td className="px-3 py-2 text-zinc-400">{(d.start_time || "").slice(0, 10)}</td>
                <td className="px-3 py-2 font-medium">{d.machine_name} <span className="text-zinc-500 text-xs font-mono">({d.machine_code})</span></td>
                <td className="px-3 py-2 text-zinc-400 font-mono">{d.line}</td>
                <td className="px-3 py-2">{d.reason}</td>
                <td className="px-3 py-2">
                  <span className="text-[10px] uppercase tracking-wider bg-[#1E1E1E] border border-[#27272A] px-2 py-0.5 rounded-sm">{d.category}</span>
                </td>
                <td className="px-3 py-2 text-right tabular-nums"><Clock size={12} className="inline mr-1 text-zinc-500" />{fmtMins(d.downtime_minutes)}</td>
                <td className="px-3 py-2 text-right tabular-nums text-[#FFC800] font-semibold">₹{fmtINR(d.cost_impact)}</td>
                <td className="px-3 py-2 font-mono text-xs">{d.fixed_by || "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAdd && <LogDowntimeModal machines={machines} onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); refresh(); }} />}
    </div>
  );
}

function LogDowntimeModal({ machines, onClose, onSaved }) {
  const [form, setForm] = useState({
    machine_id: "", line: "EXC", start_time: new Date().toISOString().slice(0, 16),
    end_time: new Date().toISOString().slice(0, 16), reason: "",
    category: "Mechanical", downtime_minutes: 0, cost_impact: 0, fixed_by: "", remarks: "",
  });
  const [err, setErr] = useState("");

  const onMachineChange = (id) => {
    const m = machines.find((x) => x.id === id);
    setForm({ ...form, machine_id: id, line: m?.line || form.line });
  };

  const submit = async (e) => {
    e.preventDefault();
    try { await api.post("/downtimes", form); onSaved(); }
    catch (e) { setErr(formatApiError(e)); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6" onClick={onClose}>
      <div className="bg-[#0A0A0A] border border-[#27272A] rounded-sm w-[640px] max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()} data-testid="log-downtime-modal">
        <div className="px-6 py-4 border-b border-[#27272A] flex items-center justify-between">
          <h2 className="text-lg font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>Log Downtime Event</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-white"><X size={18} /></button>
        </div>
        <form onSubmit={submit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Machine">
              <select value={form.machine_id} onChange={(e) => onMachineChange(e.target.value)} required className="vlv-input" data-testid="downtime-machine">
                <option value="">— Select machine —</option>
                {machines.map((m) => <option key={m.id} value={m.id}>{m.asset_code} · {m.name}</option>)}
              </select>
            </Field>
            <Field label="Category">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="vlv-input" data-testid="downtime-cat">
                {["Mechanical", "Electrical", "Tool", "Material", "Operator"].map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Start Time"><input type="datetime-local" value={form.start_time} onChange={(e) => setForm({ ...form, start_time: e.target.value })} className="vlv-input" /></Field>
            <Field label="End Time"><input type="datetime-local" value={form.end_time} onChange={(e) => setForm({ ...form, end_time: e.target.value })} className="vlv-input" /></Field>
          </div>
          <Field label="Reason"><input value={form.reason} onChange={(e) => setForm({ ...form, reason: e.target.value })} required className="vlv-input" placeholder="e.g. Hydraulic leak on cylinder 2" data-testid="downtime-reason" /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Downtime (min)"><input type="number" value={form.downtime_minutes} onChange={(e) => setForm({ ...form, downtime_minutes: +e.target.value })} className="vlv-input" data-testid="downtime-mins" /></Field>
            <Field label="Cost Impact (₹)"><input type="number" value={form.cost_impact} onChange={(e) => setForm({ ...form, cost_impact: +e.target.value })} className="vlv-input" /></Field>
            <Field label="Fixed By"><input value={form.fixed_by} onChange={(e) => setForm({ ...form, fixed_by: e.target.value.toUpperCase() })} className="vlv-input" placeholder="EMP003" /></Field>
          </div>
          <Field label="Remarks"><input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="vlv-input" /></Field>
          {err && <div className="text-xs text-red-400">{err}</div>}
          <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary" data-testid="downtime-submit">Save</button></div>
        </form>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return <div><label className="block text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-400 mb-1.5">{label}</label>{children}</div>;
}
