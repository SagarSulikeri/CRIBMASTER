import React, { useEffect, useState } from "react";
import api, { formatApiError } from "@/lib/api";
import { Plus, ClipboardText, Camera, X, CheckCircle, WarningCircle } from "@phosphor-icons/react";

export default function Audits() {
  const [audits, setAudits] = useState([]);
  const [showCreate, setShowCreate] = useState(false);
  const [auditId, setAuditId] = useState(null);

  const refresh = async () => {
    const r = await api.get("/audits");
    setAudits(r.data);
  };
  useEffect(() => { refresh(); }, []);

  return (
    <div className="p-8" data-testid="audits-page">
      <div className="flex items-end justify-between mb-6 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Module 03 · Monthly Audit</p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>
            Line Audits
          </h1>
          <p className="text-sm text-zinc-400 mt-2">Stock verification with photo evidence · {audits.length} audits logged</p>
        </div>
        <button onClick={() => setShowCreate(true)} className="vlv-btn-primary flex items-center gap-2" data-testid="new-audit-btn">
          <Plus size={14} weight="bold" /> New Audit
        </button>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4" data-testid="audits-list">
        {audits.length === 0 && <div className="col-span-2 text-center text-zinc-500 py-16">No audits yet. Click <strong>New Audit</strong> to start.</div>}
        {audits.map((a) => (
          <button key={a.id} onClick={() => setAuditId(a.id)} className="text-left bg-[#121212] border border-[#27272A] hover:border-[#FFC800] rounded-sm p-5 transition-colors" data-testid={`audit-card-${a.id}`}>
            <div className="flex items-start justify-between mb-3">
              <div>
                <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#FFC800]">{a.audit_date}</p>
                <h3 className="text-lg font-bold uppercase mt-1" style={{ fontFamily: "Barlow, sans-serif" }}>Line {a.line}</h3>
                <p className="text-xs text-zinc-400 font-mono mt-1">Auditor · {a.auditor_emp}</p>
              </div>
              <span className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 border rounded-sm ${
                a.status === "Completed" ? "bg-green-500/15 text-green-400 border-green-500/30" : "bg-[#FFC800]/15 text-[#FFC800] border-[#FFC800]/30"
              }`}>{a.status}</span>
            </div>
            {a.status === "Completed" && (
              <div className="grid grid-cols-3 gap-2 mt-3 text-xs">
                <div><div className="text-zinc-500 font-mono uppercase text-[10px]">Items</div><div className="font-semibold text-base">{a.total_items}</div></div>
                <div><div className="text-zinc-500 font-mono uppercase text-[10px]">Matched</div><div className="font-semibold text-base text-green-400">{a.matched}</div></div>
                <div><div className="text-zinc-500 font-mono uppercase text-[10px]">Variance</div><div className="font-semibold text-base text-red-400">{a.mismatched}</div></div>
              </div>
            )}
            {a.notes && <p className="text-xs text-zinc-500 mt-3 italic">{a.notes}</p>}
          </button>
        ))}
      </div>

      {showCreate && <CreateAuditModal onClose={() => setShowCreate(false)} onCreated={(id) => { setShowCreate(false); refresh(); setAuditId(id); }} />}
      {auditId && <AuditWorkspace auditId={auditId} onClose={() => { setAuditId(null); refresh(); }} />}
    </div>
  );
}

function CreateAuditModal({ onClose, onCreated }) {
  const [form, setForm] = useState({ line: "EXC", audit_date: new Date().toISOString().slice(0, 10), auditor_emp: "", notes: "" });
  const [lines, setLines] = useState([]);
  const [err, setErr] = useState("");

  useEffect(() => { api.get("/lines").then((r) => setLines(r.data)); }, []);

  const submit = async (e) => {
    e.preventDefault();
    try { const r = await api.post("/audits", form); onCreated(r.data.id); }
    catch (e) { setErr(formatApiError(e)); }
  };

  return (
    <ModalShell title="New Audit" onClose={onClose} testid="create-audit-modal">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Production Line">
          <select value={form.line} onChange={(e) => setForm({ ...form, line: e.target.value })} className="vlv-input" data-testid="audit-line">
            {lines.map((l) => <option key={l.id} value={l.code}>{l.name} ({l.code})</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Audit Date"><input type="date" value={form.audit_date} onChange={(e) => setForm({ ...form, audit_date: e.target.value })} className="vlv-input" /></Field>
          <Field label="Auditor Employee ID"><input value={form.auditor_emp} onChange={(e) => setForm({ ...form, auditor_emp: e.target.value.toUpperCase() })} required className="vlv-input" placeholder="EMP005" data-testid="audit-emp" /></Field>
        </div>
        <Field label="Notes"><input value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} className="vlv-input" /></Field>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary" data-testid="audit-submit">Create & Start</button></div>
      </form>
    </ModalShell>
  );
}

function AuditWorkspace({ auditId, onClose }) {
  const [audit, setAudit] = useState(null);
  const [items, setItems] = useState([]);
  const [checks, setChecks] = useState({});
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    api.get(`/audits/${auditId}`).then((r) => {
      setAudit(r.data);
      if (r.data.status === "Completed") {
        const c = {};
        (r.data.items || []).forEach((it) => { c[it.item_id] = { actual_qty: it.actual_qty, photo_url: it.photo_url, remarks: it.remarks }; });
        setChecks(c);
      }
    });
    api.get("/items").then((r) => setItems(r.data));
  }, [auditId]);

  const setCheck = (item_id, patch) => setChecks((c) => ({ ...c, [item_id]: { ...(c[item_id] || {}), ...patch } }));

  const onPhoto = (item_id, file) => {
    const reader = new FileReader();
    reader.onload = () => setCheck(item_id, { photo_url: reader.result });
    reader.readAsDataURL(file);
  };

  const submit = async () => {
    setSubmitting(true);
    const payload = {
      items: items.map((it) => ({
        item_id: it.id, expected_qty: it.current_stock,
        actual_qty: Number(checks[it.id]?.actual_qty ?? it.current_stock),
        photo_url: checks[it.id]?.photo_url || "",
        remarks: checks[it.id]?.remarks || "",
      }))
    };
    await api.post(`/audits/${auditId}/submit`, payload);
    setSubmitting(false);
    onClose();
  };

  if (!audit) return null;
  const done = audit.status === "Completed";

  return (
    <div className="fixed inset-0 z-50 bg-[#0A0A0A] overflow-y-auto" data-testid="audit-workspace">
      <div className="sticky top-0 z-10 bg-[#0A0A0A] border-b border-[#27272A] px-8 py-4 flex items-center justify-between">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#FFC800]">Audit · {audit.audit_date}</p>
          <h2 className="text-xl font-bold uppercase" style={{ fontFamily: "Barlow, sans-serif" }}>Line {audit.line} · {audit.auditor_emp}</h2>
        </div>
        <div className="flex gap-2">
          {!done && <button onClick={submit} disabled={submitting} className="vlv-btn-primary" data-testid="audit-finalize">{submitting ? "Submitting…" : "Submit Audit"}</button>}
          <button onClick={onClose} className="vlv-btn-secondary">Close</button>
        </div>
      </div>

      <div className="p-8">
        <div className="bg-[#121212] border border-[#27272A] rounded-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-[#1E1E1E] text-zinc-400">
              <tr>
                <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Item</th>
                <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Category</th>
                <th className="text-right px-3 py-2 text-[10px] font-mono uppercase">Expected</th>
                <th className="text-right px-3 py-2 text-[10px] font-mono uppercase w-28">Actual</th>
                <th className="text-center px-3 py-2 text-[10px] font-mono uppercase">Variance</th>
                <th className="text-left px-3 py-2 text-[10px] font-mono uppercase w-28">Photo</th>
                <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Remarks</th>
              </tr>
            </thead>
            <tbody>
              {items.map((it, i) => {
                const actual = Number(checks[it.id]?.actual_qty ?? it.current_stock);
                const variance = actual - it.current_stock;
                const photo = checks[it.id]?.photo_url;
                return (
                  <tr key={it.id} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`} data-testid={`audit-row-${i}`}>
                    <td className="px-3 py-2 font-medium">{it.item_name}</td>
                    <td className="px-3 py-2 text-zinc-400 text-xs">{it.sub_category}</td>
                    <td className="px-3 py-2 text-right tabular-nums">{it.current_stock}</td>
                    <td className="px-3 py-2">
                      <input type="number" disabled={done} value={checks[it.id]?.actual_qty ?? it.current_stock}
                        onChange={(e) => setCheck(it.id, { actual_qty: e.target.value })}
                        className="w-full bg-[#1E1E1E] border border-[#27272A] focus:border-[#FFC800] outline-none rounded-sm py-1 px-2 text-sm text-right" data-testid={`audit-actual-${i}`} />
                    </td>
                    <td className="px-3 py-2 text-center">
                      {variance === 0 ? (
                        <span className="text-green-400 inline-flex items-center gap-1 text-xs"><CheckCircle size={14} /> Match</span>
                      ) : (
                        <span className={`inline-flex items-center gap-1 text-xs ${variance < 0 ? "text-red-400" : "text-[#FFC800]"}`}>
                          <WarningCircle size={14} /> {variance > 0 ? `+${variance}` : variance}
                        </span>
                      )}
                    </td>
                    <td className="px-3 py-2">
                      {photo ? (
                        <img src={photo} alt="evidence" className="w-12 h-12 object-cover rounded-sm border border-[#27272A]" />
                      ) : !done ? (
                        <label className="flex items-center gap-1 text-[10px] uppercase tracking-wider text-zinc-500 hover:text-[#FFC800] cursor-pointer">
                          <Camera size={14} weight="duotone" /> Upload
                          <input type="file" accept="image/*" capture="environment" onChange={(e) => e.target.files[0] && onPhoto(it.id, e.target.files[0])} className="hidden" data-testid={`audit-photo-${i}`} />
                        </label>
                      ) : <span className="text-zinc-600 text-[10px]">—</span>}
                    </td>
                    <td className="px-3 py-2">
                      <input disabled={done} value={checks[it.id]?.remarks || ""} onChange={(e) => setCheck(it.id, { remarks: e.target.value })}
                        className="w-full bg-[#1E1E1E] border border-[#27272A] focus:border-[#FFC800] outline-none rounded-sm py-1 px-2 text-sm" placeholder="Optional" />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

function ModalShell({ title, onClose, children, testid }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6" onClick={onClose}>
      <div data-testid={testid} onClick={(e) => e.stopPropagation()} className="bg-[#0A0A0A] border border-[#27272A] rounded-sm w-[560px] max-h-[90vh] overflow-y-auto">
        <div className="px-6 py-4 border-b border-[#27272A] flex items-center justify-between">
          <h2 className="text-lg font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>{title}</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-white"><X size={18} /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return <div><label className="block text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-400 mb-1.5">{label}</label>{children}</div>;
}
