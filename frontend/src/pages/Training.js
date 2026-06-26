import React, { useEffect, useMemo, useState } from "react";
import api, { formatApiError } from "@/lib/api";
import { Plus, X, Certificate, GraduationCap } from "@phosphor-icons/react";

const STATUS_STYLES = {
  Completed: "bg-green-500/15 text-green-400 border-green-500/30",
  Scheduled: "bg-[#FFC800]/15 text-[#FFC800] border-[#FFC800]/30",
  Expired: "bg-red-500/15 text-red-400 border-red-500/30",
};

export default function Training() {
  const [rows, setRows] = useState([]);
  const [showAdd, setShowAdd] = useState(false);
  const [filter, setFilter] = useState("All");

  const refresh = async () => { const r = await api.get("/trainings"); setRows(r.data); };
  useEffect(() => { refresh(); }, []);

  const matrix = useMemo(() => {
    const emps = {};
    rows.forEach((r) => {
      if (filter !== "All" && r.category !== filter) return;
      const e = emps[r.employee_id] || (emps[r.employee_id] = { employee_id: r.employee_id, trainings: [] });
      e.trainings.push(r);
    });
    return Object.values(emps);
  }, [rows, filter]);

  return (
    <div className="p-8" data-testid="training-page">
      <div className="flex items-end justify-between mb-6 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Module 07 · Training</p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>Skill & Training Matrix</h1>
          <p className="text-sm text-zinc-400 mt-2">{rows.length} training records · {new Set(rows.map(r => r.employee_id)).size} employees tracked</p>
        </div>
        <div className="flex gap-2">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="vlv-input max-w-[180px]">
            {["All", "Safety", "Technical", "Quality", "Compliance"].map((c) => <option key={c}>{c}</option>)}
          </select>
          <button onClick={() => setShowAdd(true)} className="vlv-btn-primary flex items-center gap-2" data-testid="add-training-btn">
            <Plus size={14} weight="bold" /> Log Training
          </button>
        </div>
      </div>

      <div className="space-y-3" data-testid="training-list">
        {matrix.length === 0 && <div className="text-center text-zinc-500 py-16">No training records</div>}
        {matrix.map((e) => (
          <div key={e.employee_id} className="bg-[#121212] border border-[#27272A] rounded-sm overflow-hidden">
            <div className="px-5 py-3 bg-[#1E1E1E] border-b border-[#27272A] flex items-center gap-3">
              <GraduationCap size={18} weight="duotone" className="text-[#FFC800]" />
              <h3 className="font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>{e.employee_id}</h3>
              <span className="text-xs text-zinc-500 font-mono">{e.trainings.length} courses</span>
            </div>
            <table className="w-full text-sm">
              <thead className="text-zinc-500">
                <tr>
                  <th className="text-left px-5 py-2 text-[10px] font-mono uppercase">Course</th>
                  <th className="text-left px-5 py-2 text-[10px] font-mono uppercase">Category</th>
                  <th className="text-left px-5 py-2 text-[10px] font-mono uppercase">Date</th>
                  <th className="text-left px-5 py-2 text-[10px] font-mono uppercase">Valid Until</th>
                  <th className="text-right px-5 py-2 text-[10px] font-mono uppercase">Score</th>
                  <th className="text-center px-5 py-2 text-[10px] font-mono uppercase">Status</th>
                </tr>
              </thead>
              <tbody>
                {e.trainings.map((t, i) => (
                  <tr key={t.id} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`}>
                    <td className="px-5 py-2 font-medium">{t.training_name}</td>
                    <td className="px-5 py-2 text-zinc-400">{t.category}</td>
                    <td className="px-5 py-2 text-zinc-400 font-mono text-xs">{t.date}</td>
                    <td className="px-5 py-2 text-zinc-400 font-mono text-xs">{t.valid_until || "—"}</td>
                    <td className="px-5 py-2 text-right tabular-nums">{t.score || "—"}</td>
                    <td className="px-5 py-2 text-center">
                      <span className={`text-[10px] uppercase font-semibold tracking-wider px-2 py-0.5 border rounded-sm ${STATUS_STYLES[t.status]}`}>{t.status}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>

      {showAdd && <AddTrainingModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); refresh(); }} />}
    </div>
  );
}

function AddTrainingModal({ onClose, onSaved }) {
  const [form, setForm] = useState({
    employee_id: "", training_name: "", category: "Safety", trainer: "",
    date: new Date().toISOString().slice(0, 10), valid_until: "", score: "", status: "Completed", remarks: "",
  });
  const [err, setErr] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/trainings", { ...form, score: form.score ? Number(form.score) : null });
      onSaved();
    } catch (e) { setErr(formatApiError(e)); }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="bg-[#0A0A0A] border border-[#27272A] rounded-sm w-[600px]" data-testid="add-training-modal">
        <div className="px-6 py-4 border-b border-[#27272A] flex items-center justify-between">
          <h2 className="text-lg font-bold uppercase" style={{ fontFamily: "Barlow, sans-serif" }}>Log Training</h2>
          <button onClick={onClose}><X size={18} className="text-zinc-400" /></button>
        </div>
        <form onSubmit={submit} className="p-6 space-y-4">
          <div className="grid grid-cols-2 gap-3">
            <Field label="Employee ID"><input value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value.toUpperCase() })} required className="vlv-input" data-testid="training-emp" /></Field>
            <Field label="Category">
              <select value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} className="vlv-input">
                {["Safety", "Technical", "Quality", "Compliance"].map((c) => <option key={c}>{c}</option>)}
              </select>
            </Field>
          </div>
          <Field label="Training Name"><input value={form.training_name} onChange={(e) => setForm({ ...form, training_name: e.target.value })} required className="vlv-input" data-testid="training-name" /></Field>
          <div className="grid grid-cols-3 gap-3">
            <Field label="Date"><input type="date" value={form.date} onChange={(e) => setForm({ ...form, date: e.target.value })} className="vlv-input" /></Field>
            <Field label="Valid Until"><input type="date" value={form.valid_until} onChange={(e) => setForm({ ...form, valid_until: e.target.value })} className="vlv-input" /></Field>
            <Field label="Score"><input type="number" step="0.1" value={form.score} onChange={(e) => setForm({ ...form, score: e.target.value })} className="vlv-input" /></Field>
          </div>
          <Field label="Trainer"><input value={form.trainer} onChange={(e) => setForm({ ...form, trainer: e.target.value })} className="vlv-input" /></Field>
          {err && <div className="text-xs text-red-400">{err}</div>}
          <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary" data-testid="training-submit">Save</button></div>
        </form>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return <div><label className="block text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-400 mb-1.5">{label}</label>{children}</div>;
}
