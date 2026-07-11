import React, { useEffect, useState } from "react";
import api, { formatApiError } from "@/lib/api";
import { Plus, X, ClipboardText, CheckCircle, WarningOctagon } from "@phosphor-icons/react";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const FOLLOW_UP_OPTIONS = ["", "Tool not available", "Damaged", "Replace", "Missing", "Bent"];

export default function Audits() {
  const [audits, setAudits] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [auditId, setAuditId] = useState(null);

  const refresh = async () => { const r = await api.get("/audits"); setAudits(r.data); };
  useEffect(() => { refresh(); }, []);

  return (
    <div className="p-8" data-testid="audits-page">
      <div className="flex items-end justify-between mb-6 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Module 11 · Monthly Audit</p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>Line Audits</h1>
          <p className="text-sm text-zinc-400 mt-2">Auto-populated from Asset Register · Only In-Service assets · {audits.length} audits</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="vlv-btn-primary flex items-center gap-2" data-testid="new-audit-btn"><Plus size={14} weight="bold" /> New Audit</button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" data-testid="audits-list">
        {audits.length === 0 && <div className="col-span-2 text-center text-zinc-500 py-16">No audits yet</div>}
        {audits.map((a) => {
          const total = (a.entries || []).length;
          let completed = 0, follow_ups = 0;
          (a.entries || []).forEach((e) => {
            const anyMonth = Object.values(e.months || {}).some((m) => m.completed);
            if (anyMonth) completed += 1;
            if (e.follow_up) follow_ups += 1;
          });
          return (
            <button key={a.id} onClick={() => setAuditId(a.id)} className="text-left bg-[#121212] border border-[#27272A] hover:border-[#FFC800] rounded-sm p-5 transition-colors" data-testid={`audit-card-${a.id}`}>
              <div className="flex items-start justify-between mb-3">
                <div>
                  <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#FFC800]">{a.audit_date} · FY {a.year}</p>
                  <h3 className="text-lg font-bold uppercase mt-1" style={{ fontFamily: "Barlow, sans-serif" }}>Line {a.line} · {a.station}</h3>
                  <p className="text-xs text-zinc-400 font-mono mt-1">Auditor · {a.auditor_emp}</p>
                </div>
                <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 border rounded-sm ${
                  a.status === "Completed" ? "bg-green-500/15 text-green-400 border-green-500/30" : "bg-[#FFC800]/15 text-[#FFC800] border-[#FFC800]/30"
                }`}>{a.status}</span>
              </div>
              <div className="grid grid-cols-3 gap-2 mt-3 text-xs">
                <div><div className="text-zinc-500 font-mono uppercase text-[10px]">Assets</div><div className="font-semibold text-base">{total}</div></div>
                <div><div className="text-zinc-500 font-mono uppercase text-[10px]">Audited</div><div className="font-semibold text-base text-green-400">{completed}</div></div>
                <div><div className="text-zinc-500 font-mono uppercase text-[10px]">Follow-ups</div><div className="font-semibold text-base text-red-400">{follow_ups}</div></div>
              </div>
            </button>
          );
        })}
      </div>

      {showCreate && <CreateAuditModal onClose={() => setShowCreate(false)} onCreated={(id) => { setShowCreate(false); refresh(); setAuditId(id); }} />}
      {auditId && <AuditWorkspace auditId={auditId} onClose={() => { setAuditId(null); refresh(); }} />}
    </div>
  );
}

function CreateAuditModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ year: new Date().getFullYear(), line: "EXC", station: "", auditor_emp: "", audit_date: new Date().toISOString().slice(0, 10), notes: "" });
  const [lines, setLines] = useState([]);
  const [stations, setStations] = useState([]);
  const [err, setErr] = useState("");

  useEffect(() => {
    api.get("/lines").then((r) => setLines(r.data));
    api.get("/stations").then((r) => setStations(r.data));
  }, []);

  const filteredStations = stations.filter((s) => s.parent === form.line);

  const submit = async (e) => {
    e.preventDefault();
    try { const r = await api.post("/audits", form); onCreated(r.data.id); }
    catch (e) { setErr(formatApiError(e)); }
  };

  return (
    <ModalShell title="New Monthly Audit" onClose={onClose} testid="create-audit-modal">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-zinc-400 bg-[#1E1E1E] border border-[#27272A] rounded-sm px-3 py-2">
          ℹ Auto-generated from Asset Register · Includes only <strong>In Service</strong> assets assigned to selected Line + Station.
        </p>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Year"><input type="number" value={form.year} onChange={(e) => setForm({ ...form, year: +e.target.value })} required className="vlv-input" /></Field>
          <Field label="Line">
            <select value={form.line} onChange={(e) => setForm({ ...form, line: e.target.value, station: "" })} className="vlv-input" data-testid="audit-line">
              {lines.map((l) => <option key={l.id} value={l.code}>{l.name}</option>)}
            </select>
          </Field>
          <Field label="Station">
            <select value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value })} required className="vlv-input" data-testid="audit-station">
              <option value="">— Select station —</option>
              {filteredStations.map((s) => <option key={s.id} value={s.code}>{s.code}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Audit Date"><input type="date" value={form.audit_date} onChange={(e) => setForm({ ...form, audit_date: e.target.value })} className="vlv-input" /></Field>
          <Field label="Auditor"><input value={form.auditor_emp} onChange={(e) => setForm({ ...form, auditor_emp: e.target.value.toUpperCase() })} required className="vlv-input" placeholder="EMP005" data-testid="audit-emp" /></Field>
        </div>
        <Field label="Notes"><input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="vlv-input" /></Field>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary" data-testid="audit-create">Create & Start</button></div>
      </form>
    </ModalShell>
  );
}

function AuditWorkspace({ auditId, onClose }) {
  const [audit, setAudit] = useState(null);

  const load = async () => { const r = await api.get(`/audits/${auditId}`); setAudit(r.data); };
  useEffect(() => { load(); }, [auditId]);

  const setMonth = async (asset_id, month, completed) => {
    await api.put(`/audits/${auditId}/entry`, { asset_id, month, completed });
    load();
  };
  const setFollowUp = async (asset_id, follow_up, follow_up_remarks) => {
    await api.put(`/audits/${auditId}/entry`, { asset_id, follow_up, follow_up_remarks });
    load();
  };
  const closeAudit = async () => {
    await api.post(`/audits/${auditId}/close`); onClose();
  };

  if (!audit) return null;
  const done = audit.status === "Completed";

  return (
    <div className="fixed inset-0 z-50 bg-[#0A0A0A] overflow-y-auto" data-testid="audit-workspace">
      <div className="sticky top-0 z-10 bg-[#0A0A0A] border-b border-[#27272A] px-8 py-4 flex items-center justify-between">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#FFC800]">Audit · {audit.audit_date} · FY {audit.year}</p>
          <h2 className="text-xl font-bold uppercase" style={{ fontFamily: "Barlow, sans-serif" }}>Line {audit.line} · Station {audit.station} · {audit.auditor_emp}</h2>
        </div>
        <div className="flex gap-2">
          {!done && <button onClick={closeAudit} className="vlv-btn-primary" data-testid="close-audit">Close Audit</button>}
          <button onClick={onClose} className="vlv-btn-secondary">Back</button>
        </div>
      </div>
      <div className="p-8">
        {(audit.entries || []).length === 0 ? (
          <div className="text-center text-zinc-500 py-16">No In-Service assets found for this Line+Station. Add assets first.</div>
        ) : (
          <div className="bg-[#121212] border border-[#27272A] rounded-sm overflow-x-auto" data-testid="audit-grid">
            <table className="w-full text-sm">
              <thead className="bg-[#1E1E1E] text-zinc-400">
                <tr>
                  <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Image</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Asset ID</th>
                  <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Description</th>
                  {MONTHS.map((m, i) => <th key={m} className="text-center px-2 py-2.5 text-[10px] font-mono uppercase">{m}</th>)}
                  <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Follow-up</th>
                </tr>
              </thead>
              <tbody>
                {audit.entries.map((e, idx) => (
                  <tr key={e.asset_id} className={`${idx % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`}>
                    <td className="px-3 py-2">
                      {e.image_url ? <img src={e.image_url} alt="" className="w-10 h-10 object-cover rounded-sm" /> : <div className="w-10 h-10 bg-[#1E1E1E] border border-[#27272A] rounded-sm" />}
                    </td>
                    <td className="px-3 py-2 font-mono text-[#FFC800]">{e.asset_id}</td>
                    <td className="px-3 py-2">{e.description}</td>
                    {MONTHS.map((mn, mi) => {
                      const m = (mi + 1).toString();
                      const ok = e.months?.[m]?.completed;
                      return (
                        <td key={mn} className="px-2 py-2 text-center">
                          <button
                            disabled={done}
                            onClick={() => setMonth(e.asset_id, mi + 1, !ok)}
                            data-testid={`audit-cell-${e.asset_id}-${mi+1}`}
                            className={`w-8 h-8 rounded-sm border ${ok ? "bg-green-500/20 border-green-500/40 text-green-300" : "bg-[#1E1E1E] border-[#27272A] text-zinc-600 hover:border-[#FFC800]"} font-bold text-sm transition-colors`}
                          >
                            {ok ? "✓" : ""}
                          </button>
                        </td>
                      );
                    })}
                    <td className="px-3 py-2">
                      <select
                        value={e.follow_up || ""}
                        disabled={done}
                        onChange={(ev) => setFollowUp(e.asset_id, ev.target.value, e.follow_up_remarks || "")}
                        data-testid={`audit-followup-${e.asset_id}`}
                        className={`bg-[#1E1E1E] border ${e.follow_up ? "border-red-500/40 text-red-300" : "border-[#27272A]"} text-xs rounded-sm py-1 px-2 outline-none focus:border-[#FFC800]`}
                      >
                        {FOLLOW_UP_OPTIONS.map((f) => <option key={f} value={f}>{f || "—"}</option>)}
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}

function ModalShell({ title, onClose, children, testid }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6" onClick={onClose}>
      <div data-testid={testid} onClick={(e) => e.stopPropagation()} className="bg-[#0A0A0A] border border-[#27272A] rounded-sm w-[560px]">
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
