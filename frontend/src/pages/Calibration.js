import React, { useEffect, useMemo, useState } from "react";
import api, { formatApiError } from "@/lib/api";
import { Plus, X, Wrench, Download, MagnifyingGlass } from "@phosphor-icons/react";

const DUE_STYLES = {
  Valid: "bg-green-500/15 text-green-400 border-green-500/30",
  "Due Soon": "bg-[#FFC800]/15 text-[#FFC800] border-[#FFC800]/30",
  Overdue: "bg-red-500/15 text-red-400 border-red-500/30",
  "N/A": "bg-zinc-700/40 text-zinc-400 border-zinc-700",
};
const STATUS_STYLES = {
  "In Service": "bg-green-500/15 text-green-400 border-green-500/30",
  "Spare": "bg-blue-500/15 text-blue-300 border-blue-500/30",
  "Under Calibration": "bg-purple-500/15 text-purple-300 border-purple-500/30",
  "Damaged": "bg-red-500/15 text-red-400 border-red-500/30",
  "Scrapped": "bg-zinc-700/40 text-zinc-300 border-zinc-600",
};

export default function Calibration() {
  const [tools, setTools] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [showAdd, setShowAdd] = useState(false);
  const [issueTarget, setIssueTarget] = useState(null);
  const [recalTarget, setRecalTarget] = useState(null);
  const [detail, setDetail] = useState(null);
  const [toolTypes, setToolTypes] = useState([]);

  const refresh = async () => {
    setLoading(true);
    const r = await api.get("/tools");
    setTools(r.data);
    setLoading(false);
  };

  useEffect(() => {
    refresh();
    api.get("/tool-type-catalog").then((r) => setToolTypes(r.data));
  }, []);

  const filtered = useMemo(() => tools.filter((t) => {
    if (typeFilter !== "All" && t.tool_type !== typeFilter) return false;
    if (statusFilter !== "All" && t.status !== statusFilter) return false;
    if (search && !`${t.tool_id} ${t.brand} ${t.line} ${t.station}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }), [tools, search, typeFilter, statusFilter]);

  const exportXlsx = async () => {
    const r = await api.get("/reports/calibration-due/xlsx", { responseType: "blob" });
    const url = URL.createObjectURL(new Blob([r.data]));
    const a = document.createElement("a"); a.href = url; a.download = "calibration_due.xlsx"; a.click();
  };

  return (
    <div className="p-8" data-testid="calibration-page">
      <div className="flex items-end justify-between mb-6 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Module 13 · Tool Calibration</p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>
            Tool Calibration Register
          </h1>
          <p className="text-sm text-zinc-400 mt-2">Torque Wrench · Torque Gun · Impact Wrench · Electric Gun · Pneumatic Gun · {filtered.length} tools</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportXlsx} className="vlv-btn-secondary flex items-center gap-2" data-testid="export-cal"><Download size={14} weight="duotone" /> Export</button>
          <button onClick={() => setShowAdd(true)} className="vlv-btn-primary flex items-center gap-2" data-testid="add-tool-btn"><Plus size={14} weight="bold" /> Add Tool</button>
        </div>
      </div>

      <div className="flex gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[260px] max-w-md">
          <MagnifyingGlass size={14} weight="duotone" className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search Tool ID, brand, line, station..."
            className="w-full bg-[#121212] border border-[#27272A] focus:border-[#FFC800] outline-none rounded-sm py-2 pl-9 pr-3 text-sm" data-testid="tool-search" />
        </div>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="vlv-input max-w-[200px]" data-testid="filter-tool-type">
          <option>All</option>
          {toolTypes.map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="vlv-input max-w-[180px]" data-testid="filter-tool-status">
          {["All", "In Service", "Spare", "Under Calibration", "Damaged"].map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      <div className="bg-[#121212] border border-[#27272A] rounded-sm overflow-x-auto" data-testid="tools-grid">
        <table className="w-full text-sm">
          <thead className="bg-[#1E1E1E] text-zinc-400">
            <tr>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Tool ID</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Type</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Head Size</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Torque / Range</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Brand</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Line · Station</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Calibrated</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Next Due</th>
              <th className="text-center px-3 py-2.5 text-[10px] font-mono uppercase">Due</th>
              <th className="text-center px-3 py-2.5 text-[10px] font-mono uppercase">Status</th>
              <th className="text-center px-3 py-2.5 text-[10px] font-mono uppercase">Action</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={11} className="px-5 py-12 text-center text-zinc-500">Loading…</td></tr>}
            {!loading && filtered.length === 0 && <tr><td colSpan={11} className="px-5 py-12 text-center text-zinc-500">No tools</td></tr>}
            {filtered.map((t, i) => (
              <tr key={t.id} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A] hover:bg-[#1A1A1A]`} data-testid={`tool-row-${i}`}>
                <td className="px-3 py-2 font-mono text-[#FFC800]">{t.tool_id}</td>
                <td className="px-3 py-2 text-xs">{t.tool_type}</td>
                <td className="px-3 py-2 text-zinc-400 text-xs">{t.head_size || "—"}</td>
                <td className="px-3 py-2 text-zinc-400 text-xs">{t.torque_value || t.tool_range || "—"}</td>
                <td className="px-3 py-2 text-zinc-400">{t.brand || "—"}</td>
                <td className="px-3 py-2 font-mono text-xs">{t.line || "—"} · {t.station || "—"}</td>
                <td className="px-3 py-2 text-zinc-400 font-mono text-xs">{t.calibrated_on || "—"}</td>
                <td className="px-3 py-2 text-zinc-400 font-mono text-xs">{t.next_calibration_due || "—"}</td>
                <td className="px-3 py-2 text-center">
                  <span className={`inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 border rounded-sm ${DUE_STYLES[t.calibration_due_status]}`}>{t.calibration_due_status}</span>
                </td>
                <td className="px-3 py-2 text-center">
                  <span className={`inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 border rounded-sm ${STATUS_STYLES[t.status]}`}>{t.status}</span>
                </td>
                <td className="px-3 py-2 text-center text-[11px] uppercase tracking-wider font-semibold">
                  {t.status === "Spare" && <button onClick={() => setIssueTarget(t)} className="text-[#FFC800] hover:underline mr-2" data-testid={`issue-tool-${i}`}>Issue</button>}
                  {(t.status === "In Service" || t.status === "Under Calibration") && <button onClick={() => setRecalTarget(t)} className="text-[#FFC800] hover:underline mr-2" data-testid={`recal-${i}`}>Recalibrate</button>}
                  <button onClick={() => setDetail(t)} className="text-zinc-400 hover:text-white">View</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAdd && <AddToolModal toolTypes={toolTypes} onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); refresh(); }} />}
      {issueTarget && <IssueToolModal tool={issueTarget} onClose={() => setIssueTarget(null)} onSaved={() => { setIssueTarget(null); refresh(); }} />}
      {recalTarget && <RecalibrateModal tool={recalTarget} onClose={() => setRecalTarget(null)} onSaved={() => { setRecalTarget(null); refresh(); }} />}
      {detail && <ToolDetailModal tool={detail} onClose={() => setDetail(null)} />}
    </div>
  );
}

