import React from "react";
import api from "@/lib/api";
import { Download, FilePdf, Printer, FileXls } from "@phosphor-icons/react";

const REPORTS = [
  { id: "inventory", title: "Inventory Report", desc: "Current stock, min/max, status" },
  { id: "purchases", title: "Purchases", desc: "Goods receipts with GRN, PO, supplier" },
  { id: "issues", title: "Issues", desc: "Stock issued to lines/stations" },
  { id: "assets", title: "Asset Register", desc: "All assets by category & status" },
  { id: "calibration-due", title: "Calibration Due", desc: "Tools with next-due dates" },
  { id: "production", title: "Production", desc: "Year/month/line machines produced" },
  { id: "scrap-register", title: "Scrap Register", desc: "Permanent history of scrapped items" },
  { id: "vendor-purchases", title: "Vendor Purchases", desc: "Supplier-wise purchase analysis" },
];

const download = async (id, format) => {
  const r = await api.get(`/reports/${id}/${format}`, { responseType: "blob" });
  const url = URL.createObjectURL(new Blob([r.data]));
  const a = document.createElement("a"); a.href = url;
  a.download = `${id}.${format === "xlsx" ? "xlsx" : "pdf"}`; a.click();
};

const print = async (id) => {
  const r = await api.get(`/reports/${id}/pdf`, { responseType: "blob" });
  const url = URL.createObjectURL(new Blob([r.data], { type: "application/pdf" }));
  const w = window.open(url, "_blank");
  if (w) setTimeout(() => { try { w.print(); } catch (e) {} }, 800);
};

export default function Reports() {
  return (
    <div className="p-8" data-testid="reports-page">
      <div className="mb-6 pb-6 border-b border-[#27272A]">
        <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Module 20 · Reports</p>
        <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>Reports & Exports</h1>
        <p className="text-sm text-zinc-400 mt-2">Excel · PDF · Print · 8 prebuilt reports</p>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {REPORTS.map((r) => (
          <div key={r.id} className="bg-[#121212] border border-[#27272A] hover:border-[#FFC800] rounded-sm p-5 transition-colors" data-testid={`report-${r.id}`}>
            <h3 className="text-lg font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>{r.title}</h3>
            <p className="text-xs text-zinc-400 mt-1 mb-4">{r.desc}</p>
            <div className="flex gap-2">
              <button onClick={() => download(r.id, "xlsx")} className="flex-1 vlv-btn-secondary flex items-center justify-center gap-1.5 text-[10px]" data-testid={`xlsx-${r.id}`}>
                <FileXls size={12} weight="duotone" /> Excel
              </button>
              <button onClick={() => download(r.id, "pdf")} className="flex-1 vlv-btn-secondary flex items-center justify-center gap-1.5 text-[10px]" data-testid={`pdf-${r.id}`}>
                <FilePdf size={12} weight="duotone" /> PDF
              </button>
              <button onClick={() => print(r.id)} className="flex-1 vlv-btn-secondary flex items-center justify-center gap-1.5 text-[10px]" data-testid={`print-${r.id}`}>
                <Printer size={12} weight="duotone" /> Print
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
