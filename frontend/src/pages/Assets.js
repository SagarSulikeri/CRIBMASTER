import React, { useEffect, useMemo, useState } from "react";
import api, { formatApiError } from "@/lib/api";
import { Plus, X, MagnifyingGlass, Wrench, Download, QrCode, Calendar, Warning } from "@phosphor-icons/react";

const fmtINR = (n) => new Intl.NumberFormat("en-IN").format(Math.round(n || 0));

const CAL_STATUS_STYLES = {
  Valid: "bg-green-500/15 text-green-400 border-green-500/30",
  "Due Soon": "bg-[#FFC800]/15 text-[#FFC800] border-[#FFC800]/30",
  Overdue: "bg-red-500/15 text-red-400 border-red-500/30",
  "Not Required": "bg-zinc-700/40 text-zinc-400 border-zinc-700",
};

export default function Assets() {
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [typeFilter, setTypeFilter] = useState("All");
  const [calFilter, setCalFilter] = useState("All");
  const [showAdd, setShowAdd] = useState(false);
  const [detail, setDetail] = useState(null);
  const [calModal, setCalModal] = useState(null);

  const refresh = async () => {
    setLoading(true);
    const r = await api.get("/assets");
    setAssets(r.data);
    setLoading(false);
  };

  useEffect(() => { refresh(); }, []);

  const filtered = useMemo(() => assets.filter((a) => {
    if (typeFilter !== "All" && a.asset_type !== typeFilter) return false;
    if (calFilter !== "All" && a.calibration_status !== calFilter) return false;
    if (search && !`${a.asset_code} ${a.name} ${a.brand} ${a.serial_number}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }), [assets, search, typeFilter, calFilter]);

  const exportXlsx = async () => {
    const r = await api.get("/export/assets", { responseType: "blob" });
    const url = URL.createObjectURL(new Blob([r.data]));
    const a = document.createElement("a"); a.href = url; a.download = "assets.xlsx"; a.click();
  };

  return (
    <div className="p-8" data-testid="assets-page">
      <div className="flex items-end justify-between mb-6 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Module 02 · Assets</p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>
            Fixtures · Slings · Big Assets · Machines
          </h1>
          <p className="text-sm text-zinc-400 mt-2">
            {filtered.length} of {assets.length} assets · Calibration & ownership register with QR
          </p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportXlsx} data-testid="export-assets" className="px-4 py-2.5 bg-[#1E1E1E] border border-[#27272A] hover:border-[#FFC800] text-xs uppercase tracking-wide font-semibold rounded-sm flex items-center gap-2">
            <Download size={14} weight="duotone" /> Export Excel
          </button>
          <button onClick={() => setShowAdd(true)} data-testid="add-asset-btn" className="px-4 py-2.5 bg-[#FFC800] text-black text-xs uppercase tracking-wide font-bold rounded-sm flex items-center gap-2">
            <Plus size={14} weight="bold" /> Add Asset
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex gap-3 mb-4">
        <div className="relative flex-1 max-w-md">
          <MagnifyingGlass size={14} weight="duotone" className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search by code, name, brand, serial..."
            className="w-full bg-[#121212] border border-[#27272A] focus:border-[#FFC800] outline-none rounded-sm py-2 pl-9 pr-3 text-sm"
            data-testid="assets-search" />
        </div>
        <select value={typeFilter} onChange={(e) => setTypeFilter(e.target.value)} className="vlv-input max-w-[160px]" data-testid="filter-asset-type">
          {["All", "Fixture", "Sling", "Big Asset", "Machine"].map((t) => <option key={t}>{t}</option>)}
        </select>
        <select value={calFilter} onChange={(e) => setCalFilter(e.target.value)} className="vlv-input max-w-[160px]" data-testid="filter-cal-status">
          {["All", "Valid", "Due Soon", "Overdue", "Not Required"].map((t) => <option key={t}>{t}</option>)}
        </select>
      </div>

      <div className="bg-[#121212] border border-[#27272A] rounded-sm overflow-hidden" data-testid="assets-grid">
        <table className="w-full text-sm">
          <thead className="bg-[#1E1E1E] text-zinc-400">
            <tr>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Code</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Type</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Name</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Line · Station</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Brand</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-mono uppercase">Value (₹)</th>
              <th className="text-center px-3 py-2.5 text-[10px] font-mono uppercase">Next Due</th>
              <th className="text-center px-3 py-2.5 text-[10px] font-mono uppercase">Calibration</th>
              <th className="text-center px-3 py-2.5 text-[10px] font-mono uppercase">Action</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={9} className="px-5 py-12 text-center text-zinc-500">Loading…</td></tr>}
            {!loading && filtered.length === 0 && <tr><td colSpan={9} className="px-5 py-12 text-center text-zinc-500">No assets</td></tr>}
            {filtered.map((a, i) => (
              <tr key={a.id} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A] hover:bg-[#1A1A1A]`} data-testid={`asset-row-${i}`}>
                <td className="px-3 py-2 font-mono text-[#FFC800]">{a.asset_code}</td>
                <td className="px-3 py-2 text-zinc-400">{a.asset_type}</td>
                <td className="px-3 py-2 font-medium">{a.name}</td>
                <td className="px-3 py-2 text-zinc-400 text-xs">{a.line || "—"} · {a.station || "—"}</td>
                <td className="px-3 py-2 text-zinc-400">{a.brand || "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums">₹{fmtINR(a.purchase_value)}</td>
                <td className="px-3 py-2 text-center text-xs text-zinc-400 font-mono">{a.next_due_date || "—"}</td>
                <td className="px-3 py-2 text-center">
                  <span className={`inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 border rounded-sm ${CAL_STATUS_STYLES[a.calibration_status] || ""}`}>
                    {a.calibration_status}
                  </span>
                </td>
                <td className="px-3 py-2 text-center">
                  <button onClick={() => setDetail(a)} className="text-[11px] uppercase tracking-wider text-[#FFC800] font-semibold hover:underline" data-testid={`asset-view-${i}`}>View →</button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAdd && <AddAssetModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); refresh(); }} />}
      {detail && <AssetDetailPanel asset={detail} onClose={() => setDetail(null)} onCalibrate={() => setCalModal(detail)} onChanged={refresh} />}
      {calModal && <CalibrationModal asset={calModal} onClose={() => setCalModal(null)} onSaved={() => { setCalModal(null); refresh(); if (detail) setDetail({ ...detail }); }} />}
    </div>
  );
}

