import React, { useEffect, useState } from "react";
import api from "@/lib/api";
import { ArrowDown, ArrowUp, Download } from "@phosphor-icons/react";

const fmtINR = (n) => new Intl.NumberFormat("en-IN").format(n || 0);

export default function Transactions() {
  const [tab, setTab] = useState("grn");
  const [grns, setGrns] = useState([]);
  const [issues, setIssues] = useState([]);

  useEffect(() => {
    api.get("/grn").then((r) => setGrns(r.data));
    api.get("/issues").then((r) => setIssues(r.data));
  }, []);

  return (
    <div className="p-8" data-testid="transactions-page">
      <div className="mb-6 pb-6 border-b border-[#27272A] flex items-end justify-between">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Operations Log</p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>
            Transactions
          </h1>
          <p className="text-sm text-zinc-400 mt-2">Goods receipts and stock issues · Full audit trail</p>
        </div>
        <div className="flex gap-2">
          <button onClick={async () => {
            const r = await api.get("/export/purchases", { responseType: "blob" });
            const url = URL.createObjectURL(new Blob([r.data]));
            const a = document.createElement("a"); a.href = url; a.download = "purchases.xlsx"; a.click();
          }} className="vlv-btn-secondary flex items-center gap-2" data-testid="export-purchases"><Download size={14} weight="duotone" /> Purchases</button>
          <button onClick={async () => {
            const r = await api.get("/export/issues", { responseType: "blob" });
            const url = URL.createObjectURL(new Blob([r.data]));
            const a = document.createElement("a"); a.href = url; a.download = "issues.xlsx"; a.click();
          }} className="vlv-btn-secondary flex items-center gap-2" data-testid="export-issues"><Download size={14} weight="duotone" /> Issues</button>
        </div>
      </div>

      <div className="flex gap-2 border-b border-[#27272A] mb-6">
        <button
          onClick={() => setTab("grn")}
          data-testid="tab-grn"
          className={`px-4 py-2.5 text-xs uppercase tracking-wider font-semibold border-b-2 transition-colors flex items-center gap-2 ${
            tab === "grn" ? "border-[#FFC800] text-white" : "border-transparent text-zinc-500 hover:text-white"
          }`}
        >
          <ArrowDown size={14} weight="duotone" /> Goods Receipts ({grns.length})
        </button>
        <button
          onClick={() => setTab("issue")}
          data-testid="tab-issue"
          className={`px-4 py-2.5 text-xs uppercase tracking-wider font-semibold border-b-2 transition-colors flex items-center gap-2 ${
            tab === "issue" ? "border-[#FFC800] text-white" : "border-transparent text-zinc-500 hover:text-white"
          }`}
        >
          <ArrowUp size={14} weight="duotone" /> Issues ({issues.length})
        </button>
      </div>

      {tab === "grn" && (
        <div className="bg-[#121212] border border-[#27272A] rounded-sm overflow-hidden" data-testid="grn-table">
          <table className="w-full text-sm">
            <thead className="bg-[#1E1E1E] text-zinc-400">
              <tr>
                <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">Date</th>
                <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">GRN No</th>
                <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">Supplier</th>
                <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">Invoice</th>
                <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">PO</th>
                <th className="text-right px-4 py-2 text-[10px] font-mono uppercase">Lines</th>
                <th className="text-right px-4 py-2 text-[10px] font-mono uppercase">Value (₹)</th>
              </tr>
            </thead>
            <tbody>
              {grns.map((g, i) => (
                <tr key={g.id} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`}>
                  <td className="px-4 py-2 text-zinc-400">{g.date?.slice(0, 10)}</td>
                  <td className="px-4 py-2 font-mono text-[#FFC800]">{g.grn_no}</td>
                  <td className="px-4 py-2">{g.supplier_name}</td>
                  <td className="px-4 py-2 font-mono text-zinc-400">{g.invoice_number}</td>
                  <td className="px-4 py-2 font-mono text-zinc-400">{g.po_number}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{g.lines?.length || 0}</td>
                  <td className="px-4 py-2 text-right tabular-nums font-semibold">₹{fmtINR(g.total_value)}</td>
                </tr>
              ))}
              {grns.length === 0 && (
                <tr><td colSpan={7} className="px-4 py-12 text-center text-zinc-500">No goods receipts yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {tab === "issue" && (
        <div className="bg-[#121212] border border-[#27272A] rounded-sm overflow-hidden" data-testid="issue-table">
          <table className="w-full text-sm">
            <thead className="bg-[#1E1E1E] text-zinc-400">
              <tr>
                <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">Date</th>
                <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">Item</th>
                <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">Employee</th>
                <th className="text-left px-4 py-2 text-[10px] font-mono uppercase">Line · Station</th>
                <th className="text-right px-4 py-2 text-[10px] font-mono uppercase">Qty</th>
                <th className="text-right px-4 py-2 text-[10px] font-mono uppercase">Value (₹)</th>
              </tr>
            </thead>
            <tbody>
              {issues.map((iss, i) => (
                <tr key={iss.id} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`}>
                  <td className="px-4 py-2 text-zinc-400">{iss.date?.slice(0, 10)}</td>
                  <td className="px-4 py-2">{iss.item_name}</td>
                  <td className="px-4 py-2 font-mono">{iss.employee_id}</td>
                  <td className="px-4 py-2 text-zinc-400">{iss.line} · {iss.station || "—"}</td>
                  <td className="px-4 py-2 text-right tabular-nums">{iss.quantity}</td>
                  <td className="px-4 py-2 text-right tabular-nums font-semibold">₹{fmtINR(iss.total_value)}</td>
                </tr>
              ))}
              {issues.length === 0 && (
                <tr><td colSpan={6} className="px-4 py-12 text-center text-zinc-500">No issues yet</td></tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
