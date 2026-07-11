import React, { useEffect, useMemo, useState } from "react";
import api, { formatApiError } from "@/lib/api";
import { Plus, X, MagnifyingGlass, Download, QrCode, ImageSquare, Trash, FileArrowUp } from "@phosphor-icons/react";

const fmtINR = (n) => new Intl.NumberFormat("en-IN").format(Math.round(n || 0));

const STATUS_STYLES = {
  "In Service": "bg-green-500/15 text-green-400 border-green-500/30",
  "Spare": "bg-blue-500/15 text-blue-300 border-blue-500/30",
  "Damaged": "bg-red-500/15 text-red-400 border-red-500/30",
  "Scrapped": "bg-zinc-700/40 text-zinc-300 border-zinc-600",
};

export default function Assets() {
  const [assets, setAssets] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [mainFilter, setMainFilter] = useState("All");
  const [subFilter, setSubFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [showAdd, setShowAdd] = useState(false);
  const [detail, setDetail] = useState(null);
  const [scrapTarget, setScrapTarget] = useState(null);
  const [catalog, setCatalog] = useState([]);

  const refresh = async () => {
    setLoading(true);
    const r = await api.get("/assets");
    setAssets(r.data);
    setLoading(false);
  };

  useEffect(() => {
    refresh();
    api.get("/asset-categories").then((r) => setCatalog(r.data));
  }, []);

  const subOptions = useMemo(() => {
    if (mainFilter === "All") return ["All"];
    const m = catalog.find((c) => c.main === mainFilter);
    return ["All", ...(m?.subs || [])];
  }, [mainFilter, catalog]);

  const filtered = useMemo(() => assets.filter((a) => {
    if (mainFilter !== "All" && a.main_category !== mainFilter) return false;
    if (subFilter !== "All" && a.sub_category !== subFilter) return false;
    if (statusFilter !== "All" && a.status !== statusFilter) return false;
    if (search && !`${a.asset_id} ${a.description} ${a.line} ${a.station}`.toLowerCase().includes(search.toLowerCase())) return false;
    return true;
  }), [assets, search, mainFilter, subFilter, statusFilter]);

  const exportXlsx = async () => {
    const r = await api.get("/export/assets", { responseType: "blob" });
    const url = URL.createObjectURL(new Blob([r.data]));
    const a = document.createElement("a"); a.href = url; a.download = "asset_register.xlsx"; a.click();
  };

  return (
    <div className="p-8" data-testid="assets-page">
      <div className="flex items-end justify-between mb-6 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Module 07 · Asset Register</p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>
            Fixtures · Templates · Slings · Lifting Tackles · Special Tools
          </h1>
          <p className="text-sm text-zinc-400 mt-2">{filtered.length} of {assets.length} assets</p>
        </div>
        <div className="flex gap-2">
          <button onClick={exportXlsx} className="vlv-btn-secondary flex items-center gap-2" data-testid="export-assets"><Download size={14} weight="duotone" /> Export</button>
          <button onClick={() => setShowAdd(true)} className="vlv-btn-primary flex items-center gap-2" data-testid="add-asset-btn"><Plus size={14} weight="bold" /> Add Asset</button>
        </div>
      </div>

      <div className="flex gap-3 mb-4 flex-wrap">
        <div className="relative flex-1 min-w-[260px] max-w-md">
          <MagnifyingGlass size={14} weight="duotone" className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Search ID, description, line, station..."
            className="w-full bg-[#121212] border border-[#27272A] focus:border-[#FFC800] outline-none rounded-sm py-2 pl-9 pr-3 text-sm" data-testid="assets-search" />
        </div>
        <select value={mainFilter} onChange={(e) => { setMainFilter(e.target.value); setSubFilter("All"); }} className="vlv-input max-w-[200px]" data-testid="filter-main-cat">
          <option>All</option>
          {catalog.map((c) => <option key={c.main}>{c.main}</option>)}
        </select>
        <select value={subFilter} onChange={(e) => setSubFilter(e.target.value)} className="vlv-input max-w-[180px]" disabled={mainFilter === "All"} data-testid="filter-sub-cat">
          {subOptions.map((s) => <option key={s}>{s}</option>)}
        </select>
        <select value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)} className="vlv-input max-w-[160px]" data-testid="filter-status">
          {["All", "In Service", "Spare", "Damaged", "Scrapped"].map((s) => <option key={s}>{s}</option>)}
        </select>
      </div>

      <div className="bg-[#121212] border border-[#27272A] rounded-sm overflow-x-auto" data-testid="assets-grid">
        <table className="w-full text-sm">
          <thead className="bg-[#1E1E1E] text-zinc-400">
            <tr>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Asset ID</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Main Category</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Sub Category</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Description</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Line</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Station</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-mono uppercase">Qty</th>
              <th className="text-right px-3 py-2.5 text-[10px] font-mono uppercase">Spare</th>
              <th className="text-center px-3 py-2.5 text-[10px] font-mono uppercase">Status</th>
              <th className="text-center px-3 py-2.5 text-[10px] font-mono uppercase">Action</th>
            </tr>
          </thead>
          <tbody>
            {loading && <tr><td colSpan={10} className="px-5 py-12 text-center text-zinc-500">Loading…</td></tr>}
            {!loading && filtered.length === 0 && <tr><td colSpan={10} className="px-5 py-12 text-center text-zinc-500">No assets</td></tr>}
            {filtered.map((a, i) => (
              <tr key={a.id} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A] hover:bg-[#1A1A1A]`} data-testid={`asset-row-${i}`}>
                <td className="px-3 py-2 font-mono text-[#FFC800]">{a.asset_id}</td>
                <td className="px-3 py-2 text-xs">{a.main_category}</td>
                <td className="px-3 py-2 text-zinc-400 text-xs">{a.sub_category}</td>
                <td className="px-3 py-2 font-medium">{a.description}</td>
                <td className="px-3 py-2 text-zinc-400 font-mono">{a.line || "—"}</td>
                <td className="px-3 py-2 text-zinc-400 font-mono">{a.station || "—"}</td>
                <td className="px-3 py-2 text-right tabular-nums">{a.quantity}</td>
                <td className="px-3 py-2 text-right tabular-nums text-zinc-400">{a.spare_quantity}</td>
                <td className="px-3 py-2 text-center">
                  <span className={`inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 border rounded-sm ${STATUS_STYLES[a.status]}`}>{a.status}</span>
                </td>
                <td className="px-3 py-2 text-center">
                  <button onClick={() => setDetail(a)} className="text-[11px] uppercase tracking-wider text-[#FFC800] font-semibold hover:underline mr-2" data-testid={`view-${i}`}>View</button>
                  {a.status !== "Scrapped" && <button onClick={() => setScrapTarget(a)} className="text-[11px] uppercase tracking-wider text-red-400 font-semibold hover:underline" data-testid={`scrap-${i}`}>Scrap</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {showAdd && <AssetForm catalog={catalog} onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); refresh(); }} />}
      {detail && <AssetDetailPanel asset={detail} catalog={catalog} onClose={() => setDetail(null)} onChanged={refresh} />}
      {scrapTarget && <ScrapModal asset={scrapTarget} onClose={() => setScrapTarget(null)} onSaved={() => { setScrapTarget(null); refresh(); }} />}
    </div>
  );
}

