import React, { useEffect, useMemo, useState } from "react";
import api, { formatApiError } from "@/lib/api";
import { Plus, Download, X, PencilSimple } from "@phosphor-icons/react";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export default function Production() {
  const [year, setYear] = useState(new Date().getFullYear());
  const [rows, setRows] = useState([]);
  const [lines, setLines] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [editCell, setEditCell] = useState(null);

  const load = async () => {
    const r = await api.get("/production?year=" + year);
    setRows(r.data);
  };
  useEffect(() => { load(); }, [year]);
  useEffect(() => { api.get("/lines").then((r) => setLines(r.data)); }, []);

  // grid: line × month
  const grid = useMemo(() => {
    const g = {};
    lines.forEach((l) => { g[l.code] = { name: l.name, months: Array(12).fill(null) }; });
    rows.forEach((r) => {
      if (!g[r.line]) g[r.line] = { name: r.line, months: Array(12).fill(null) };
      g[r.line].months[r.month - 1] = r;
    });
    return g;
  }, [rows, lines]);

  const total = useMemo(() => {
    const t = Array(12).fill(0); let g = 0;
    Object.values(grid).forEach((row) => row.months.forEach((m, i) => { if (m) { t[i] += m.machines_produced; g += m.machines_produced; } }));
    return { months: t, grand: g };
  }, [grid]);

  const exportXlsx = async () => {
    const r = await api.get("/reports/production/xlsx", { responseType: "blob" });
    const url = URL.createObjectURL(new Blob([r.data]));
    const a = document.createElement("a"); a.href = url; a.download = "production.xlsx"; a.click();
  };

  return (
    <div className="p-8" data-testid="production-page">
      <div className="flex items-end justify-between mb-6 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Module 16 · Production</p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>Production Register</h1>
          <p className="text-sm text-zinc-400 mt-2">Annual production table · {total.grand} machines produced in {year}</p>
        </div>
        <div className="flex gap-2">
          <select value={year} onChange={(e) => setYear(+e.target.value)} className="vlv-input max-w-[120px]" data-testid="prod-year">
            {[year + 1, year, year - 1, year - 2, year - 3].map((y) => <option key={y}>{y}</option>)}
          </select>
          <button onClick={exportXlsx} className="vlv-btn-secondary flex items-center gap-2"><Download size={14} weight="duotone" /> Export</button>
          <button onClick={() => setShowAdd(true)} className="vlv-btn-primary flex items-center gap-2" data-testid="add-production-btn"><Plus size={14} weight="bold" /> Add Production</button>
        </div>
      </div>

      <div className="bg-[#121212] border border-[#27272A] rounded-sm overflow-x-auto" data-testid="production-grid">
        <table className="w-full text-sm">
          <thead className="bg-[#1E1E1E] text-zinc-400">
            <tr>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase sticky left-0 bg-[#1E1E1E]">Line</th>
              {MONTHS.map((m) => <th key={m} className="text-center px-3 py-2.5 text-[10px] font-mono uppercase">{m}</th>)}
              <th className="text-right px-3 py-2.5 text-[10px] font-mono uppercase">Total</th>
            </tr>
          </thead>
          <tbody>
            {Object.entries(grid).map(([code, row], i) => {
              const sum = row.months.reduce((s, m) => s + (m?.machines_produced || 0), 0);
              return (
                <tr key={code} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`}>
                  <td className="px-3 py-2 font-mono font-bold text-[#FFC800] sticky left-0 bg-inherit">{code}<div className="text-[10px] text-zinc-500 font-normal">{row.name}</div></td>
                  {row.months.map((m, idx) => (
                    <td key={idx} className="px-3 py-2 text-center tabular-nums">
                      {m ? (
                        <button onClick={() => setEditCell(m)} className="hover:text-[#FFC800] font-semibold" data-testid={`prod-cell-${code}-${idx+1}`}>{m.machines_produced}</button>
                      ) : <span className="text-zinc-700">—</span>}
                    </td>
                  ))}
                  <td className="px-3 py-2 text-right tabular-nums font-bold text-[#FFC800]">{sum}</td>
                </tr>
              );
            })}
            <tr className="bg-[#1E1E1E] border-t-2 border-[#FFC800]">
              <td className="px-3 py-2 font-mono uppercase text-[10px] sticky left-0 bg-[#1E1E1E]">Total</td>
              {total.months.map((t, i) => <td key={i} className="px-3 py-2 text-center tabular-nums font-semibold">{t || ""}</td>)}
              <td className="px-3 py-2 text-right tabular-nums font-bold text-[#FFC800]">{total.grand}</td>
            </tr>
          </tbody>
        </table>
      </div>

      {showAdd && <ProductionModal year={year} lines={lines} onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); load(); }} />}
      {editCell && <EditCellModal cell={editCell} onClose={() => setEditCell(null)} onSaved={() => { setEditCell(null); load(); }} />}
    </div>
  );
}

function ProductionModal({ year, lines, onClose, onSaved }) {
  const [form, setForm] = useState({ year, month: 1, line: lines[0]?.code || "EXC", machines_produced: 0 });
  const [err, setErr] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post("/production", form); onSaved(); }
    catch (e) { setErr(formatApiError(e)); }
  };
  return (
    <ModalShell title="Add Production Entry" onClose={onClose} testid="add-prod-modal">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-zinc-400 bg-[#1E1E1E] border border-[#27272A] rounded-sm px-3 py-2">One entry per Year + Month + Line. Duplicates not allowed.</p>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Year"><input type="number" value={form.year} onChange={(e) => setForm({ ...form, year: +e.target.value })} required className="vlv-input" data-testid="prod-year-in" /></Field>
          <Field label="Month">
            <select value={form.month} onChange={(e) => setForm({ ...form, month: +e.target.value })} className="vlv-input" data-testid="prod-month">
              {MONTHS.map((m, i) => <option key={m} value={i+1}>{m}</option>)}
            </select>
          </Field>
          <Field label="Line">
            <select value={form.line} onChange={(e) => setForm({ ...form, line: e.target.value })} className="vlv-input" data-testid="prod-line">
              {lines.map((l) => <option key={l.id} value={l.code}>{l.name}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Machines Produced"><input type="number" min="0" value={form.machines_produced} onChange={(e) => setForm({ ...form, machines_produced: +e.target.value })} required className="vlv-input" data-testid="prod-machines" /></Field>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary" data-testid="submit-prod">Save</button></div>
      </form>
    </ModalShell>
  );
}

function EditCellModal({ cell, onClose, onSaved }) {
  const [val, setVal] = useState(cell.machines_produced);
  const submit = async (e) => { e.preventDefault(); await api.put(`/production/${cell.id}`, { machines_produced: val }); onSaved(); };
  return (
    <ModalShell title={`Edit · ${MONTHS[cell.month-1]} ${cell.year} · ${cell.line}`} onClose={onClose} testid="edit-cell-modal">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Machines Produced"><input type="number" value={val} onChange={(e) => setVal(+e.target.value)} className="vlv-input" /></Field>
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary">Update</button></div>
      </form>
    </ModalShell>
  );
}

function ModalShell({ title, onClose, children, testid }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6" onClick={onClose}>
      <div data-testid={testid} onClick={(e) => e.stopPropagation()} className="bg-[#0A0A0A] border border-[#27272A] rounded-sm w-[520px]">
        <div className="px-6 py-4 border-b border-[#27272A] flex items-center justify-between">
          <h2 className="text-lg font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>{title}</h2>
          <button onClick={onClose}><X size={18} className="text-zinc-400" /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return <div><label className="block text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-400 mb-1.5">{label}</label>{children}</div>;
}