function AddToolModal({ toolTypes, onClose, onSaved }) {
  const [form, setForm] = useState({
    tool_id: "", tool_type: toolTypes[0] || "Torque Wrench",
    head_size: "", torque_value: "", tool_range: "", brand: "", remarks: "", image_url: "",
  });
  const [err, setErr] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post("/tools", form); onSaved(); }
    catch (e) { setErr(formatApiError(e)); }
  };
  return (
    <ModalShell title="Add Tool (Spare)" onClose={onClose} testid="add-tool-modal">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-zinc-400 bg-[#1E1E1E] border border-[#27272A] rounded-sm px-3 py-2">
          ℹ New tools enter as <strong>Spare</strong>. Calibration begins only when tool is issued to a production line.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Tool ID (manual)"><input value={form.tool_id} onChange={(e) => setForm({ ...form, tool_id: e.target.value.toUpperCase() })} required className="vlv-input" data-testid="tool-id" /></Field>
          <Field label="Tool Type">
            <select value={form.tool_type} onChange={(e) => setForm({ ...form, tool_type: e.target.value })} className="vlv-input" data-testid="tool-type">
              {toolTypes.map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Head Size"><input value={form.head_size} onChange={(e) => setForm({ ...form, head_size: e.target.value })} className="vlv-input" placeholder='1/2"' /></Field>
          <Field label="Torque Value"><input value={form.torque_value} onChange={(e) => setForm({ ...form, torque_value: e.target.value })} className="vlv-input" placeholder="10-100 Nm" /></Field>
          <Field label="Tool Range"><input value={form.tool_range} onChange={(e) => setForm({ ...form, tool_range: e.target.value })} className="vlv-input" /></Field>
        </div>
        <Field label="Brand"><input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className="vlv-input" /></Field>
        <Field label="Remarks"><input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="vlv-input" /></Field>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary" data-testid="submit-tool">Add Tool</button></div>
      </form>
    </ModalShell>
  );
}

function IssueToolModal({ tool, onClose, onSaved }) {
  const [form, setForm] = useState({
    line: "", station: "", calibrated_on: new Date().toISOString().slice(0, 10),
    calibration_frequency_days: 365, calibration_vendor: "", certificate_url: "", issued_to: "",
  });
  const [err, setErr] = useState("");
  const [lines, setLines] = useState([]);
  useEffect(() => { api.get("/lines").then((r) => { setLines(r.data); setForm((f) => ({ ...f, line: r.data[0]?.code || "" })); }); }, []);

  const onFile = (file) => {
    if (file.size > 3 * 1024 * 1024) { setErr("File too large (max 3MB)"); return; }
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, certificate_url: reader.result }));
    reader.readAsDataURL(file);
  };

  const submit = async (e) => {
    e.preventDefault();
    try { await api.post(`/tools/${tool.id}/issue`, form); onSaved(); }
    catch (e) { setErr(formatApiError(e)); }
  };

  return (
    <ModalShell title={`Issue Tool · ${tool.tool_id}`} onClose={onClose} testid="issue-tool-modal">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-[#FFC800] bg-[#FFC800]/10 border border-[#FFC800]/30 rounded-sm px-3 py-2">
          ⓘ Per PRD: when issuing a Spare tool, you MUST record calibration info. Next Due is auto-calculated.
        </p>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Line">
            <select value={form.line} onChange={(e) => setForm({ ...form, line: e.target.value })} required className="vlv-input" data-testid="issue-line">
              {lines.map((l) => <option key={l.id} value={l.code}>{l.name} ({l.code})</option>)}
            </select>
          </Field>
          <Field label="Station"><input value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value })} required className="vlv-input" data-testid="issue-station" /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Calibrated On"><input type="date" value={form.calibrated_on} onChange={(e) => setForm({ ...form, calibrated_on: e.target.value })} required className="vlv-input" data-testid="issue-cal-date" /></Field>
          <Field label="Frequency (days)"><input type="number" value={form.calibration_frequency_days} onChange={(e) => setForm({ ...form, calibration_frequency_days: +e.target.value })} className="vlv-input" /></Field>
          <Field label="Calibration Vendor"><input value={form.calibration_vendor} onChange={(e) => setForm({ ...form, calibration_vendor: e.target.value })} className="vlv-input" /></Field>
        </div>
        <Field label="Issued To (Employee)"><input value={form.issued_to} onChange={(e) => setForm({ ...form, issued_to: e.target.value.toUpperCase() })} className="vlv-input" placeholder="EMP001" /></Field>
        <Field label="Certificate Upload">
          <input type="file" accept="application/pdf,image/*" onChange={(e) => e.target.files[0] && onFile(e.target.files[0])} className="vlv-input" />
          {form.certificate_url && <p className="text-[10px] text-green-400 mt-1">✓ Certificate attached</p>}
        </Field>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary" data-testid="confirm-issue">Issue Tool</button></div>
      </form>
    </ModalShell>
  );
}

