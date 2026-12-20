"use client";

import React, { useCallback, useEffect, useState } from "react";
import { CheckCircle2, FileCheck2, Globe2, Plus, Printer, ShieldAlert, Trash2 } from "lucide-react";
import { apiFetch } from "@/lib/api";

interface Props {
  onNotify: (msg: string) => void;
}

const DAMAGE_TYPES = [
  { id: "mex", label: "Mexaniki / Mechanical" },
  { id: "nem", label: "Nəmlənmə / Wetting" },
  { id: "oks", label: "Oksidləşmə / Oxidation" },
  { id: "qab", label: "Qablaşdırma / Packaging" },
  { id: "cat", label: "Çatışmazlıq / Shortage" },
];

export function LegalDamageAndSigningView({ onNotify }: Props) {
  const [sub, setSub] = useState<"damage" | "signing" | "brokerage">("damage");
  const [protocols, setProtocols] = useState<any[]>([]);
  const [contracts, setContracts] = useState<any[]>([]);
  const [brokerage, setBrokerage] = useState<any>({ declarations: [], total_service_profit_azn: 0 });
  const [printProto, setPrintProto] = useState<any | null>(null);

  // Damage Protocol Form
  const [shipmentCode, setShipmentCode] = useState("");
  const [cmrNumber, setCmrNumber] = useState("");
  const [vehiclePlate, setVehiclePlate] = useState("");
  const [driverName, setDriverName] = useState("");
  const [receiverCompany, setReceiverCompany] = useState("");
  const [location, setLocation] = useState("");
  const [sealNo, setSealNo] = useState("");
  const [sealStatus, setSealStatus] = useState("tam");
  const [tentStatus, setTentStatus] = useState("qaydasında");
  const [selectedTypes, setSelectedTypes] = useState<string[]>(["mex"]);
  const [items, setItems] = useState<Array<{ pkg: string; desc: string; kg: string }>>([
    { pkg: "P-01", desc: "", kg: "" },
  ]);
  const [notes, setNotes] = useState("");

  // Brokerage inline edit
  const [editDeclId, setEditDeclId] = useState<string | null>(null);
  const [feeDraft, setFeeDraft] = useState("200");
  const [costDraft, setCostDraft] = useState("40");

  const load = useCallback(async () => {
    try {
      const [p, c, b] = await Promise.all([
        apiFetch<any>("/api/v1/legal/damage-protocols"),
        apiFetch<any>("/api/v1/legal/contracts-signing"),
        apiFetch<any>("/api/v1/legal/customs/brokerage-summary"),
      ]);
      setProtocols(p.protocols || []);
      setContracts(c.contracts || []);
      setBrokerage(b);
    } catch (e: any) {
      onNotify(e.message || "Hüquq məlumatları yüklənmədi");
    }
  }, [onNotify]);

  useEffect(() => {
    load();
  }, [load]);

  const createProtocol = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<any>("/api/v1/legal/damage-protocols", {
        method: "POST",
        body: JSON.stringify({
          shipment_code: shipmentCode,
          cmr_number: cmrNumber,
          vehicle_plate: vehiclePlate,
          driver_name: driverName,
          receiver_company: receiverCompany,
          location,
          seal_number: sealNo,
          seal_status: sealStatus,
          tent_status: tentStatus,
          damage_types: selectedTypes,
          damaged_items: items
            .filter((x) => x.pkg.trim() || x.desc.trim())
            .map((x) => ({ pkg: x.pkg, desc: x.desc, kg: Number(x.kg) || 0 })),
          notes,
        }),
      });
      onNotify(`Zərər Aktı ${res.protocol.protocol_number} yaradıldı!`);
      setShipmentCode("");
      setCmrNumber("");
      setNotes("");
      setItems([{ pkg: "P-01", desc: "", kg: "" }]);
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const advanceSign = async (contractId: string, step: "prepared" | "downloaded" | "uploaded", ourRole?: string) => {
    try {
      await apiFetch(`/api/v1/legal/contracts/${contractId}/sign-step`, {
        method: "POST",
        body: JSON.stringify({ step, our_role: ourRole }),
      });
      onNotify("İmzalanma mərhələsi yeniləndi.");
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  const saveBrokerage = async () => {
    if (!editDeclId) return;
    try {
      await apiFetch(`/api/v1/legal/customs/${editDeclId}/brokerage`, {
        method: "PATCH",
        body: JSON.stringify({
          is_standalone_brokerage: true,
          service_fee_azn: Number(feeDraft) || 0,
          service_cost_azn: Number(costDraft) || 0,
        }),
      });
      setEditDeclId(null);
      onNotify("Kommersiya bəyannamə xidməti gəliri qeydə alındı.");
      load();
    } catch (err: any) {
      onNotify(err.message);
    }
  };

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-xl font-extrabold text-[#1E1E1E]">Zərər Aktı (AZ/EN), 3-Addımlı İmzalama &amp; Broker Gəliri</h2>
        <p className="text-xs text-[#6B7280] mt-0.5">
          Çap/PDF hazır ikidilli Cargo Damage Protocol, müqavilələrin 3-addımlı imza izləməsi və müstəqil gömrük brokerliyi gəlir uçotu.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {[
          { id: "damage", label: `Zərər Aktları — AZ/EN (${protocols.length})`, icon: ShieldAlert },
          { id: "signing", label: `3-Addımlı İmzalama (${contracts.length})`, icon: FileCheck2 },
          { id: "brokerage", label: `Kommersiya Bəyannamə Gəliri (${brokerage.total_service_profit_azn || 0} AZN)`, icon: Globe2 },
        ].map((t) => {
          const Icon = t.icon;
          return (
            <button
              key={t.id}
              onClick={() => setSub(t.id as any)}
              className={`px-4 py-2 rounded-xl text-xs font-extrabold flex items-center gap-1.5 ${
                sub === t.id ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-[#FCFCFC] border border-[#E5E7EB]"
              }`}
            >
              <Icon className="w-3.5 h-3.5" /> {t.label}
            </button>
          );
        })}
      </div>

      {/* SUB 1: Bilingual AZ/EN Damage Protocol */}
      {sub === "damage" && (
        <div className="space-y-4">
          <form onSubmit={createProtocol} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-5 space-y-3">
            <h3 className="font-extrabold text-sm text-[#1E1E1E]">Yeni İkidilli Zərər Aktı (Cargo Damage Protocol — AZ/EN)</h3>
            <div className="grid grid-cols-2 md:grid-cols-4 gap-2.5">
              <input value={shipmentCode} onChange={(e) => setShipmentCode(e.target.value)} placeholder="Reys / Daşıma №" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-xs font-bold" />
              <input value={cmrNumber} onChange={(e) => setCmrNumber(e.target.value)} placeholder="CMR №" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-xs" />
              <input value={vehiclePlate} onChange={(e) => setVehiclePlate(e.target.value)} placeholder="Maşın №" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-xs" />
              <input value={driverName} onChange={(e) => setDriverName(e.target.value)} placeholder="Sürücü" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-xs" />
              <input value={receiverCompany} onChange={(e) => setReceiverCompany(e.target.value)} placeholder="Yükalan şirkət *" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-xs" required />
              <input value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Yer / Ünvan" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-xs" />
              <input value={sealNo} onChange={(e) => setSealNo(e.target.value)} placeholder="Plomb №" className="h-10 px-3 rounded-xl border border-[#D1D5DB] bg-white text-xs" />
              <div className="grid grid-cols-2 gap-1.5">
                <select value={sealStatus} onChange={(e) => setSealStatus(e.target.value)} className="h-10 px-2 rounded-xl border border-[#D1D5DB] bg-white text-[11px] font-bold">
                  <option value="tam">Plomb: tam</option>
                  <option value="zədələnib">Plomb: zədə</option>
                </select>
                <select value={tentStatus} onChange={(e) => setTentStatus(e.target.value)} className="h-10 px-2 rounded-xl border border-[#D1D5DB] bg-white text-[11px] font-bold">
                  <option value="qaydasında">Tent: OK</option>
                  <option value="zədə">Tent: zədə</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap gap-2">
              {DAMAGE_TYPES.map((dt) => {
                const on = selectedTypes.includes(dt.id);
                return (
                  <button
                    key={dt.id}
                    type="button"
                    onClick={() => setSelectedTypes((p) => (on ? p.filter((x) => x !== dt.id) : [...p, dt.id]))}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold border ${
                      on ? "bg-red-100 border-red-400 text-red-900" : "bg-white border-[#D1D5DB]"
                    }`}
                  >
                    {dt.label}
                  </button>
                );
              })}
            </div>

            <div className="space-y-2 bg-[#F2F2F7] p-3 rounded-xl">
              <div className="text-xs font-bold text-[#1E1E1E]">Zədələnmiş yerlər / paketlər:</div>
              {items.map((it, idx) => (
                <div key={idx} className="grid grid-cols-12 gap-2">
                  <input value={it.pkg} onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, pkg: e.target.value } : x)))} placeholder="Paket №" className="col-span-3 h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold" />
                  <input value={it.desc} onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, desc: e.target.value } : x)))} placeholder="Zərərin təsviri" className="col-span-6 h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs" />
                  <input type="number" value={it.kg} onChange={(e) => setItems((p) => p.map((x, i) => (i === idx ? { ...x, kg: e.target.value } : x)))} placeholder="kq" className="col-span-2 h-9 px-2 rounded-lg border border-[#D1D5DB] bg-white text-xs" />
                  <button type="button" onClick={() => setItems((p) => p.filter((_, i) => i !== idx))} className="col-span-1 text-red-600 grid place-items-center">
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <button type="button" onClick={() => setItems((p) => [...p, { pkg: `P-0${p.length + 1}`, desc: "", kg: "" }])} className="text-xs font-bold bg-white border border-[#D1D5DB] px-3 py-1 rounded-lg inline-flex items-center gap-1">
                <Plus className="w-3.5 h-3.5" /> Paket əlavə et
              </button>
            </div>

            <textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={2} placeholder="Komissiya qeydləri..." className="w-full p-3 rounded-xl border border-[#D1D5DB] bg-white text-xs" />
            <button type="submit" className="px-4 py-2.5 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold">
              + İkidilli Zərər Aktını Yarat
            </button>
          </form>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {protocols.map((p) => (
              <div key={p.id} className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-2">
                <div className="flex justify-between items-center">
                  <b className="text-base text-[#1E1E1E]">{p.protocol_number} · {p.shipment_code || "Reys"}</b>
                  <button
                    type="button"
                    onClick={() => setPrintProto(p)}
                    className="px-3 py-1.5 rounded-xl bg-[#1E1E1E] text-[#DDF32C] text-xs font-bold flex items-center gap-1"
                  >
                    <Printer className="w-3.5 h-3.5" /> Çap / PDF (AZ/EN)
                  </button>
                </div>
                <div className="text-xs text-[#6B7280]">
                  Yükalan: <b className="text-[#1E1E1E]">{p.receiver_company}</b> · Plomb: <b>{p.seal_number || "—"} ({p.seal_status})</b> · Ümumi zərər: <b>{p.total_damaged_kg} kq</b>
                </div>
                <div className="flex flex-wrap gap-1">
                  {(p.damage_type_labels || []).map((l: string) => (
                    <span key={l} className="px-2 py-0.5 rounded-full bg-red-50 text-red-800 text-[11px] font-bold">{l}</span>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* SUB 2: 3-Step Contract Signing Tracker */}
      {sub === "signing" && (
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-3">
          <p className="text-xs text-[#6B7280]">
            Müqavilənin 3-addımlı imzalama zənciri: <b>1. Hazırlandı</b> → <b>2. Kompüterə endirildi</b> → <b>3. İmzalandı, yükləndi</b> + Sifarişçi/İcraçı rol seçimi.
          </p>
          {contracts.map((c) => (
            <div key={c.id} className="p-4 rounded-xl bg-[#F2F2F7] space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <b className="text-sm text-[#1E1E1E]">{c.contract_number} · {c.counterparty_name}</b>
                  <span className="ml-2 px-2 py-0.5 rounded-full bg-[#DDF32C] text-[#1E1E1E] text-[11px] font-bold">Biz: {c.our_role}</span>
                </div>
                <div className="flex gap-1.5">
                  {(["İcraçı", "Sifarişçi"] as const).map((r) => (
                    <button
                      key={r}
                      onClick={() => advanceSign(c.id, "prepared", r)}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold ${c.our_role === r ? "bg-[#1E1E1E] text-[#DDF32C]" : "bg-white border border-[#D1D5DB]"}`}
                    >
                      {r}
                    </button>
                  ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {[
                  { k: "prepared", label: "1. Hazırlandı", done: Boolean(c.sign_prepared_at), ts: c.sign_prepared_at },
                  { k: "downloaded", label: "2. Endirildi", done: Boolean(c.sign_downloaded_at), ts: c.sign_downloaded_at },
                  { k: "uploaded", label: "3. İmzalandı, yükləndi", done: Boolean(c.sign_uploaded_at), ts: c.sign_uploaded_at },
                ].map((st) => (
                  <button
                    key={st.k}
                    onClick={() => advanceSign(c.id, st.k as any)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-bold flex items-center gap-1.5 border ${
                      st.done ? "bg-emerald-100 border-emerald-300 text-emerald-900" : "bg-white border-[#D1D5DB] text-[#1E1E1E]"
                    }`}
                  >
                    {st.done && <CheckCircle2 className="w-3.5 h-3.5" />}
                    {st.label} {st.ts ? `(${st.ts.slice(0, 10)})` : ""}
                  </button>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* SUB 3: Commercial Customs Brokerage Income */}
      {sub === "brokerage" && (
        <div className="bg-[#FCFCFC] border border-[#E5E7EB] rounded-2xl p-4 space-y-3">
          <div className="grid grid-cols-3 gap-3">
            <div className="p-3.5 rounded-xl bg-[#F2F2F7]">
              <div className="text-xs text-[#6B7280]">Müstəqil bəyannamə sayı</div>
              <div className="text-xl font-extrabold text-[#1E1E1E]">{brokerage.standalone_count || 0}</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#F2F2F7]">
              <div className="text-xs text-[#6B7280]">Ümumi Xidmət Haqqı</div>
              <div className="text-xl font-extrabold text-[#1E1E1E]">{brokerage.total_service_fee_azn || 0} AZN</div>
            </div>
            <div className="p-3.5 rounded-xl bg-[#1E1E1E] text-white">
              <div className="text-xs text-white/70">Xalis Broker Mənfəəti</div>
              <div className="text-xl font-extrabold text-[#DDF32C]">{brokerage.total_service_profit_azn || 0} AZN</div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#E5E7EB] text-[#6B7280]">
                  <th className="text-left p-2">Bəyannamə №</th>
                  <th className="text-left p-2">Müştəri</th>
                  <th className="text-left p-2">Növ</th>
                  <th className="text-right p-2">Xidmət Haqqı</th>
                  <th className="text-right p-2">Xərc</th>
                  <th className="text-right p-2">Xalis Mənfəət</th>
                  <th className="text-right p-2">Əməliyyat</th>
                </tr>
              </thead>
              <tbody>
                {(brokerage.declarations || []).map((d: any) => (
                  <tr key={d.id} className="border-b border-[#E5E7EB] last:border-0">
                    <td className="p-2 font-bold">{d.declaration_number} ({d.regime})</td>
                    <td className="p-2">{d.customer_name}</td>
                    <td className="p-2">{d.is_standalone_brokerage ? "Müstəqil broker xidməti" : "Reys daxili"}</td>
                    <td className="p-2 text-right">{d.service_fee_azn} AZN</td>
                    <td className="p-2 text-right">{d.service_cost_azn} AZN</td>
                    <td className="p-2 text-right font-extrabold text-emerald-700">{d.service_profit_azn} AZN</td>
                    <td className="p-2 text-right">
                      <button
                        onClick={() => {
                          setEditDeclId(d.id);
                          setFeeDraft(String(d.service_fee_azn || 200));
                          setCostDraft(String(d.service_cost_azn || 40));
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#1E1E1E] text-[#DDF32C] font-bold"
                      >
                        Gəlir yaz
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {editDeclId && (
            <div className="p-3.5 rounded-xl bg-[#F2F2F7] flex flex-wrap items-end gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-[#6B7280]">Xidmət haqqı (AZN)</label>
                <input type="number" value={feeDraft} onChange={(e) => setFeeDraft(e.target.value)} className="h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold w-36" />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-[#6B7280]">Xərc (AZN)</label>
                <input type="number" value={costDraft} onChange={(e) => setCostDraft(e.target.value)} className="h-9 px-2.5 rounded-lg border border-[#D1D5DB] bg-white text-xs font-bold w-36" />
              </div>
              <button onClick={saveBrokerage} className="h-9 px-4 rounded-lg bg-[#DDF32C] text-[#1E1E1E] font-extrabold text-xs">Saxla</button>
              <button onClick={() => setEditDeclId(null)} className="h-9 px-3 rounded-lg bg-white border border-[#D1D5DB] text-xs font-bold">Ləğv</button>
            </div>
          )}
        </div>
      )}

      {/* Printable Bilingual AZ/EN Cargo Damage Protocol Modal */}
      {printProto && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4 overflow-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 space-y-4 text-black shadow-2xl">
            <div className="flex justify-between items-center border-b pb-3">
              <div>
                <h3 className="text-lg font-extrabold">ZƏRƏR AKTI / CARGO DAMAGE PROTOCOL</h3>
                <p className="text-xs text-neutral-600">№ {printProto.protocol_number} · {printProto.incident_date} {printProto.incident_time}</p>
              </div>
              <div className="flex gap-2 print:hidden">
                <button onClick={() => window.print()} className="px-4 py-2 rounded-xl bg-[#DDF32C] text-[#1E1E1E] text-xs font-extrabold">
                  🖨 Çap et / PDF
                </button>
                <button onClick={() => setPrintProto(null)} className="px-3 py-2 rounded-xl border text-xs font-bold">
                  Bağla
                </button>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              <div><b>Daşıma / Shipment:</b> {printProto.shipment_code || "—"}</div>
              <div><b>CMR №:</b> {printProto.cmr_number || "—"}</div>
              <div><b>Yükalan / Consignee:</b> {printProto.receiver_company}</div>
              <div><b>Yer / Location:</b> {printProto.location || "—"}</div>
              <div><b>Maşın / Vehicle:</b> {printProto.vehicle_plate || "—"}</div>
              <div><b>Sürücü / Driver:</b> {printProto.driver_name || "—"}</div>
              <div><b>Plomb / Seal:</b> {printProto.seal_number || "—"} ({printProto.seal_status})</div>
              <div><b>Tent / Tarpaulin:</b> {printProto.tent_status}</div>
            </div>
            <div className="text-xs">
              <b>Zərər növləri / Damage types:</b> {(printProto.damage_type_labels || []).join(", ") || "—"}
            </div>
            <table className="w-full text-xs border-collapse border border-neutral-300">
              <thead>
                <tr className="bg-neutral-100">
                  <th className="border border-neutral-300 p-2 text-left">Paket № / Package</th>
                  <th className="border border-neutral-300 p-2 text-left">Təsvir / Description</th>
                  <th className="border border-neutral-300 p-2 text-right">Çəki / Weight (kq)</th>
                </tr>
              </thead>
              <tbody>
                {(printProto.damaged_items || []).map((it: any, idx: number) => (
                  <tr key={idx}>
                    <td className="border border-neutral-300 p-2 font-bold">{it.pkg}</td>
                    <td className="border border-neutral-300 p-2">{it.desc}</td>
                    <td className="border border-neutral-300 p-2 text-right">{it.kg}</td>
                  </tr>
                ))}
                <tr className="font-bold bg-neutral-50">
                  <td colSpan={2} className="border border-neutral-300 p-2 text-right">Cəmi / Total damaged weight:</td>
                  <td className="border border-neutral-300 p-2 text-right">{printProto.total_damaged_kg} kq</td>
                </tr>
              </tbody>
            </table>
            {printProto.notes && <div className="text-xs"><b>Qeyd / Notes:</b> {printProto.notes}</div>}
            <div className="grid grid-cols-2 gap-8 pt-6 text-xs">
              <div className="border-t border-neutral-400 pt-2">Daşıyıcı / Sürücü imzası (Carrier / Driver)</div>
              <div className="border-t border-neutral-400 pt-2">Yükalan imzası və möhür (Consignee signature &amp; stamp)</div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
