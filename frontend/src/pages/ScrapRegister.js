import React, { useEffect, useState } from "react";
import api from "@/lib/api";
import { Download, Trash } from "@phosphor-icons/react";

export default function ScrapRegister() {
  const [rows, setRows] = useState([]);
  const [filter, setFilter] = useState("All");

  useEffect(() => { api.get("/scrap-register").then((r) => setRows(r.data)); }, []);

  const filtered = rows.filter((r) => filter === "All" || r.ref_type === filter);

  return (
    <div className="p-8" data-testid="scrap-page">
      <div className="flex items-end justify-between mb-6 pb-6 border-b border-[#27272A]">
        <div>
          <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Scrap Register</p>
          <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>Permanent History</h1>
          <p className="text-sm text-zinc-400 mt-2">{filtered.length} scrapped items · Complete audit trail (not deleted)</p>
        </div>
        <div className="flex gap-2">
          <select value={filter} onChange={(e) => setFilter(e.target.value)} className="vlv-input max-w-[160px]">
            {["All", "asset", "tool"].map((f) => <option key={f}>{f}</option>)}
          </select>
          <button onClick={async () => {
            const r = await api.get("/reports/scrap-register/xlsx", { responseType: "blob" });
            const url = URL.createObjectURL(new Blob([r.data]));
            const a = document.createElement("a"); a.href = url; a.download = "scrap_register.xlsx"; a.click();
          }} className="vlv-btn-secondary flex items-center gap-2"><Download size={14} weight="duotone" /> Export</button>
        </div>
      </div>

      <div className="bg-[#121212] border border-[#27272A] rounded-sm overflow-x-auto" data-testid="scrap-table">
        <table className="w-full text-sm">
          <thead className="bg-[#1E1E1E] text-zinc-400">
            <tr>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Scrapped On</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Type</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Asset/Tool ID</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Category</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Sub Cat</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Description</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Line · Station</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">Reason</th>
              <th className="text-left px-3 py-2.5 text-[10px] font-mono uppercase">By</th>
            </tr>
          </thead>
          <tbody>
            {filtered.length === 0 && <tr><td colSpan={9} className="px-5 py-16 text-center text-zinc-500">No scrap entries</td></tr>}
            {filtered.map((r, i) => (
              <tr key={r.id} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`} data-testid={`scrap-row-${i}`}>
                <td className="px-3 py-2 text-zinc-400 font-mono text-xs">{(r.scrapped_at || "").slice(0, 10)}</td>
                <td className="px-3 py-2"><span className="text-[10px] uppercase font-semibold bg-red-500/15 text-red-400 border border-red-500/30 px-2 py-0.5 rounded-sm">{r.ref_type}</span></td>
                <td className="px-3 py-2 font-mono text-[#FFC800]">{r.asset_id}</td>
                <td className="px-3 py-2 text-xs">{r.main_category}</td>
                <td className="px-3 py-2 text-zinc-400 text-xs">{r.sub_category}</td>
                <td className="px-3 py-2">{r.description}</td>
                <td className="px-3 py-2 text-zinc-400 font-mono text-xs">{r.line || "—"} · {r.station || "—"}</td>
                <td className="px-3 py-2"><strong>{r.scrap_reason}</strong>{r.remarks && <span className="text-zinc-500 text-xs block">{r.remarks}</span>}</td>
                <td className="px-3 py-2 text-zinc-400 font-mono text-xs">{r.scrapped_by}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