function RecalibrateModal({ tool, onClose, onSaved }) {
  const [form, setForm] = useState({
    calibrated_on: new Date().toISOString().slice(0, 10),
    calibration_frequency_days: tool.calibration_frequency_days || 365,
    calibration_vendor: tool.calibration_vendor || "", certificate_url: "",
    cost: 0, result: "Pass", certificate_no: "", remarks: "",
  });
  const [err, setErr] = useState("");
  const onFile = (file) => {
    if (file.size > 3 * 1024 * 1024) { setErr("File too large"); return; }
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, certificate_url: reader.result }));
    reader.readAsDataURL(file);
  };
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post(`/tools/${tool.id}/recalibrate`, form); onSaved(); }
    catch (e) { setErr(formatApiError(e)); }
  };
  return (
    <ModalShell title={`Record Calibration · ${tool.tool_id}`} onClose={onClose} testid="recalibrate-modal">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Calibrated On"><input type="date" value={form.calibrated_on} onChange={(e) => setForm({ ...form, calibrated_on: e.target.value })} required className="vlv-input" /></Field>
          <Field label="Frequency (days)"><input type="number" value={form.calibration_frequency_days} onChange={(e) => setForm({ ...form, calibration_frequency_days: +e.target.value })} className="vlv-input" /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Certificate No"><input value={form.certificate_no} onChange={(e) => setForm({ ...form, certificate_no: e.target.value })} className="vlv-input" /></Field>
          <Field label="Vendor"><input value={form.calibration_vendor} onChange={(e) => setForm({ ...form, calibration_vendor: e.target.value })} className="vlv-input" /></Field>
          <Field label="Result"><select value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} className="vlv-input"><option>Pass</option><option>Fail</option></select></Field>
        </div>
        <Field label="Cost (₹)"><input type="number" value={form.cost} onChange={(e) => setForm({ ...form, cost: +e.target.value })} className="vlv-input" /></Field>
        <Field label="Certificate Upload"><input type="file" accept="application/pdf,image/*" onChange={(e) => e.target.files[0] && onFile(e.target.files[0])} className="vlv-input" /></Field>
        <Field label="Remarks"><input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="vlv-input" /></Field>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary" data-testid="confirm-recal">Save</button></div>
      </form>
    </ModalShell>
  );
}