function AddAssetModal({ onClose, onSaved }) {
  const [form, setForm] = useState({
    asset_type: "Fixture", asset_code: "", name: "", description: "",
    line: "", station: "", brand: "", model: "", serial_number: "",
    purchase_value: 0, calibration_required: true, calibration_frequency_days: 365,
    last_calibration_date: "", safe_working_load: "", remarks: "",
  });
  const [err, setErr] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    try { await api.post("/assets", form); onSaved(); }
    catch (e) { setErr(formatApiError(e)); }
  };

  return (
    <ModalShell title="Add Asset" onClose={onClose} testid="add-asset-modal" wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Type">
            <select value={form.asset_type} onChange={(e) => setForm({ ...form, asset_type: e.target.value })} className="vlv-input">
              {["Fixture", "Sling", "Big Asset", "Machine"].map((t) => <option key={t}>{t}</option>)}
            </select>
          </Field>
          <Field label="Asset Code"><input value={form.asset_code} onChange={(e) => setForm({ ...form, asset_code: e.target.value.toUpperCase() })} required className="vlv-input" placeholder="FIX-001" data-testid="asset-code" /></Field>
          <Field label="Name"><input value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required className="vlv-input" data-testid="asset-name" /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Line"><input value={form.line} onChange={(e) => setForm({ ...form, line: e.target.value.toUpperCase() })} className="vlv-input" placeholder="EXC" /></Field>
          <Field label="Station"><input value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value })} className="vlv-input" /></Field>
          <Field label="Purchase Value (₹)"><input type="number" value={form.purchase_value} onChange={(e) => setForm({ ...form, purchase_value: +e.target.value })} className="vlv-input" /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Brand"><input value={form.brand} onChange={(e) => setForm({ ...form, brand: e.target.value })} className="vlv-input" /></Field>
          <Field label="Model"><input value={form.model} onChange={(e) => setForm({ ...form, model: e.target.value })} className="vlv-input" /></Field>
          <Field label="Serial Number"><input value={form.serial_number} onChange={(e) => setForm({ ...form, serial_number: e.target.value })} className="vlv-input" /></Field>
        </div>
        <div className="grid grid-cols-4 gap-3 items-end">
          <Field label="Calibration Required">
            <select value={form.calibration_required ? "yes" : "no"} onChange={(e) => setForm({ ...form, calibration_required: e.target.value === "yes" })} className="vlv-input">
              <option value="yes">Yes</option><option value="no">No</option>
            </select>
          </Field>
          <Field label="Frequency (days)"><input type="number" value={form.calibration_frequency_days} onChange={(e) => setForm({ ...form, calibration_frequency_days: +e.target.value })} className="vlv-input" /></Field>
          <Field label="Last Calibration"><input type="date" value={form.last_calibration_date} onChange={(e) => setForm({ ...form, last_calibration_date: e.target.value })} className="vlv-input" /></Field>
          <Field label="Safe Working Load"><input value={form.safe_working_load} onChange={(e) => setForm({ ...form, safe_working_load: e.target.value })} className="vlv-input" placeholder="2T SWL" /></Field>
        </div>
        <Field label="Remarks"><input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="vlv-input" /></Field>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary" data-testid="submit-asset">Save Asset</button></div>
      </form>
    </ModalShell>
  );
}