function AssetForm({ catalog, asset, onClose, onSaved }) {
  const [form, setForm] = useState(asset || {
    asset_id: "", main_category: "Fixtures & Templates", sub_category: "Fixture",
    description: "", line: "", station: "", supplier: "", supplier_contact: "", supplier_email: "",
    quantity: 1, spare_quantity: 0, drawing_available: false, drawing_url: "", image_url: "", remarks: "",
  });
  const [err, setErr] = useState("");
  const subs = catalog.find((c) => c.main === form.main_category)?.subs || [];

  const onFile = (key, file) => {
    if (file.size > 3 * 1024 * 1024) { setErr("File too large (max 3MB)"); return; }
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, [key]: reader.result }));
    reader.readAsDataURL(file);
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      if (asset) await api.put(`/assets/${asset.id}`, form);
      else await api.post("/assets", form);
      onSaved();
    } catch (e) { setErr(formatApiError(e)); }
  };

  return (
    <ModalShell title={asset ? "Update Asset" : "Add Asset"} onClose={onClose} testid="asset-form-modal" wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-3 gap-3">
          <Field label="Asset ID (manual, unique)"><input value={form.asset_id} onChange={(e) => setForm({ ...form, asset_id: e.target.value.toUpperCase() })} required disabled={!!asset} className="vlv-input" data-testid="asset-id" /></Field>
          <Field label="Main Category">
            <select value={form.main_category} onChange={(e) => {
              const nc = catalog.find((c) => c.main === e.target.value)?.subs[0] || "";
              setForm({ ...form, main_category: e.target.value, sub_category: nc });
            }} className="vlv-input" data-testid="asset-main-cat">
              {catalog.map((c) => <option key={c.main}>{c.main}</option>)}
            </select>
          </Field>
          <Field label="Sub Category">
            <select value={form.sub_category} onChange={(e) => setForm({ ...form, sub_category: e.target.value })} className="vlv-input" data-testid="asset-sub-cat">
              {subs.map((s) => <option key={s}>{s}</option>)}
            </select>
          </Field>
        </div>
        <Field label="Description"><input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} required className="vlv-input" data-testid="asset-desc" /></Field>
        <div className="grid grid-cols-4 gap-3">
          <Field label="Line"><input value={form.line} onChange={(e) => setForm({ ...form, line: e.target.value.toUpperCase() })} className="vlv-input" placeholder="EXC" /></Field>
          <Field label="Station"><input value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value })} className="vlv-input" /></Field>
          <Field label="Quantity"><input type="number" min="1" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: +e.target.value })} className="vlv-input" /></Field>
          <Field label="Spare Qty"><input type="number" min="0" value={form.spare_quantity} onChange={(e) => setForm({ ...form, spare_quantity: +e.target.value })} className="vlv-input" /></Field>
        </div>
        <div className="grid grid-cols-3 gap-3">
          <Field label="Supplier"><input value={form.supplier} onChange={(e) => setForm({ ...form, supplier: e.target.value })} className="vlv-input" /></Field>
          <Field label="Supplier Contact"><input value={form.supplier_contact} onChange={(e) => setForm({ ...form, supplier_contact: e.target.value })} className="vlv-input" /></Field>
          <Field label="Supplier Email"><input value={form.supplier_email} onChange={(e) => setForm({ ...form, supplier_email: e.target.value })} className="vlv-input" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Image (max 3MB)">
            <div className="flex items-center gap-2">
              {form.image_url && <img src={form.image_url} alt="" className="w-12 h-12 object-cover rounded-sm border border-[#27272A]" />}
              <input type="file" accept="image/*" onChange={(e) => e.target.files[0] && onFile("image_url", e.target.files[0])} className="vlv-input" />
            </div>
          </Field>
          <Field label="Drawing">
            <div className="flex items-center gap-2">
              <label className="flex items-center gap-2 text-xs text-zinc-400">
                <input type="checkbox" checked={!!form.drawing_available} onChange={(e) => setForm({ ...form, drawing_available: e.target.checked })} /> Available
              </label>
              <input type="file" accept="application/pdf,image/*" onChange={(e) => e.target.files[0] && onFile("drawing_url", e.target.files[0])} className="vlv-input" />
            </div>
          </Field>
        </div>
        <Field label="Remarks"><input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="vlv-input" /></Field>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary" data-testid="submit-asset">{asset ? "Update" : "Save"}</button></div>
      </form>
    </ModalShell>
  );
}