function ToolDetailModal({ tool, onClose }) {
  const [details, setDetails] = useState(null);
  useEffect(() => { api.get(`/tools/${tool.id}`).then((r) => setDetails(r.data)); }, [tool.id]);
  return (
    <div className="fixed inset-0 z-50 flex" data-testid="tool-detail-panel">
      <div className="flex-1 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="w-[640px] bg-[#0A0A0A] border-l border-[#27272A] overflow-y-auto">
        <div className="p-6 border-b border-[#27272A] flex items-start justify-between">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#FFC800]">{tool.tool_type}</p>
            <h2 className="text-2xl font-bold uppercase tracking-tight mt-2" style={{ fontFamily: "Barlow, sans-serif" }}>{tool.tool_id}</h2>
          </div>
          <button onClick={onClose}><X size={20} className="text-zinc-400" /></button>
        </div>
        <div className="p-6 space-y-4">
          <div className="grid grid-cols-3 gap-2">
            {[["Status", tool.status], ["Brand", tool.brand], ["Line", tool.line || "—"],
              ["Station", tool.station || "—"], ["Head Size", tool.head_size || "—"],
              ["Torque", tool.torque_value || "—"]].map(([k, v]) => (
              <div key={k} className="bg-[#121212] border border-[#27272A] p-2 rounded-sm">
                <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">{k}</div>
                <div className="font-semibold text-sm mt-1">{v}</div>
              </div>
            ))}
          </div>
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider mb-2" style={{ fontFamily: "Barlow, sans-serif" }}>Calibration History</h3>
            <div className="border border-[#27272A] rounded-sm overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-[#1E1E1E] text-zinc-400">
                  <tr><th className="text-left px-3 py-2 font-mono uppercase">Date</th><th className="text-left px-3 py-2 font-mono uppercase">Event</th><th className="text-left px-3 py-2 font-mono uppercase">Vendor</th><th className="text-left px-3 py-2 font-mono uppercase">Result</th><th className="text-right px-3 py-2 font-mono uppercase">Cost</th></tr>
                </thead>
                <tbody>
                  {(details?.history || []).map((h, i) => (
                    <tr key={h.id} className={i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"}>
                      <td className="px-3 py-2 text-zinc-400">{h.calibrated_on}</td>
                      <td className="px-3 py-2">{h.event}</td>
                      <td className="px-3 py-2 text-zinc-400">{h.calibration_vendor || "—"}</td>
                      <td className="px-3 py-2"><span className={h.result === "Pass" ? "text-green-400" : "text-red-400"}>{h.result}</span></td>
                      <td className="px-3 py-2 text-right tabular-nums">₹{h.cost || 0}</td>
                    </tr>
                  ))}
                  {(!details?.history || details.history.length === 0) && <tr><td colSpan={5} className="px-3 py-6 text-center text-zinc-500">No history yet</td></tr>}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function ModalShell({ title, onClose, children, testid }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6" onClick={onClose}>
      <div data-testid={testid} onClick={(e) => e.stopPropagation()} className="bg-[#0A0A0A] border border-[#27272A] rounded-sm w-[620px] max-h-[90vh] overflow-y-auto">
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
