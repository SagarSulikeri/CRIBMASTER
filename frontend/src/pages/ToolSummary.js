import React, { useEffect, useState } from "react";
import api from "@/lib/api";

export default function ToolSummary() {
  const [lines, setLines] = useState([]);
  const [stations, setStations] = useState([]);
  const [line, setLine] = useState("All");
  const [station, setStation] = useState("All");
  const [data, setData] = useState({ summary: [], station_tools: [] });

  const load = async () => {
    const params = new URLSearchParams();
    if (line !== "All") params.set("line", line);
    if (station !== "All") params.set("station", station);
    const r = await api.get("/tool-summary?" + params.toString());
    setData(r.data);
  };

  useEffect(() => {
    api.get("/lines").then((r) => setLines(r.data));
    api.get("/stations").then((r) => setStations(r.data));
  }, []);

  useEffect(() => { load(); }, [line, station]);

  const filteredStations = stations.filter((s) => line === "All" || s.parent === line);

  return (
    <div className="p-8" data-testid="tool-summary-page">
      <div className="mb-6 pb-6 border-b border-[#27272A]">
        <p className="text-[10px] font-mono uppercase tracking-[0.3em] text-[#FFC800] mb-2">Module 15 · Summary</p>
        <h1 className="text-4xl font-bold uppercase tracking-tight" style={{ fontFamily: "Barlow, sans-serif" }}>Tool Summary</h1>
        <p className="text-sm text-zinc-400 mt-2">Aggregated tool counts by type · Filter by Line / Station</p>
      </div>

      <div className="flex gap-3 mb-6">
        <select value={line} onChange={(e) => { setLine(e.target.value); setStation("All"); }} className="vlv-input max-w-[200px]" data-testid="ts-line">
          <option>All</option>
          {lines.map((l) => <option key={l.id} value={l.code}>{l.name} ({l.code})</option>)}
        </select>
        <select value={station} onChange={(e) => setStation(e.target.value)} className="vlv-input max-w-[200px]" data-testid="ts-station">
          <option>All</option>
          {filteredStations.map((s) => <option key={s.id} value={s.code}>{s.code}</option>)}
        </select>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4 mb-8" data-testid="ts-cards">
        {data.summary.length === 0 && <div className="col-span-3 text-center text-zinc-500 py-16">No tools match filter</div>}
        {data.summary.map((s) => (
          <div key={s.tool_type} className="bg-[#121212] border border-[#27272A] rounded-sm p-5" data-testid={`ts-card-${s.tool_type}`}>
            <p className="text-[10px] font-mono uppercase tracking-[0.2em] text-[#FFC800]">{s.tool_type}</p>
            <div className="text-4xl font-bold mt-2" style={{ fontFamily: "Barlow, sans-serif" }}>{s.total}</div>
            <div className="grid grid-cols-2 gap-2 mt-4 text-xs">
              <div className="bg-[#1E1E1E] border border-[#27272A] px-3 py-2 rounded-sm"><span className="text-zinc-500">Spare</span><div className="font-semibold text-blue-300">{s.spare}</div></div>
              <div className="bg-[#1E1E1E] border border-[#27272A] px-3 py-2 rounded-sm"><span className="text-zinc-500">In Service</span><div className="font-semibold text-green-400">{s.in_service}</div></div>
              <div className="bg-[#1E1E1E] border border-[#27272A] px-3 py-2 rounded-sm"><span className="text-zinc-500">Under Cal.</span><div className="font-semibold text-purple-300">{s.under_calibration}</div></div>
              <div className="bg-[#1E1E1E] border border-[#27272A] px-3 py-2 rounded-sm"><span className="text-zinc-500">Damaged</span><div className="font-semibold text-red-400">{s.damaged}</div></div>
            </div>
          </div>
        ))}
      </div>

      {station !== "All" && (
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider mb-3" style={{ fontFamily: "Barlow, sans-serif" }}>Tools at Station {station}</h2>
          <div className="bg-[#121212] border border-[#27272A] rounded-sm overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-[#1E1E1E] text-zinc-400">
                <tr>
                  <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Tool ID</th>
                  <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Type</th>
                  <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Brand</th>
                  <th className="text-left px-3 py-2 text-[10px] font-mono uppercase">Next Calibration Due</th>
                  <th className="text-center px-3 py-2 text-[10px] font-mono uppercase">Status</th>
                </tr>
              </thead>
              <tbody>
                {data.station_tools.length === 0 && <tr><td colSpan={5} className="px-3 py-8 text-center text-zinc-500">No tools assigned to this station</td></tr>}
                {data.station_tools.map((t, i) => (
                  <tr key={t.id} className={`${i % 2 === 0 ? "bg-[#0A0A0A]" : "bg-[#121212]"} border-t border-[#27272A]`}>
                    <td className="px-3 py-2 font-mono text-[#FFC800]">{t.tool_id}</td>
                    <td className="px-3 py-2">{t.tool_type}</td>
                    <td className="px-3 py-2 text-zinc-400">{t.brand}</td>
                    <td className="px-3 py-2 font-mono text-xs text-zinc-400">{t.next_calibration_due || "—"}</td>
                    <td className="px-3 py-2 text-center"><span className="text-[10px] uppercase tracking-wider bg-[#1E1E1E] px-2 py-0.5 border border-[#27272A] rounded-sm">{t.status}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