function AssetDetailPanel({ asset, catalog, onClose, onChanged }) {
  const [edit, setEdit] = useState(false);
  if (edit) return <AssetForm asset={asset} catalog={catalog} onClose={() => setEdit(false)} onSaved={() => { setEdit(false); onChanged(); onClose(); }} />;
  return (
    <div className="fixed inset-0 z-50 flex" data-testid="asset-detail-panel">
      <div className="flex-1 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="w-[680px] bg-[#0A0A0A] border-l border-[#27272A] overflow-y-auto">
        <div className="p-6 border-b border-[#27272A] flex items-start justify-between">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#FFC800]">{asset.main_category} · {asset.sub_category}</p>
            <h2 className="text-2xl font-bold uppercase tracking-tight mt-2" style={{ fontFamily: "Barlow, sans-serif" }}>{asset.asset_id}</h2>
            <p className="text-sm text-zinc-400 mt-1">{asset.description}</p>
          </div>
          <div className="flex gap-2">
            <button onClick={() => setEdit(true)} className="vlv-btn-secondary text-[10px]" data-testid="edit-asset">Edit</button>
            <button onClick={onClose}><X size={20} className="text-zinc-400" /></button>
          </div>
        </div>
        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 gap-4">
            <div className="bg-[#121212] border border-[#27272A] rounded-sm aspect-square flex items-center justify-center overflow-hidden">
              {asset.image_url ? <img src={asset.image_url} alt={asset.asset_id} className="w-full h-full object-cover" /> : <ImageSquare size={64} className="text-zinc-700" />}
            </div>
            {asset.qr_code && (
              <div className="bg-[#121212] border border-[#27272A] p-4 rounded-sm flex flex-col items-center justify-center">
                <p className="text-[10px] font-mono uppercase tracking-wider text-zinc-500 mb-2"><QrCode size={12} className="inline" /> Asset QR</p>
                <img src={asset.qr_code} alt="QR" className="w-32 h-32 bg-white p-2 rounded-sm" />
                <p className="text-[10px] font-mono text-zinc-500 mt-2">{asset.asset_id}</p>
              </div>
            )}
          </div>
          <div className="grid grid-cols-3 gap-2 text-sm">
            {[["Line", asset.line || "—"], ["Station", asset.station || "—"], ["Status", asset.status],
              ["Quantity", asset.quantity], ["Spare", asset.spare_quantity],
              ["Drawing", asset.drawing_available ? "Available" : "—"]].map(([k, v]) => (
              <div key={k} className="bg-[#121212] border border-[#27272A] p-3 rounded-sm">
                <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">{k}</div>
                <div className="font-semibold mt-1">{v}</div>
              </div>
            ))}
          </div>
          <div>
            <h3 className="text-sm font-bold uppercase tracking-wider mb-3" style={{ fontFamily: "Barlow, sans-serif" }}>Supplier</h3>
            <div className="bg-[#121212] border border-[#27272A] p-4 rounded-sm space-y-1 text-sm">
              <div className="font-semibold">{asset.supplier || "—"}</div>
              <div className="text-zinc-400 text-xs">📞 {asset.supplier_contact || "—"} · ✉ {asset.supplier_email || "—"}</div>
            </div>
          </div>
          {asset.drawing_url && (
            <div>
              <h3 className="text-sm font-bold uppercase tracking-wider mb-3" style={{ fontFamily: "Barlow, sans-serif" }}>Drawing</h3>
              <a href={asset.drawing_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 vlv-btn-secondary"><FileArrowUp size={14} /> View Drawing</a>
            </div>
          )}
          {asset.status === "Scrapped" && (
            <div className="border border-red-500/30 bg-red-500/10 rounded-sm p-4">
              <p className="text-[10px] font-mono uppercase tracking-wider text-red-300 mb-1">Scrapped</p>
              <p className="text-sm"><strong>Reason:</strong> {asset.scrap_reason}</p>
              {asset.scrap_remarks && <p className="text-xs text-zinc-400 mt-1">{asset.scrap_remarks}</p>}
              <p className="text-[10px] text-zinc-500 mt-2 font-mono">{(asset.scrapped_at || "").slice(0, 10)} by {asset.scrapped_by}</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

function ScrapModal({ asset, onClose, onSaved }) {
  const [form, setForm] = useState({ scrap_reason: "", remarks: "" });
  const [err, setErr] = useState("");
  const submit = async (e) => {
    e.preventDefault();
    try { await api.post(`/assets/${asset.id}/scrap`, form); onSaved(); }
    catch (e) { setErr(formatApiError(e)); }
  };
  return (
    <ModalShell title={`Scrap Asset · ${asset.asset_id}`} onClose={onClose} testid="scrap-modal">
      <form onSubmit={submit} className="space-y-4">
        <p className="text-xs text-red-400 bg-red-950/30 border border-red-900/50 rounded-sm px-3 py-2">⚠ This will move the asset to the Scrap Register and remove it from Active Asset List. History is preserved.</p>
        <Field label="Scrap Reason"><select value={form.scrap_reason} onChange={(e) => setForm({ ...form, scrap_reason: e.target.value })} required className="vlv-input" data-testid="scrap-reason">
          <option value="">— Select reason —</option>
          {["Damaged Beyond Repair", "Worn Out", "Obsolete", "Lost", "Stolen", "End of Life", "Replaced", "Failed Calibration"].map((r) => <option key={r}>{r}</option>)}
        </select></Field>
        <Field label="Remarks"><textarea rows={3} value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="vlv-input" /></Field>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2"><button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button><button type="submit" className="vlv-btn-primary bg-red-600 hover:bg-red-700 text-white" data-testid="confirm-scrap">Confirm Scrap</button></div>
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
          <button onClick={onClose}><X size={18} className="text-zinc-400 hover:text-white" /></button>
        </div>
        <div className="p-6">{children}</div>
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return <div><label className="block text-[10px] font-mono uppercase tracking-[0.15em] text-zinc-400 mb-1.5">{label}</label>{children}</div>;
}