function AssetDetailPanel({ asset, onClose, onCalibrate, onChanged }) {
  const [details, setDetails] = useState(null);
  useEffect(() => { api.get(`/assets/${asset.id}`).then((r) => setDetails(r.data)); }, [asset.id, onChanged]);

  return (
    <div className="fixed inset-0 z-50 flex" data-testid="asset-detail-panel">
      <div className="flex-1 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="w-[680px] bg-[#0A0A0A] border-l border-[#27272A] overflow-y-auto">
        <div className="p-6 border-b border-[#27272A] flex items-start justify-between">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#FFC800]">{asset.asset_type} · {asset.asset_code}</p>
            <h2 className="text-2xl font-bold uppercase tracking-tight mt-2" style={{ fontFamily: "Barlow, sans-serif" }}>{asset.name}</h2>
            <p className="text-sm text-zinc-400 mt-1">{asset.line || "—"} · {asset.station || "—"} · {asset.brand || "—"}</p>
          </div>
          <button onClick={onClose} className="text-zinc-400 hover:text-white"><X size={20} /></button>
        </div>

        <div className="p-6 space-y-6">
          <div className="grid grid-cols-2 gap-4">
            {asset.qr_code && (
              <div className="bg-[#121212] border border-[#27272A] p-4 rounded-sm flex flex-col items-center justify-center">
                <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-2"><QrCode size={12} className="inline" /> Scan Code</p>
                <img src={asset.qr_code} alt="QR" className="w-32 h-32 bg-white p-2 rounded-sm" />
                <p className="text-[10px] font-mono text-zinc-500 mt-2">{asset.asset_code}</p>
              </div>
            )}
            <div className="space-y-2">
              {[
                ["Status", asset.status || "Active"],
                ["Calibration", asset.calibration_status],
                ["Next Due", asset.next_due_date || "—"],
                ["SWL", asset.safe_working_load || "—"],
                ["Purchase Value", `₹${fmtINR(asset.purchase_value)}`],
                ["Serial No", asset.serial_number || "—"],
              ].map(([k, v]) => (
                <div key={k} className="flex justify-between text-sm bg-[#121212] border border-[#27272A] px-3 py-2 rounded-sm">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">{k}</span>
                  <span className="font-semibold">{v}</span>
                </div>
              ))}
            </div>
          </div>

          {asset.calibration_required && (
            <div>
              <div className="flex items-baseline justify-between mb-3">
                <h3 className="text-sm font-bold uppercase tracking-wider" style={{ fontFamily: "Barlow, sans-serif" }}>Calibration History</h3>
                <button onClick={onCalibrate} className="text-xs text-[#FFC800] uppercase tracking-wider font-semibold hover:underline" data-testid="add-calibration">+ Record Calibration</button>
              </div>
              <div className="border border-[#27272A] rounded-sm overflow-hidden">
                <table className="w-full text-xs">
                  <thead className="bg-[#1E1E1E] text-zinc-400">
                    <tr>
                      <th className="text-left px-3 py-2 font-mono uppercase">Date</th>
                      <th className="text-left px-3 py-2 font-mono uppercase">Cert No</th>
                      <th className="text-left px-3 py-2 font-mono uppercase">By</th>
                      <th className="text-right px-3 py-2 font-mono uppercase">Cost</th>
                      <th className="text-center px-3 py-2 font-mono uppercase">Result</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(details?.calibrations || []).map((c, i) => (
                      <tr key={c.id} className={i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"}>
                        <td className="px-3 py-2 text-zinc-400">{c.calibration_date}</td>
                        <td className="px-3 py-2 font-mono">{c.certificate_no || "—"}</td>
                        <td className="px-3 py-2">{c.calibrated_by || "—"}</td>
                        <td className="px-3 py-2 text-right tabular-nums">₹{fmtINR(c.cost)}</td>
                        <td className="px-3 py-2 text-center"><span className={`text-[10px] uppercase font-semibold ${c.result === "Pass" ? "text-green-400" : "text-red-400"}`}>{c.result}</span></td>
                      </tr>
                    ))}
                    {(!details?.calibrations || details.calibrations.length === 0) && (
                      <tr><td colSpan={5} className="px-3 py-6 text-center text-zinc-500">No calibration records yet</td></tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider mb-3" style={{ fontFamily: "Barlow, sans-serif" }}>Downtime History</h3>
            <div className="border border-[#27272A] rounded-sm overflow-hidden">
              <table className="w-full text-xs">
                <thead className="bg-[#1E1E1E] text-zinc-400">
                  <tr><th className="text-left px-3 py-2 font-mono uppercase">Date</th><th className="text-left px-3 py-2 font-mono uppercase">Reason</th><th className="text-right px-3 py-2 font-mono uppercase">Minutes</th><th className="text-right px-3 py-2 font-mono uppercase">Cost</th></tr>
                </thead>
                <tbody>
                  {(details?.downtimes || []).map((d, i) => (
                    <tr key={d.id} className={i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"}>
                      <td className="px-3 py-2 text-zinc-400">{(d.start_time || "").slice(0, 10)}</td>
                      <td className="px-3 py-2">{d.reason} <span className="text-zinc-500">({d.category})</span></td>
                      <td className="px-3 py-2 text-right tabular-nums">{d.downtime_minutes}</td>
                      <td className="px-3 py-2 text-right tabular-nums">₹{fmtINR(d.cost_impact)}</td>
                    </tr>
                  ))}
                  {(!details?.downtimes || details.downtimes.length === 0) && (
                    <tr><td colSpan={4} className="px-3 py-6 text-center text-zinc-500">No downtimes recorded</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function CalibrationModal({ asset, onClose, onSaved }) {
  const [form, setForm] = useState({
    asset_id: asset.id, calibration_date: new Date().toISOString().slice(0, 10),
    certificate_no: "", calibrated_by: "", cost: 0, result: "Pass", remarks: "",
  });
  const [err, setErr] = useState("");

  const submit = async (e) => {
    e.preventDefault();
    try { await api.post("/calibrations", form); onSaved(); }
    catch (e) { setErr(formatApiError(e)); }
  };

  return (
    <ModalShell title={`Record Calibration · ${asset.asset_code}`} onClose={onClose} testid="calibration-modal">
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Calibration Date"><input type="date" value={form.calibration_date} onChange={(e) => setForm({ ...form, calibration_date: e.target.value })} required className="vlv-input" data-testid="cal-date" /></Field>
          <Field label="Certificate No"><input value={form.certificate_no} onChange={(e) => setForm({ ...form, certificate_no: e.target.value })} className="vlv-input" data-testid="cal-cert" /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Calibrated By"><input value={form.calibrated_by} onChange={(e) => setForm({ ...form, calibrated_by: e.target.value })} className="vlv-input" placeholder="Agency" /></Field>
          <Field label="Cost (₹)"><input type="number" value={form.cost} onChange={(e) => setForm({ ...form, cost: +e.target.value })} className="vlv-input" /></Field>
          <Field label="Result">
            <select value={form.result} onChange={(e) => setForm({ ...form, result: e.target.value })} className="vlv-input"><option>Pass</option><option>Fail</option></select>
          </Field>
        </div>
        <Field label="Remarks"><input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="vlv-input" /></Field>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary" data-testid="cal-submit">Save</button></div>
      </form>
    </ModalShell>
  );
}

function ModalShell({ title, onClose, children, testid, wide }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6" onClick={onClose}>
      <div data-testid={testid} onClick={(e) => e.stopPropagation()} className={`bg-[#0A0A0A] border border-[#27272A] rounded-sm ${wide ? "w-[860px]" : "w-[560px]"} max-h-[90vh] overflow-y-auto`}>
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
  return (
    <div>
      <label className="block text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-400 mb-1.5">{label}</label>
      {children}
    </div>
  );
}
