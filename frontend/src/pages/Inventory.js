import React, { useEffect, useMemo, useState } from "react";
import api, { formatApiError } from "@/lib/api";
import { MagnifyingGlass, Plus, X, ArrowDown, ArrowUp, ImageSquare, Download } from "@phosphor-icons/react";

const STATUS_STYLES = {
  Healthy: "bg-green-500/15 text-green-400 border-green-500/30",
  Low: "bg-[#FFC800]/15 text-[#FFC800] border-[#FFC800]/30",
  Critical: "bg-red-500/15 text-red-400 border-red-500/30",
  Out: "bg-zinc-700/40 text-zinc-400 border-zinc-700",
};

const fmtINR = (n) => new Intl.NumberFormat("en-IN").format(n || 0);

export default function Inventory() {
  const [items, setItems] = useState([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("All");
  const [statusFilter, setStatusFilter] = useState("All");
  const [detailItem, setDetailItem] = useState(null);
  const [showAdd, setShowAdd] = useState(false);
  const [showGRN, setShowGRN] = useState(false);
  const [showIssue, setShowIssue] = useState(null); // item or null

  const refresh = async () => {
    setLoading(true);
    const r = await api.get("/items");
    setItems(r.data);
    setLoading(false);
  };

  useEffect(() => {
    refresh();
  }, []);

  const filtered = useMemo(() => {
    return items.filter((it) => {
      if (categoryFilter !== "All" && it.main_category !== categoryFilter) return false;
      if (statusFilter !== "All" && it.stock_status !== statusFilter) return false;
      if (
        search &&
        !`${it.item_name} ${it.sub_category} ${it.description}`
          .toLowerCase()
          .includes(search.toLowerCase())
      )
        return false;
      return true;
    });
  }, [items, search, categoryFilter, statusFilter]);

  return (
    <div className="p-8" data-testid="inventory-page">
      {/* Header */}
      <div className="flex items-end justify-between mb-6 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">
            Module 01 · Inventory
          </p>
          <h1
            className="text-4xl font-bold uppercase tracking-tight"
            style={{ fontFamily: "Barlow, sans-serif" }}
          >
            Consumables · Safety · Small Tools
          </h1>
          <p className="text-sm text-zinc-400 mt-2">
            {filtered.length} of {items.length} items · Stock health monitored against minimum levels
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={async () => {
              const r = await api.get("/export/inventory", { responseType: "blob" });
              const url = URL.createObjectURL(new Blob([r.data]));
              const a = document.createElement("a"); a.href = url; a.download = "inventory.xlsx"; a.click();
            }}
            data-testid="export-inventory"
            className="px-4 py-2.5 bg-[#1E1E1E] border border-[#27272A] hover:border-[#FFC800] text-xs uppercase tracking-wide font-semibold rounded-sm transition-colors flex items-center gap-2"
          >
            <Download size={14} weight="duotone" /> Export
          </button>
          <button
            onClick={() => setShowGRN(true)}
            data-testid="receive-stock-btn"
            className="px-4 py-2.5 bg-[#1E1E1E] border border-[#27272A] hover:border-[#FFC800] text-xs uppercase tracking-wide font-semibold rounded-sm transition-colors flex items-center gap-2"
          >
            <ArrowDown size={14} weight="duotone" />
            Receive Stock
          </button>
          <button
            onClick={() => setShowIssue({ pick: true })}
            data-testid="issue-stock-btn"
            className="px-4 py-2.5 bg-[#1E1E1E] border border-[#27272A] hover:border-[#FFC800] text-xs uppercase tracking-wide font-semibold rounded-sm transition-colors flex items-center gap-2"
          >
            <ArrowUp size={14} weight="duotone" />
            Issue Stock
          </button>
          <button
            onClick={() => setShowAdd(true)}
            data-testid="add-item-btn"
            className="px-4 py-2.5 bg-[#FFC800] hover:bg-[#E6B400] text-black text-xs uppercase tracking-wide font-bold rounded-sm transition-colors flex items-center gap-2"
          >
            <Plus size={14} weight="bold" />
            Add Item
          </button>
        </div>
      </div>

      {/* Filters */}
      <div className="flex items-center gap-3 mb-4">
        <div className="relative flex-1 max-w-md">
          <MagnifyingGlass size={14} weight="duotone" className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            data-testid="inventory-search"
            placeholder="Search items, sub-category, description..."
            className="w-full bg-[#121212] border border-[#27272A] focus:border-[#FFC800] outline-none rounded-sm py-2 pl-9 pr-3 text-sm"
          />
        </div>
        <select
          value={categoryFilter}
          onChange={(e) => setCategoryFilter(e.target.value)}
          data-testid="filter-category"
          className="bg-[#121212] border border-[#27272A] focus:border-[#FFC800] outline-none rounded-sm py-2 px-3 text-sm"
        >
          <option>All</option>
          <option>Consumables</option>
          <option>Safety</option>
          <option>Small Tools</option>
        </select>
        <select
          value={statusFilter}
          onChange={(e) => setStatusFilter(e.target.value)}
          data-testid="filter-status"
          className="bg-[#121212] border border-[#27272A] focus:border-[#FFC800] outline-none rounded-sm py-2 px-3 text-sm"
        >
          <option>All</option>
          <option>Healthy</option>
          <option>Low</option>
          <option>Critical</option>
          <option>Out</option>
        </select>
      </div>

      {/* Spreadsheet */}
      <div className="bg-[#121212] border border-[#27272A] rounded-sm overflow-hidden" data-testid="inventory-grid">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#1E1E1E] text-zinc-400 sticky top-0">
                <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase tracking-wider w-12">#</th>
                <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase tracking-wider">Category</th>
                <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase tracking-wider">Sub-Category</th>
                <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase tracking-wider">Item Description</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-mono uppercase tracking-wider">Unit</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-mono uppercase tracking-wider">Min</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-mono uppercase tracking-wider">Current</th>
                <th className="text-right px-3 py-2.5 text-[10px] font-mono uppercase tracking-wider">Lead (d)</th>
                <th className="text-center px-3 py-2.5 text-[10px] font-mono uppercase tracking-wider">Status</th>
                <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase tracking-wider">Remarks</th>
                <th className="text-center px-3 py-2.5 text-[10px] font-mono uppercase tracking-wider">Action</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr>
                  <td colSpan={11} className="px-5 py-12 text-center text-zinc-500">Loading…</td>
                </tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr>
                  <td colSpan={11} className="px-5 py-12 text-center text-zinc-500">No items match the filters</td>
                </tr>
              )}
              {filtered.map((it, i) => (
                <tr
                  key={it.id}
                  data-testid={`inventory-row-${i}`}
                  className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A] hover:bg-[#1A1A1A] transition-colors`}
                >
                  <td className="px-3 py-2 font-mono text-zinc-500">{String(i + 1).padStart(3, "0")}</td>
                  <td className="px-3 py-2">{it.main_category}</td>
                  <td className="px-3 py-2 text-zinc-400">{it.sub_category}</td>
                  <td className="px-3 py-2 font-medium">{it.item_name}</td>
                  <td className="px-3 py-2 text-right text-zinc-400 tabular-nums">{it.unit}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{it.min_stock}</td>
                  <td className="px-3 py-2 text-right tabular-nums font-semibold">{it.current_stock}</td>
                  <td className="px-3 py-2 text-right tabular-nums text-zinc-400">{it.lead_time_days}</td>
                  <td className="px-3 py-2 text-center">
                    <span
                      className={`inline-block text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 border rounded-sm ${STATUS_STYLES[it.stock_status]}`}
                    >
                      {it.stock_status}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-zinc-500 text-xs italic">{it.remarks || "—"}</td>
                  <td className="px-3 py-2 text-center">
                    <button
                      onClick={() => setDetailItem(it)}
                      data-testid={`view-details-${i}`}
                      className="text-[11px] uppercase tracking-wider text-[#FFC800] hover:underline font-semibold"
                    >
                      View →
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {detailItem && <DetailsPanel item={detailItem} onClose={() => setDetailItem(null)} />}
      {showAdd && <AddItemModal onClose={() => setShowAdd(false)} onSaved={() => { setShowAdd(false); refresh(); }} />}
      {showGRN && <GRNModal items={items} onClose={() => setShowGRN(false)} onSaved={() => { setShowGRN(false); refresh(); }} />}
      {showIssue && <IssueModal items={items} onClose={() => setShowIssue(null)} onSaved={() => { setShowIssue(null); refresh(); }} />}
    </div>
  );
}

// ---------------- Details Side Panel ----------------
function DetailsPanel({ item, onClose }) {
  const [details, setDetails] = useState(null);
  useEffect(() => {
    api.get(`/items/${item.id}/details`).then((r) => setDetails(r.data));
  }, [item.id]);

  return (
    <div className="fixed inset-0 z-50 flex" data-testid="item-details-panel">
      <div className="flex-1 bg-black/60 backdrop-blur-sm" onClick={onClose} />
      <div className="w-[640px] bg-[#0A0A0A] border-l border-[#27272A] overflow-y-auto">
        <div className="p-6 border-b border-[#27272A] flex items-start justify-between">
          <div>
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#FFC800]">
              {item.main_category} · {item.sub_category}
            </p>
            <h2 className="text-2xl font-bold uppercase tracking-tight mt-2" style={{ fontFamily: "Barlow, sans-serif" }}>
              {item.item_name}
            </h2>
            <p className="text-sm text-zinc-400 mt-1">{item.description}</p>
          </div>
          <button onClick={onClose} data-testid="close-details" className="text-zinc-400 hover:text-white">
            <X size={20} />
          </button>
        </div>

        <div className="p-6 space-y-6">
          <div className="aspect-video bg-[#121212] border border-[#27272A] rounded-sm flex items-center justify-center overflow-hidden">
            {item.image_url ? (
              <img src={item.image_url} alt={item.item_name} className="object-cover w-full h-full" data-testid="item-detail-image" />
            ) : (
              <ImageSquare size={48} weight="duotone" className="text-zinc-700" />
            )}
          </div>

          <div className="grid grid-cols-3 gap-3 text-sm">
            {[
              ["Current", item.current_stock],
              ["Minimum", item.min_stock],
              ["Maximum", item.max_stock || "—"],
              ["Unit", item.unit],
              ["Lead Time", `${item.lead_time_days} d`],
              ["Last Price", `₹${fmtINR(item.last_purchase_price)}`],
            ].map(([k, v]) => (
              <div key={k} className="bg-[#121212] border border-[#27272A] p-3 rounded-sm">
                <div className="text-[10px] font-mono uppercase tracking-wider text-zinc-500">{k}</div>
                <div className="font-semibold mt-1">{v}</div>
              </div>
            ))}
          </div>

          {details && (
            <>
              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider mb-3" style={{ fontFamily: "Barlow, sans-serif" }}>
                  Suppliers ({details.suppliers.length})
                </h3>
                <div className="border border-[#27272A] rounded-sm overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-[#1E1E1E] text-zinc-400">
                      <tr>
                        <th className="text-left px-3 py-2 font-mono uppercase">Supplier</th>
                        <th className="text-left px-3 py-2 font-mono uppercase">Contact</th>
                        <th className="text-right px-3 py-2 font-mono uppercase">Last Price</th>
                        <th className="text-right px-3 py-2 font-mono uppercase">Total Qty</th>
                      </tr>
                    </thead>
                    <tbody>
                      {details.suppliers.map((s, idx) => (
                        <tr key={idx} className={idx % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"}>
                          <td className="px-3 py-2 font-medium">{s.supplier_name}</td>
                          <td className="px-3 py-2 text-zinc-400">{s.contact_person} · {s.mobile}</td>
                          <td className="px-3 py-2 text-right text-[#FFC800] tabular-nums">₹{fmtINR(s.last_price)}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{s.total_qty}</td>
                        </tr>
                      ))}
                      {details.suppliers.length === 0 && (
                        <tr><td colSpan={4} className="px-3 py-6 text-center text-zinc-500">No suppliers yet</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>

              <div>
                <h3 className="text-sm font-bold uppercase tracking-wider mb-3" style={{ fontFamily: "Barlow, sans-serif" }}>
                  Purchase History
                </h3>
                <div className="border border-[#27272A] rounded-sm overflow-hidden max-h-64 overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead className="bg-[#1E1E1E] text-zinc-400">
                      <tr>
                        <th className="text-left px-3 py-2 font-mono uppercase">Date</th>
                        <th className="text-left px-3 py-2 font-mono uppercase">PO</th>
                        <th className="text-left px-3 py-2 font-mono uppercase">Supplier</th>
                        <th className="text-right px-3 py-2 font-mono uppercase">Qty</th>
                        <th className="text-right px-3 py-2 font-mono uppercase">Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {details.purchases.slice(0, 20).map((p, idx) => (
                        <tr key={p.id} className={idx % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"}>
                          <td className="px-3 py-2 text-zinc-400">{p.date?.slice(0, 10)}</td>
                          <td className="px-3 py-2 font-mono">{p.po_number}</td>
                          <td className="px-3 py-2">{p.supplier_name}</td>
                          <td className="px-3 py-2 text-right tabular-nums">{p.quantity}</td>
                          <td className="px-3 py-2 text-right tabular-nums">₹{fmtINR(p.unit_price)}</td>
                        </tr>
                      ))}
                      {details.purchases.length === 0 && (
                        <tr><td colSpan={5} className="px-3 py-6 text-center text-zinc-500">No purchase history</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

// ---------------- Add Item Modal ----------------
function AddItemModal({ onClose, onSaved }) {
  const [form, setForm] = useState({
    main_category: "Consumables",
    sub_category: "",
    item_name: "",
    description: "",
    unit: "Nos",
    min_stock: 10,
    max_stock: 100,
    current_stock: 0,
    lead_time_days: 7,
    remarks: "",
    image_url: "",
  });
  const [err, setErr] = useState("");

  const onFile = (file) => {
    if (file.size > 3 * 1024 * 1024) { setErr("Image too large (max 3MB)"); return; }
    const reader = new FileReader();
    reader.onload = () => setForm((f) => ({ ...f, image_url: reader.result }));
    reader.readAsDataURL(file);
  };

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/items", form);
      onSaved();
    } catch (e) {
      setErr(formatApiError(e));
    }
  };

  return (
    <ModalShell title="Add Item" onClose={onClose} testid="add-item-modal">
      <form onSubmit={submit} className="space-y-4" data-testid="add-item-form">
        <div className="grid grid-cols-2 gap-3">
          <Field label="Main Category">
            <select
              value={form.main_category}
              onChange={(e) => setForm({ ...form, main_category: e.target.value })}
              data-testid="form-main-category"
              className="vlv-input"
            >
              <option>Consumables</option>
              <option>Safety</option>
              <option>Small Tools</option>
            </select>
          </Field>
          <Field label="Sub Category">
            <input value={form.sub_category} onChange={(e) => setForm({ ...form, sub_category: e.target.value })} required className="vlv-input" data-testid="form-sub-category" />
          </Field>
        </div>
        <Field label="Item Name">
          <input value={form.item_name} onChange={(e) => setForm({ ...form, item_name: e.target.value })} required className="vlv-input" data-testid="form-item-name" />
        </Field>
        <Field label="Description">
          <input value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} className="vlv-input" data-testid="form-description" />
        </Field>
        <Field label="Product Image (max 3MB)">
          <div className="flex items-center gap-3">
            {form.image_url && <img src={form.image_url} alt="" className="w-16 h-16 object-cover rounded-sm border border-[#27272A]" data-testid="item-image-preview" />}
            <input type="file" accept="image/*" onChange={(e) => e.target.files[0] && onFile(e.target.files[0])} className="vlv-input flex-1" data-testid="item-image-input" />
          </div>
        </Field>
        <div className="grid grid-cols-4 gap-3">
          <Field label="Unit"><input value={form.unit} onChange={(e) => setForm({ ...form, unit: e.target.value })} className="vlv-input" /></Field>
          <Field label="Min Stock"><input type="number" value={form.min_stock} onChange={(e) => setForm({ ...form, min_stock: +e.target.value })} className="vlv-input" /></Field>
          <Field label="Max Stock"><input type="number" value={form.max_stock} onChange={(e) => setForm({ ...form, max_stock: +e.target.value })} className="vlv-input" /></Field>
          <Field label="Current"><input type="number" value={form.current_stock} onChange={(e) => setForm({ ...form, current_stock: +e.target.value })} className="vlv-input" /></Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Lead Time (days)"><input type="number" value={form.lead_time_days} onChange={(e) => setForm({ ...form, lead_time_days: +e.target.value })} className="vlv-input" /></Field>
          <Field label="Remarks"><input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="vlv-input" /></Field>
        </div>
        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button>
          <button type="submit" data-testid="submit-item" className="vlv-btn-primary">Save Item</button>
        </div>
      </form>
    </ModalShell>
  );
}

// ---------------- GRN (Receive Stock) Modal ----------------
function GRNModal({ items, onClose, onSaved }) {
  const [suppliers, setSuppliers] = useState([]);
  const [supplierId, setSupplierId] = useState("");
  const [invoiceNo, setInvoiceNo] = useState("");
  const [poNo, setPoNo] = useState("");
  const [remarks, setRemarks] = useState("");
  const [lines, setLines] = useState([{ item_id: "", quantity: 0, unit_price: 0 }]);
  const [err, setErr] = useState("");

  useEffect(() => { api.get("/suppliers").then((r) => setSuppliers(r.data)); }, []);

  const total = lines.reduce((s, l) => s + (l.quantity * l.unit_price || 0), 0);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/grn", {
        supplier_id: supplierId,
        invoice_number: invoiceNo,
        po_number: poNo,
        remarks,
        lines: lines.filter((l) => l.item_id && l.quantity > 0),
      });
      onSaved();
    } catch (e) {
      setErr(formatApiError(e));
    }
  };

  return (
    <ModalShell title="Goods Receipt Note (GRN)" onClose={onClose} testid="grn-modal" wide>
      <form onSubmit={submit} className="space-y-4">
        <div className="grid grid-cols-4 gap-3">
          <Field label="Supplier">
            <select value={supplierId} onChange={(e) => setSupplierId(e.target.value)} required className="vlv-input" data-testid="grn-supplier">
              <option value="">— Select —</option>
              {suppliers.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
          </Field>
          <Field label="Invoice Number">
            <input value={invoiceNo} onChange={(e) => setInvoiceNo(e.target.value)} required className="vlv-input" data-testid="grn-invoice" />
          </Field>
          <Field label="PO Number">
            <input value={poNo} onChange={(e) => setPoNo(e.target.value)} required className="vlv-input" data-testid="grn-po" />
          </Field>
          <Field label="Remarks">
            <input value={remarks} onChange={(e) => setRemarks(e.target.value)} className="vlv-input" />
          </Field>
        </div>

        <div className="border border-[#27272A] rounded-sm overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-[#1E1E1E] text-zinc-400">
              <tr>
                <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Item</th>
                <th className="text-right px-3 py-2 text-[10px] font-mono uppercase w-24">Qty</th>
                <th className="text-right px-3 py-2 text-[10px] font-mono uppercase w-32">Unit Price (₹)</th>
                <th className="text-right px-3 py-2 text-[10px] font-mono uppercase w-32">Line Total</th>
                <th className="w-10"></th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, i) => (
                <tr key={i} className="border-t border-[#27272A]">
                  <td className="px-2 py-1">
                    <select
                      value={line.item_id}
                      onChange={(e) => { const c = [...lines]; c[i].item_id = e.target.value; setLines(c); }}
                      className="vlv-input"
                      data-testid={`grn-line-item-${i}`}
                    >
                      <option value="">— Select item —</option>
                      {items.map((it) => <option key={it.id} value={it.id}>{it.item_name} ({it.sub_category})</option>)}
                    </select>
                  </td>
                  <td className="px-2 py-1">
                    <input type="number" min="1" value={line.quantity}
                      onChange={(e) => { const c = [...lines]; c[i].quantity = +e.target.value; setLines(c); }}
                      className="vlv-input text-right" data-testid={`grn-line-qty-${i}`} />
                  </td>
                  <td className="px-2 py-1">
                    <input type="number" min="0" step="0.01" value={line.unit_price}
                      onChange={(e) => { const c = [...lines]; c[i].unit_price = +e.target.value; setLines(c); }}
                      className="vlv-input text-right" data-testid={`grn-line-price-${i}`} />
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums text-[#FFC800] font-semibold">
                    ₹{fmtINR(line.quantity * line.unit_price)}
                  </td>
                  <td className="text-center">
                    <button type="button" onClick={() => setLines(lines.filter((_, idx) => idx !== i))} className="text-zinc-500 hover:text-red-400">
                      <X size={14} />
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr className="bg-[#1E1E1E] border-t border-[#27272A]">
                <td colSpan={3} className="px-3 py-2 text-right text-[10px] font-mono uppercase text-zinc-400">Total Value</td>
                <td className="px-3 py-2 text-right text-base font-bold text-[#FFC800] tabular-nums">₹{fmtINR(total)}</td>
                <td></td>
              </tr>
            </tfoot>
          </table>
        </div>
        <button type="button" onClick={() => setLines([...lines, { item_id: "", quantity: 0, unit_price: 0 }])} className="text-xs text-[#FFC800] uppercase tracking-wider font-semibold hover:underline" data-testid="grn-add-line">
          + Add Line
        </button>

        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button>
          <button type="submit" data-testid="grn-submit" className="vlv-btn-primary">Receive Stock</button>
        </div>
      </form>
    </ModalShell>
  );
}

// ---------------- Issue Stock Modal ----------------
function IssueModal({ items, onClose, onSaved }) {
  const [form, setForm] = useState({ item_id: "", employee_id: "", line: "EXC", station: "", quantity: 1, approved_by: "", remarks: "" });
  const [lines, setLines] = useState([]);
  const [err, setErr] = useState("");

  useEffect(() => { api.get("/lines").then((r) => setLines(r.data)); }, []);

  const item = items.find((i) => i.id === form.item_id);

  const submit = async (e) => {
    e.preventDefault();
    try {
      await api.post("/issue", form);
      onSaved();
    } catch (e) { setErr(formatApiError(e)); }
  };

  return (
    <ModalShell title="Issue Stock to Production" onClose={onClose} testid="issue-modal">
      <form onSubmit={submit} className="space-y-4">
        <Field label="Item">
          <select value={form.item_id} onChange={(e) => setForm({ ...form, item_id: e.target.value })} required className="vlv-input" data-testid="issue-item">
            <option value="">— Select item —</option>
            {items.map((it) => <option key={it.id} value={it.id}>{it.item_name} · stock: {it.current_stock}</option>)}
          </select>
        </Field>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Employee ID">
            <input value={form.employee_id} onChange={(e) => setForm({ ...form, employee_id: e.target.value.toUpperCase() })} required className="vlv-input" placeholder="EMP001" data-testid="issue-emp" />
          </Field>
          <Field label="Quantity">
            <input type="number" min="1" value={form.quantity} onChange={(e) => setForm({ ...form, quantity: +e.target.value })} required className="vlv-input" data-testid="issue-qty" />
          </Field>
        </div>
        <div className="grid grid-cols-2 gap-3">
          <Field label="Production Line">
            <select value={form.line} onChange={(e) => setForm({ ...form, line: e.target.value })} className="vlv-input" data-testid="issue-line">
              {lines.map((l) => <option key={l.id} value={l.code}>{l.name} ({l.code})</option>)}
            </select>
          </Field>
          <Field label="Station">
            <input value={form.station} onChange={(e) => setForm({ ...form, station: e.target.value })} className="vlv-input" placeholder="EXC-ST01" />
          </Field>
        </div>
        <Field label="Remarks">
          <input value={form.remarks} onChange={(e) => setForm({ ...form, remarks: e.target.value })} className="vlv-input" />
        </Field>

        {item && (
          <div className="bg-[#1E1E1E] border border-[#27272A] rounded-sm p-3 text-xs">
            <div className="flex justify-between mb-1"><span className="text-zinc-400">Current Stock</span><span className="font-mono font-semibold">{item.current_stock} {item.unit}</span></div>
            <div className="flex justify-between"><span className="text-zinc-400">After Issue</span><span className="font-mono font-semibold text-[#FFC800]">{item.current_stock - form.quantity} {item.unit}</span></div>
          </div>
        )}

        {err && <div className="text-xs text-red-400">{err}</div>}
        <div className="flex justify-end gap-2">
          <button type="button" onClick={onClose} className="vlv-btn-secondary">Cancel</button>
          <button type="submit" data-testid="issue-submit" className="vlv-btn-primary">Issue Stock</button>
        </div>
      </form>
    </ModalShell>
  );
}

// ---------------- Common ----------------
function ModalShell({ title, onClose, children, testid, wide }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-6" onClick={onClose}>
      <div
        data-testid={testid}
        onClick={(e) => e.stopPropagation()}
        className={`bg-[#0A0A0A] border border-[#27272A] rounded-sm ${wide ? "w-[960px]" : "w-[560px]"} max-h-[90vh] overflow-y-auto`}
      >
        <div className="px-6 py-4 border-b border-[#27272A] flex items-center justify-between">
          <h2 className="text-lg font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>{title}</h2>
          <button onClick={onClose} className="text-zinc-400 hover:text-white" data-testid={`${testid}-close`}><X size={18} /></button>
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
