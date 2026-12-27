"use client";

import React, { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Gavel,
  Plus,
  ShieldCheck,
  X,
} from "lucide-react";
import { apiFetch, downloadApiFile } from "@/lib/api";
import {
  DynamicTargetInputs,
  SchemaManageButton,
  SchemaTdCells,
  SchemaThCells,
  useDynamicColumns,
  useTargetFormDynamicColumns,
} from "@/components/data-grid/UniversalDynamicColumns";
import { SplitTableRedirectCard, usePageSplitMode } from "@/erp/PageOperationsTablesSplit";

function fmtAzn(v: string | number | undefined) {
  return `${Number(v ?? 0).toLocaleString("az-AZ", { minimumFractionDigits: 2, maximumFractionDigits: 2 })} ₼`;
}

// ============================================================================
// SCREEN 4: Gömrük Bəyannamələri (DGK IM-40 / EX-10 / TR-80 & XİF MN)
// ============================================================================
export function LegalCustomsView({
  onNotify,
  sectionMode,
}: {
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const customsSchema = useDynamicColumns("legal", "legal_customs");
  const customsDynamic = useTargetFormDynamicColumns("legal", "legal_customs_create");
  const [decls, setDecls] = useState<any[]>([]);
  const [regimeFilter, setRegimeFilter] = useState("");
  const [showCreate, setShowCreate] = useState(false);

  const [regime, setRegime] = useState("IM-40");
  const [customer, setCustomer] = useState("");
  const [shipCode, setShipCode] = useState("");
  const [hsCode, setHsCode] = useState("8517.13.0000");
  const [post, setPost] = useState("Bakı Baş Gömrük İdarəsi");
  const [valOrig, setValOrig] = useState("25000");
  const [curr, setCurr] = useState("USD");
  const [dutyPct, setDutyPct] = useState("5");

  const load = useCallback(async () => {
    const qs = regimeFilter ? `?regime=${regimeFilter}` : "";
    const res = await apiFetch<any>(`/api/v1/legal/customs${qs}`);
    setDecls(res.declarations || []);
  }, [regimeFilter]);

  useEffect(() => {
    load();
  }, [load]);

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    const reqErr = customsDynamic.validateRequired();
    if (reqErr) {
      onNotify(`Xəta: ${reqErr}`);
      return;
    }
    const res = await apiFetch<any>("/api/v1/legal/customs", {
      method: "POST",
      body: JSON.stringify({
        regime,
        customer_name: customer,
        shipment_code: shipCode,
        hs_code: hsCode,
        customs_post: post,
        currency: curr,
        customs_value_orig: valOrig,
        duty_rate_pct: dutyPct,
      }),
    });
    if (res?.id) {
      await customsDynamic.saveForRow(String(res.id));
      await customsSchema.reload();
    }
    customsDynamic.reset();
    setShowCreate(false);
    setCustomer("");
    await load();
    onNotify(`Yeni bəyannamə yaradıldı: ${res.declaration_number} (Rüsum+ƏDV: ${res.total_payable_azn} AZN).`);
  };

  const handleStatus = async (d: any, status: string) => {
    await apiFetch(`/api/v1/legal/customs/${d.id}`, { method: "PATCH", body: JSON.stringify({ status }) });
    await load();
    onNotify(`${d.declaration_number} statusu yeniləndi: ${status}`);
  };

  return (
    <div className="space-y-4">
      {!isTableOnly && (
        <>
          <div className="uyol-card p-4 flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-[15px] font-semibold text-[#1E1E1E]">AR DGK Gömrük Bəyannamələri (IM-40 / EX-10 / TR-80)</h3>
              <p className="text-[11.5px] text-[#3A3A3A]">XİF MN (HS) kodları, Yaşıl/Sarı/Qırmızı dəhliz nəzarəti və avtomatik rüsum + 18% gömrük ƏDV hesablaması.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              {!isOpsOnly && (
                <select value={regimeFilter} onChange={(e) => setRegimeFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
                  <option value="">Bütün rejimlər</option>
                  <option value="IM-40">IM-40 (İdxal)</option>
                  <option value="EX-10">EX-10 (İxrac)</option>
                  <option value="TR-80">TR-80 (Tranzit)</option>
                </select>
              )}
              <button onClick={() => downloadApiFile("/api/v1/legal/customs/export")} className="uyol-btn-secondary px-3 py-1.5 text-[12px] inline-flex items-center gap-1 cursor-pointer">
                <FileSpreadsheet className="w-3.5 h-3.5" /> Excel
              </button>
              {!isOpsOnly && <SchemaManageButton schema={customsSchema} tableTitle="Gömrük Bəyannamələri (DGK)" />}
              <button onClick={() => setShowCreate(true)} className="uyol-btn-primary px-3.5 py-1.5 text-[12px] inline-flex items-center gap-1 cursor-pointer">
                <Plus className="w-3.5 h-3.5" /> Yeni Bəyannamə
              </button>
            </div>
          </div>

          {isOpsOnly && (
            <>
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Ümumi Bəyannamə</div>
                  <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-1">{decls.length}</div>
                </div>
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Buraxılıb</div>
                  <div className="text-[22px] font-extrabold text-emerald-700 mt-1">
                    {decls.filter((d) => d.status === "released").length}
                  </div>
                </div>
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Qırmızı Xətt</div>
                  <div className="text-[22px] font-extrabold text-red-600 mt-1">
                    {decls.filter((d) => d.corridor_lane === "red").length}
                  </div>
                </div>
                <div className="uyol-card p-4">
                  <div className="text-[11px] uppercase tracking-wider text-[#666666] font-semibold">Cəmi Rüsum / ƏDV</div>
                  <div className="text-[22px] font-extrabold text-[#1E1E1E] mt-1">
                    {fmtAzn(decls.reduce((s, d) => s + Number(d.total_payable_azn || 0), 0))}
                  </div>
                </div>
              </div>
              <SplitTableRedirectCard
                title="Gömrük (DGK) Bəyannamələri Cədvəli"
                count={decls.length}
                tableId="customs"
                description="Bəyannamələrin siyahısı, rejim filtri, buraxılış təsdiqi və xüsusi sütunlar «Cədvəl hissəsi»-ndədir."
              />
            </>
          )}
        </>
      )}

      {!isOpsOnly && (
      <div className="uyol-card overflow-x-auto">
        {isTableOnly && (
          <div className="px-4 py-3 border-b border-[#E6E6E6] flex flex-wrap items-center justify-between gap-2">
            <span className="font-semibold text-[13.5px] text-[#1E1E1E]">Gömrük Bəyannamələri ({decls.length})</span>
            <div className="flex flex-wrap items-center gap-2">
              <select value={regimeFilter} onChange={(e) => setRegimeFilter(e.target.value)} className="uyol-input px-3 py-1.5 text-[12px]">
                <option value="">Bütün rejimlər</option>
                <option value="IM-40">IM-40 (İdxal)</option>
                <option value="EX-10">EX-10 (İxrac)</option>
                <option value="TR-80">TR-80 (Tranzit)</option>
              </select>
              <SchemaManageButton schema={customsSchema} tableTitle="Gömrük Bəyannamələri (DGK)" />
            </div>
          </div>
        )}
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-3">Bəyannamə № &amp; Rejim</th>
              <th className="px-3.5 py-3">Müştəri / Post</th>
              <th className="px-3.5 py-3">XİF MN (HS)</th>
              <th className="px-3.5 py-3 text-right">Gömrük Dəyəri</th>
              <th className="px-3.5 py-3 text-right">Rüsum + 18% ƏDV</th>
              <th className="px-3.5 py-3">Dəhliz / Status</th>
              <SchemaThCells schema={customsSchema} className="px-3.5 py-3" />
              <th className="px-3.5 py-3 text-right">Əməliyyat</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {decls.map((d) => (
              <tr key={d.id} className={d.corridor_lane === "red" && d.status !== "released" ? "bg-red-50/50" : ""}>
                <td className="px-3.5 py-3">
                  <div className="font-mono font-semibold text-[#1E1E1E]">{d.declaration_number}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{d.regime} · {d.shipment_code || "—"}</div>
                </td>
                <td className="px-3.5 py-3">
                  <div className="font-medium">{d.customer_name}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{d.customs_post}</div>
                </td>
                <td className="px-3.5 py-3 font-mono text-[11.5px]">{d.hs_code}</td>
                <td className="px-3.5 py-3 text-right">{fmtAzn(d.customs_value_azn)}</td>
                <td className="px-3.5 py-3 text-right font-bold text-[#1E1E1E]">{fmtAzn(d.total_payable_azn)}</td>
                <td className="px-3.5 py-3">
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${
                      d.corridor_lane === "green" ? "bg-emerald-100 text-emerald-800" : d.corridor_lane === "yellow" ? "bg-amber-100 text-amber-900" : "bg-red-600 text-white"
                    }`}
                  >
                    {d.corridor_lane === "green" ? "Yaşıl Xətt" : d.corridor_lane === "yellow" ? "Sarı Xətt" : "Qırmızı Xətt"}
                  </span>
                  <div className="text-[10.5px] text-[#3A3A3A] mt-0.5 uppercase">{d.status}</div>
                </td>
                <SchemaTdCells schema={customsSchema} rowId={d.id} className="px-3.5 py-3" />
                <td className="px-3.5 py-3 text-right">
                  {d.status !== "released" ? (
                    <button onClick={() => handleStatus(d, "released")} className="uyol-btn-primary px-2.5 py-1 text-[11px] cursor-pointer">
                      Buraxıldı Et
                    </button>
                  ) : (
                    <span className="text-emerald-700 font-semibold text-[11px]">Buraxılıb ✓</span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}

      {showCreate && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <form onSubmit={handleCreate} className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-md overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[14px] font-semibold">Yeni DGK Gömrük Bəyannaməsi</h4>
              <button type="button" onClick={() => setShowCreate(false)} className="cursor-pointer"><X className="w-4 h-4" /></button>
            </div>
            <div className="p-5 space-y-3 text-[12px]">
              <div className="grid grid-cols-2 gap-2">
                <select value={regime} onChange={(e) => setRegime(e.target.value)} className="uyol-input px-3 py-2">
                  <option value="IM-40">IM-40 (İdxal)</option>
                  <option value="EX-10">EX-10 (İxrac)</option>
                  <option value="TR-80">TR-80 (Tranzit)</option>
                </select>
                <input value={shipCode} onChange={(e) => setShipCode(e.target.value)} placeholder="Daşıma kodu" className="uyol-input px-3 py-2" />
              </div>
              <input value={customer} onChange={(e) => setCustomer(e.target.value)} placeholder="Müştəri şirkət *" className="uyol-input w-full px-3 py-2" required />
              <div className="grid grid-cols-2 gap-2">
                <input value={hsCode} onChange={(e) => setHsCode(e.target.value)} placeholder="XİF MN (HS) kodu" className="uyol-input px-3 py-2 font-mono" />
                <input value={post} onChange={(e) => setPost(e.target.value)} placeholder="Gömrük postu" className="uyol-input px-3 py-2" />
              </div>
              <div className="grid grid-cols-3 gap-2">
                <input type="number" value={valOrig} onChange={(e) => setValOrig(e.target.value)} placeholder="Dəyər" className="uyol-input px-2.5 py-2" required />
                <select value={curr} onChange={(e) => setCurr(e.target.value)} className="uyol-input px-2.5 py-2">
                  {["USD", "EUR", "AZN"].map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
                <input type="number" step="0.5" value={dutyPct} onChange={(e) => setDutyPct(e.target.value)} placeholder="Rüsum %" className="uyol-input px-2.5 py-2" />
              </div>
              <DynamicTargetInputs controller={customsDynamic} />
              <button type="submit" className="uyol-btn-primary w-full py-2.5 cursor-pointer">Hesabla və Yarat</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// ============================================================================
// SCREEN 5: Kommersiya & Daşıyıcı Müqavilələri
// ============================================================================
export function LegalCommercialContractsView({ onNotify }: { onNotify: (msg: string) => void }) {
  const contractsSchema = useDynamicColumns("legal", "legal_contracts");
  const [contracts, setContracts] = useState<any[]>([]);
  const [cpName, setCpName] = useState("");
  const [cType, setCType] = useState("forwarding");
  const [val, setVal] = useState("50000");

  const load = useCallback(async () => {
    const res = await apiFetch<any>("/api/v1/legal/contracts");
    setContracts(res.contracts || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/v1/legal/contracts", {
      method: "POST",
      body: JSON.stringify({ contract_type: cType, counterparty_name: cpName, contract_value_azn: val }),
    });
    setCpName("");
    await load();
    onNotify("Yeni kommersiya hüquqi müqaviləsi qeydə alındı.");
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleAdd} className="uyol-card p-4 grid grid-cols-1 sm:grid-cols-5 gap-2 text-[12px]">
        <select value={cType} onChange={(e) => setCType(e.target.value)} className="uyol-input px-3 py-2">
          <option value="forwarding">Müştəri Ekspedisiya</option>
          <option value="carrier">Subpodrat Daşıyıcı</option>
          <option value="foreign_agent">Xarici Agent</option>
          <option value="insurance">CMR / Yük Sığortası</option>
          <option value="warehouse_lease">Anbar İcarəsi</option>
          <option value="nda">Məxfilik (NDA)</option>
        </select>
        <input value={cpName} onChange={(e) => setCpName(e.target.value)} placeholder="Kontragent şirkət adı" className="uyol-input px-3 py-2 sm:col-span-2" required />
        <input type="number" value={val} onChange={(e) => setVal(e.target.value)} placeholder="Müqavilə dəyəri (AZN)" className="uyol-input px-3 py-2" />
        <button type="submit" className="uyol-btn-primary py-2 cursor-pointer">+ Müqavilə</button>
      </form>

      <div className="uyol-card overflow-x-auto">
        <div className="px-4 py-2.5 border-b border-[#E6E6E6] flex items-center justify-between">
          <span className="text-[13px] font-semibold text-[#1E1E1E]">Kommersiya Müqavilələri ({contracts.length})</span>
          <SchemaManageButton schema={contractsSchema} tableTitle="Kommersiya Müqavilələri" />
        </div>
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-3">Müqavilə № &amp; Növ</th>
              <th className="px-3.5 py-3">Kontragent / VÖEN</th>
              <th className="px-3.5 py-3">Məsuliyyət Limiti</th>
              <th className="px-3.5 py-3">Müddət</th>
              <th className="px-3.5 py-3 text-right">Dəyər (AZN)</th>
              <SchemaThCells schema={contractsSchema} className="px-3.5 py-3" />
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {contracts.map((c) => (
              <tr key={c.id} className={c.days_left !== null && c.days_left <= 30 ? "bg-amber-50/50" : ""}>
                <td className="px-3.5 py-3">
                  <div className="font-mono font-semibold">{c.contract_number}</div>
                  <div className="text-[10.5px] uppercase text-[#3A3A3A]">{c.contract_type}</div>
                </td>
                <td className="px-3.5 py-3">
                  <div className="font-semibold">{c.counterparty_name}</div>
                  <div className="text-[10.5px] font-mono text-[#3A3A3A]">{c.counterparty_voen || "—"}</div>
                </td>
                <td className="px-3.5 py-3 text-[11.5px]">{c.liability_limit}</td>
                <td className="px-3.5 py-3 font-mono text-[11px]">
                  {c.start_date} → {c.end_date || "Müddətsiz"}
                  {c.days_left !== null && c.days_left <= 30 && <div className="text-amber-800 font-semibold">{c.days_left} gün qalıb!</div>}
                </td>
                <td className="px-3.5 py-3 text-right font-bold">{fmtAzn(c.contract_value_azn)}</td>
                <SchemaTdCells schema={contractsSchema} rowId={c.id} className="px-3.5 py-3" />
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

// ============================================================================
// SCREEN 6: Yük İddiaları & Reklamasiyalar (CMR Claims)
// ============================================================================
export function LegalClaimsView({
  onNotify,
  sectionMode,
}: {
  onNotify: (msg: string) => void;
  sectionMode?: "operations" | "table";
}) {
  const split = usePageSplitMode();
  const effectiveSection = sectionMode || (split.isSplitPage ? (split.mode === "tables" ? "table" : "operations") : "all");
  const isOpsOnly = effectiveSection === "operations";
  const isTableOnly = effectiveSection === "table";
  const claimsSchema = useDynamicColumns("legal", "legal_claims");
  const [claims, setClaims] = useState<any[]>([]);
  const [cp, setCp] = useState("");
  const [ship, setShip] = useState("");
  const [amt, setAmt] = useState("2500");
  const [summary, setSummary] = useState("");

  const load = useCallback(async () => {
    const res = await apiFetch<any>("/api/v1/legal/claims");
    setClaims(res.claims || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/v1/legal/claims", {
      method: "POST",
      body: JSON.stringify({ counterparty_name: cp, shipment_code: ship, claim_amount_azn: amt, summary }),
    });
    setCp("");
    setSummary("");
    await load();
    onNotify("Yeni yük iddiası / reklamasiya işi açıldı.");
  };

  const handleStage = async (id: string, stage: string) => {
    await apiFetch(`/api/v1/legal/claims/${id}`, { method: "PATCH", body: JSON.stringify({ stage }) });
    await load();
    onNotify("İddia işinin mərhələsi yeniləndi.");
  };

  return (
    <div className="space-y-4">
      {!isTableOnly && (
      <form onSubmit={handleAdd} className="uyol-card p-4 grid grid-cols-1 sm:grid-cols-6 gap-2 text-[12px]">
        <input value={cp} onChange={(e) => setCp(e.target.value)} placeholder="Kontragent / Daşıyıcı" className="uyol-input px-3 py-2" required />
        <input value={ship} onChange={(e) => setShip(e.target.value)} placeholder="Daşıma kodu" className="uyol-input px-3 py-2" />
        <input type="number" value={amt} onChange={(e) => setAmt(e.target.value)} placeholder="İddia (AZN)" className="uyol-input px-3 py-2" required />
        <input value={summary} onChange={(e) => setSummary(e.target.value)} placeholder="Hadisə təsviri (zədə, temperatur...)" className="uyol-input px-3 py-2 sm:col-span-2" required />
        <button type="submit" className="uyol-btn-primary py-2 cursor-pointer">+ İddia Aç</button>
      </form>
      )}

      {isOpsOnly && (
        <SplitTableRedirectCard
          title="CMR Yük İddiaları & Reklamasiyalar Cədvəli"
          count={claims.length}
          tableId="legal_claims"
          description="Bütün CMR iddia işləri, sığorta ödənişləri və mərhələ bağlanması «Cədvəllər hissəsi»-ndədir."
        />
      )}

      {!isOpsOnly && (
      <div className="uyol-card overflow-x-auto">
        <div className="px-4 py-2.5 border-b border-[#E6E6E6] flex items-center justify-between">
          <span className="text-[13px] font-semibold text-[#1E1E1E]">Yük İddiaları &amp; Reklamasiyalar ({claims.length})</span>
          <SchemaManageButton schema={claimsSchema} tableTitle="Yük İddiaları (CMR)" />
        </div>
        <table className="w-full text-left text-[12px]">
          <thead className="bg-[#1E1E1E] text-[#F2F2F2] text-[11px]">
            <tr>
              <th className="px-3.5 py-3">İş № / Tarix</th>
              <th className="px-3.5 py-3">Kontragent &amp; Təsvir</th>
              <th className="px-3.5 py-3 text-right">Tələb (AZN)</th>
              <th className="px-3.5 py-3 text-right">Sığorta Qarşılanması</th>
              <SchemaThCells schema={claimsSchema} className="px-3.5 py-3" />
              <th className="px-3.5 py-3 text-right">Mərhələ</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-[#E6E6E6]">
            {claims.map((c) => (
              <tr key={c.id}>
                <td className="px-3.5 py-3">
                  <div className="font-mono font-semibold">{c.case_number}</div>
                  <div className="text-[10.5px] text-[#3A3A3A]">{c.incident_date} · {c.shipment_code || "—"}</div>
                </td>
                <td className="px-3.5 py-3">
                  <div className="font-semibold">{c.counterparty_name}</div>
                  <div className="text-[11px] text-[#3A3A3A]">{c.summary}</div>
                </td>
                <td className="px-3.5 py-3 text-right font-bold text-red-700">{fmtAzn(c.claim_amount_azn)}</td>
                <td className="px-3.5 py-3 text-right font-semibold text-emerald-700">{fmtAzn(c.insured_recovery_azn)}</td>
                <SchemaTdCells schema={claimsSchema} rowId={c.id} className="px-3.5 py-3" />
                <td className="px-3.5 py-3 text-right">
                  {c.stage === "closed" ? (
                    <span className="text-emerald-700 font-semibold">Bağlandı ✓</span>
                  ) : (
                    <button onClick={() => handleStage(c.id, "closed")} className="uyol-btn-secondary px-2.5 py-1 text-[11px] cursor-pointer">
                      {c.stage} → Bağla
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      )}
    </div>
  );
}

// ============================================================================
// SCREEN 7: DOZVOL, TIR Carnet, CEMT & Beynəlxalq İcazələr
// ============================================================================
export function LegalPermitsView({ onNotify }: { onNotify: (msg: string) => void }) {
  const [permits, setPermits] = useState<any[]>([]);
  const [title, setTitle] = useState("");
  const [pType, setPType] = useState("dozvol");
  const [quota, setQuota] = useState("10");
  const [expiry, setExpiry] = useState("2027-06-30");

  const load = useCallback(async () => {
    const res = await apiFetch<any>("/api/v1/legal/permits");
    setPermits(res.permits || []);
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch("/api/v1/legal/permits", {
      method: "POST",
      body: JSON.stringify({ permit_type: pType, title, quota_total: Number(quota), expiry_date: expiry }),
    });
    setTitle("");
    await load();
    onNotify("Yeni beynəlxalq icazə / DOZVOL əlavə edildi.");
  };

  const handleUseOne = async (p: any) => {
    await apiFetch(`/api/v1/legal/permits/${p.id}/quota`, {
      method: "PATCH",
      body: JSON.stringify({ quota_used: p.quota_used + 1 }),
    });
    await load();
    onNotify(`${p.title} üzrə 1 blank istifadə edildi.`);
  };

  return (
    <div className="space-y-4">
      <form onSubmit={handleAdd} className="uyol-card p-4 grid grid-cols-1 sm:grid-cols-6 gap-2 text-[12px]">
        <select value={pType} onChange={(e) => setPType(e.target.value)} className="uyol-input px-3 py-2">
          <option value="dozvol">DOZVOL Blankı</option>
          <option value="tir_carnet">TIR Carnet (ABADA)</option>
          <option value="cemt">CEMT / ECMT</option>
          <option value="cmr_insurance">CMR Sığorta Polisi</option>
          <option value="adr_permit">ADR Daşıma İcazəsi</option>
        </select>
        <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="İcazə adı (məs: Gürcüstan DOZVOL)" className="uyol-input px-3 py-2 sm:col-span-2" required />
        <input type="number" value={quota} onChange={(e) => setQuota(e.target.value)} placeholder="Kvota sayı" className="uyol-input px-3 py-2" />
        <input type="date" value={expiry} onChange={(e) => setExpiry(e.target.value)} className="uyol-input px-3 py-2" required />
        <button type="submit" className="uyol-btn-primary py-2 cursor-pointer">+ İcazə Əlavə Et</button>
      </form>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {permits.map((p) => {
          const low = p.days_left <= 30 || (p.quota_total > 1 && p.quota_remaining <= 3);
          return (
            <div key={p.id} className={`uyol-card p-4 space-y-2.5 ${low ? "border-amber-400 bg-amber-50/40" : ""}`}>
              <div className="flex justify-between items-start gap-2">
                <div>
                  <span className="px-2 py-0.5 rounded-full bg-[#1E1E1E] text-[#DDF32C] text-[10px] font-bold uppercase">{p.permit_type}</span>
                  <div className="text-[14px] font-bold text-[#1E1E1E] mt-1">{p.title}</div>
                  <div className="text-[11px] text-[#3A3A3A]">{p.country_or_authority} · № {p.permit_number || "—"}</div>
                </div>
                <div className="text-right text-[11.5px]">
                  <div className="font-mono font-semibold">{p.expiry_date}</div>
                  <div className={p.days_left <= 30 ? "text-red-700 font-bold" : "text-emerald-700"}>{p.days_left} gün qalıb</div>
                </div>
              </div>
              <div className="flex items-center justify-between bg-[#F2F2F7] px-3 py-2 rounded-[8px] text-[12px]">
                <span>Kvota: <b>{p.quota_used} / {p.quota_total}</b> (Qalıq: <b>{p.quota_remaining}</b>)</span>
                {p.quota_remaining > 0 && p.quota_total > 1 && (
                  <button onClick={() => handleUseOne(p)} className="uyol-btn-dark px-2.5 py-1 text-[11px] cursor-pointer">
                    +1 Blank İstifadə Et
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
