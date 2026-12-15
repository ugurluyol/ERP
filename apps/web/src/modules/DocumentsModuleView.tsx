"use client";

import React, { useEffect, useState } from "react";
import {
  FileText,
  Plus,
  Printer,
  ShieldCheck,
  Sparkles,
  Copy,
  Trash2,
  Eye,
  X,
  CheckCircle2,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { StatusBadge } from "@/design-system/StatusBadge";
import { DynamicDataTable } from "@/components/data-grid/DynamicDataTable";

const AVAILABLE_PLACEHOLDERS = [
  "{{doc.number}}",
  "{{date}}",
  "{{customer.name}}",
  "{{shipment.code}}",
  "{{origin}}",
  "{{destination}}",
  "{{vehicle_plate}}",
  "{{driver_name}}",
  "{{container_no}}",
  "{{weight_kg}}",
  "{{volume_cbm}}",
  "{{cargo_description}}",
  "{{total_amount}}",
  "{{currency}}",
];

export function DocumentsModuleView() {
  const [tab, setTab] = useState<"records" | "templates" | "builder">("records");
  const [records, setRecords] = useState<any[]>([]);
  const [templates, setTemplates] = useState<any[]>([]);
  const [providers, setProviders] = useState<any[]>([]);
  const [shipments, setShipments] = useState<any[]>([]);

  // Generate Modal
  const [genTemplate, setGenTemplate] = useState<any | null>(null);
  const [selectedShipmentCode, setSelectedShipmentCode] = useState("");
  const [genVars, setGenVars] = useState<Record<string, string>>({});
  const [genCustomer, setGenCustomer] = useState("");
  const [genTitle, setGenTitle] = useState("");

  // Preview & E-Signature Modal
  const [previewDoc, setPreviewDoc] = useState<any | null>(null);
  const [esignProvider, setEsignProvider] = useState("asan_imza");
  const [signerName, setSignerName] = useState("Elşən Məmmədov");
  const [signerId, setSignerId] = useState("5AB91CD");
  const [esignNotice, setEsignNotice] = useState<string>("");

  // Custom Template Builder
  const [tplName, setTplName] = useState("");
  const [tplCategory, setTplCategory] = useState("custom");
  const [tplDesc, setTplDesc] = useState("");
  const [tplHtml, setTplHtml] = useState(
    `<div style="font-family:Poppins,sans-serif;padding:24px;border:2px solid #1E1E1E;border-radius:12px;background:#FCFCFC">\n  <div style="background:#1E1E1E;color:#F2F2F2;padding:16px;border-radius:8px;margin-bottom:16px">\n    <b style="color:#DDF32C">U</b> <b>YOL</b> — XÜSUSİ SƏNƏD ŞABLONU ({{doc.number}})\n  </div>\n  <p><b>Müştəri:</b> {{customer.name}}</p>\n  <p><b>Daşıma:</b> {{shipment.code}} ({{origin}} → {{destination}})</p>\n  <p><b>Yük:</b> {{cargo_description}} — {{weight_kg}} kq / {{volume_cbm}} CBM</p>\n  <p><b>Tarix:</b> {{date}}</p>\n</div>`
  );
  const [savingTpl, setSavingTpl] = useState(false);

  const loadAll = async () => {
    try {
      const [recs, tpls, prov] = await Promise.all([
        apiFetch<any[]>("/api/v1/documents/records"),
        apiFetch<any[]>("/api/v1/documents/templates"),
        apiFetch<{ providers: any[] }>("/api/v1/documents/esignature/providers"),
      ]);
      setRecords(recs);
      setTemplates(tpls);
      setProviders(prov.providers || []);
    } catch {
      // module might be disabled
    }
    try {
      const shps = await apiFetch<any[]>("/api/v1/tms/shipments");
      setShipments(shps);
    } catch {
      // tms might be disabled — documents module works standalone!
    }
  };

  useEffect(() => {
    loadAll();
  }, []);

  const openGenerate = (tpl: any) => {
    setGenTemplate(tpl);
    setGenTitle(`${tpl.name}`);
    setGenCustomer("");
    setSelectedShipmentCode("");
    const initVars: Record<string, string> = {};
    (tpl.variables || []).forEach((v: string) => {
      if (!["doc.number", "date"].includes(v)) initVars[v] = "";
    });
    setGenVars(initVars);
  };

  const applyShipmentAutofill = (code: string) => {
    setSelectedShipmentCode(code);
    const shp = shipments.find((s) => s.shipment_code === code);
    if (!shp) return;
    setGenCustomer(shp.customer_name);
    setGenTitle(`${genTemplate?.name} — ${shp.shipment_code}`);
    setGenVars((prev) => ({
      ...prev,
      "customer.name": shp.customer_name,
      "shipment.code": shp.shipment_code,
      origin: shp.origin,
      destination: shp.destination,
      vehicle_plate: shp.container_or_plate,
      container_no: shp.container_or_plate,
      driver_name: shp.assigned_driver,
      weight_kg: String(shp.weight_kg),
      volume_cbm: String(shp.volume_cbm),
      cargo_description: shp.cargo_description,
      total_amount: String(shp.sell_price),
      currency: shp.currency,
    }));
  };

  const handleGenerateDoc = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!genTemplate) return;
    const created = await apiFetch("/api/v1/documents/generate", {
      method: "POST",
      body: JSON.stringify({
        template_id: genTemplate.id,
        title: genTitle,
        reference_code: selectedShipmentCode,
        customer_name: genCustomer || genVars["customer.name"] || "",
        variables: genVars,
      }),
    });
    setGenTemplate(null);
    await loadAll();
    setPreviewDoc(created);
    setTab("records");
  };

  const handleSaveCustomTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!tplName.trim() || !tplHtml.trim()) return;
    setSavingTpl(true);
    try {
      await apiFetch("/api/v1/documents/templates", {
        method: "POST",
        body: JSON.stringify({
          name: tplName,
          category: tplCategory,
          description: tplDesc,
          body_html: tplHtml,
        }),
      });
      setTplName("");
      setTplDesc("");
      await loadAll();
      setTab("templates");
    } finally {
      setSavingTpl(false);
    }
  };

  const handleInitiateESign = async () => {
    if (!previewDoc) return;
    const res = await apiFetch<any>(`/api/v1/documents/records/${previewDoc.id}/esignature`, {
      method: "POST",
      body: JSON.stringify({
        provider: esignProvider,
        signer_name: signerName,
        signer_identifier: signerId,
      }),
    });
    setPreviewDoc(res.document);
    setEsignNotice(res.esign_response?.message || "E-İmza sorğusu qeydə alındı.");
    await loadAll();
  };

  const handlePrintDoc = (doc: any) => {
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.write(`<!doctype html><html><head><title>${doc.title}</title></head><body style="margin:24px">${doc.rendered_html}</body></html>`);
    win.document.close();
    win.print();
  };

  return (
    <div className="space-y-4">
      {/* Sub-navigation Chips */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {[
            { id: "records", label: `Sənəd Arxivi (${records.length})` },
            { id: "templates", label: `Şablonlar (${templates.length})` },
            { id: "builder", label: "+ Öz Şablonunu Yarat" },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => setTab(t.id as any)}
              className={`px-4 py-2 text-[12.5px] cursor-pointer ${
                tab === t.id ? "uyol-chip-active" : "uyol-chip"
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {/* E-Signature Architecture Readiness Pill */}
        <div className="px-3.5 py-2 rounded-[10px] bg-[#1E1E1E] text-[#F2F2F2] text-[11.5px] inline-flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-[#DDF32C]" />
          <span>E-İmza Qatı Hazırdır: ASAN İmza · SİMA · DocuSign</span>
        </div>
      </div>

      {/* TAB 1: Saved Documents Archive */}
      {tab === "records" && (
        <DynamicDataTable
          entityType="documents_records"
          title="Yadda Saxlanılmış Sənədlər Arxivi"
          subtitle="Bütün yaradılan CMR, BoL, AWB, Faktura, Müqavilə və xüsusi sənədlər"
          data={records}
          exportPath="/api/v1/documents/records/export"
          templatePath="/api/v1/documents/records/template"
          importPath="/api/v1/documents/records/import"
          customFieldPatchPrefix="/api/v1/documents/records"
          onRefresh={loadAll}
          onAddClick={() => setTab("templates")}
          addButtonLabel="Şablondan sənəd yaradın"
          builtinColumns={[
            { key: "doc_number", label: "Sənəd №", render: (r) => <span className="font-semibold">{r.doc_number}</span> },
            { key: "title", label: "Başlıq" },
            { key: "doc_type", label: "Növ", render: (r) => <span className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[11px] font-medium">{r.doc_type}</span> },
            { key: "reference_code", label: "Əlaqəli kod" },
            { key: "customer_name", label: "Müştəri" },
            { key: "status", label: "Status", render: (r) => <StatusBadge value={r.status} /> },
            { key: "esign_status", label: "E-İmza", render: (r) => <StatusBadge value={r.esign_status} /> },
            { key: "created_by", label: "Yaradan" },
          ]}
          renderRowActions={(row) => (
            <div className="inline-flex items-center gap-1.5">
              <button
                onClick={() => {
                  setEsignNotice("");
                  setPreviewDoc(row);
                }}
                className="uyol-btn-primary px-2.5 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
              >
                <Eye className="w-3 h-3" /> Açın
              </button>
              <button
                onClick={() => handlePrintDoc(row)}
                className="uyol-btn-secondary px-2 py-1 text-[11px] inline-flex items-center gap-1 cursor-pointer"
                title="Çap / PDF"
              >
                <Printer className="w-3 h-3" />
              </button>
            </div>
          )}
        />
      )}

      {/* TAB 2: Built-in + Custom Templates Gallery */}
      {tab === "templates" && (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {templates.map((tpl) => (
            <div key={tpl.id} className="uyol-card p-5 flex flex-col justify-between gap-4">
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <span className="px-2.5 py-0.5 rounded-full text-[11px] font-semibold bg-[#1E1E1E] text-[#DDF32C]">
                    {tpl.code}
                  </span>
                  <span className="text-[11px] text-[#3A3A3A]">
                    {tpl.is_system ? "Standart Şablon" : "İstifadəçi Şablonu"} · v{tpl.version}
                  </span>
                </div>
                <h4 className="text-[15px] font-semibold text-[#333333]">{tpl.name}</h4>
                <p className="text-[12px] text-[#3A3A3A] mt-1">{tpl.description || "Fərdi sənəd şablonu"}</p>
                <div className="flex flex-wrap gap-1 mt-3">
                  {(tpl.variables || []).slice(0, 6).map((v: string) => (
                    <span key={v} className="px-2 py-0.5 rounded bg-[#F2F2F7] text-[10px] text-[#333333]">
                      {`{{${v}}}`}
                    </span>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 pt-2 border-t border-[#E6E6E6]">
                <button
                  onClick={() => openGenerate(tpl)}
                  className="uyol-btn-primary flex-1 py-2 text-[12px] cursor-pointer"
                >
                  Sənəd yaradın
                </button>
                <button
                  onClick={() => {
                    setTplName(`${tpl.name} (Kopya)`);
                    setTplCategory("custom");
                    setTplDesc(tpl.description);
                    setTplHtml(tpl.body_html);
                    setTab("builder");
                  }}
                  className="uyol-btn-secondary p-2 cursor-pointer"
                  title="Kopyalayıb öz şablonunu düzəlt"
                >
                  <Copy className="w-4 h-4" />
                </button>
                {!tpl.is_system && (
                  <button
                    onClick={async () => {
                      await apiFetch(`/api/v1/documents/templates/${tpl.id}`, { method: "DELETE" });
                      loadAll();
                    }}
                    className="p-2 rounded-[10px] border border-[#E6E6E6] text-red-600 hover:bg-red-50 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      {/* TAB 3: Custom Template Builder */}
      {tab === "builder" && (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
          <form onSubmit={handleSaveCustomTemplate} className="uyol-card p-5 space-y-3.5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-5 h-5 text-[#1E1E1E]" />
              <h4 className="text-[16px] font-semibold text-[#333333]">İstifadəçi Sənəd Şablonu Yaradıcısı</h4>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                value={tplName}
                onChange={(e) => setTplName(e.target.value)}
                placeholder="Şablonun adı (məs: Təhvil-Təslim Aktı)"
                className="uyol-input px-3 py-2.5 text-[12.5px]"
                required
              />
              <select
                value={tplCategory}
                onChange={(e) => setTplCategory(e.target.value)}
                className="uyol-input px-3 py-2.5 text-[12.5px]"
              >
                <option value="custom">Xüsusi Şablon</option>
                <option value="shipping">Daşıma Sənədi</option>
                <option value="customs">Gömrük Sənədi</option>
                <option value="finance">Maliyyə Sənədi</option>
                <option value="contract">Müqavilə</option>
              </select>
            </div>
            <input
              value={tplDesc}
              onChange={(e) => setTplDesc(e.target.value)}
              placeholder="Qısa təsvir..."
              className="uyol-input w-full px-3 py-2.5 text-[12.5px]"
            />

            <div>
              <div className="text-[11.5px] font-medium text-[#3A3A3A] mb-1.5">
                Dəyişən əlavə etmək üçün klikləyin (Avtomatik daşıma məlumatları ilə dolur):
              </div>
              <div className="flex flex-wrap gap-1.5">
                {AVAILABLE_PLACEHOLDERS.map((ph) => (
                  <button
                    key={ph}
                    type="button"
                    onClick={() => setTplHtml((prev) => `${prev} ${ph}`)}
                    className="px-2 py-1 rounded-md text-[11px] bg-[#F2F2F7] hover:bg-[#DDF32C] text-[#1E1E1E] border border-[#E6E6E6] cursor-pointer"
                  >
                    {ph}
                  </button>
                ))}
              </div>
            </div>

            <textarea
              value={tplHtml}
              onChange={(e) => setTplHtml(e.target.value)}
              rows={11}
              className="uyol-input w-full p-3 text-[12px] font-mono"
            />

            <button
              type="submit"
              disabled={savingTpl}
              className="uyol-btn-primary px-5 py-2.5 text-[13px] cursor-pointer"
            >
              {savingTpl ? "Yadda saxlanılır..." : "Şablonu yadda saxlayın"}
            </button>
          </form>

          <div className="uyol-card p-5 space-y-3">
            <div className="text-[14px] font-semibold text-[#333333]">Canlı Şablon Önizləməsi</div>
            <div
              className="p-4 rounded-[10px] bg-[#F2F2F7] border border-[#E6E6E6] min-h-[380px] overflow-auto"
              dangerouslySetInnerHTML={{ __html: tplHtml }}
            />
          </div>
        </div>
      )}

      {/* Generate Document Modal */}
      {genTemplate && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <form
            onSubmit={handleGenerateDoc}
            className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-lg max-h-[88vh] flex flex-col overflow-hidden"
          >
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <h4 className="text-[15px] font-semibold">Şablondan Sənəd Yarat: {genTemplate.code}</h4>
              <button type="button" onClick={() => setGenTemplate(null)} className="cursor-pointer">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="p-5 overflow-y-auto space-y-3">
              {shipments.length > 0 && (
                <div>
                  <label className="block text-[11.5px] font-medium text-[#3A3A3A] mb-1">
                    Daşıma seçin (sahələri avtomatik doldurur)
                  </label>
                  <select
                    value={selectedShipmentCode}
                    onChange={(e) => applyShipmentAutofill(e.target.value)}
                    className="uyol-input w-full px-3 py-2 text-[12.5px]"
                  >
                    <option value="">Əllə doldurun və ya daşıma seçin...</option>
                    {shipments.map((s) => (
                      <option key={s.id} value={s.shipment_code}>
                        {s.shipment_code} — {s.customer_name} ({s.origin} → {s.destination})
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <div>
                <label className="block text-[11.5px] font-medium text-[#3A3A3A] mb-1">Sənəd başlığı</label>
                <input
                  value={genTitle}
                  onChange={(e) => setGenTitle(e.target.value)}
                  className="uyol-input w-full px-3 py-2 text-[12.5px]"
                  required
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {Object.keys(genVars).map((k) => (
                  <div key={k}>
                    <label className="block text-[11px] text-[#3A3A3A] mb-1">{k}</label>
                    <input
                      value={genVars[k] || ""}
                      onChange={(e) => setGenVars((p) => ({ ...p, [k]: e.target.value }))}
                      className="uyol-input w-full px-3 py-2 text-[12px]"
                    />
                  </div>
                ))}
              </div>

              <button type="submit" className="uyol-btn-primary w-full py-2.5 text-[13px] cursor-pointer mt-2">
                Sənədi yaradın və yadda saxlayın
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Document Preview + E-Signature Ready Modal */}
      {previewDoc && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-[#FCFCFC] rounded-[14px] border border-[#E6E6E6] w-full max-w-4xl max-h-[92vh] flex flex-col overflow-hidden">
            <div className="px-5 py-4 bg-[#1E1E1E] text-[#F2F2F2] flex items-center justify-between">
              <div>
                <div className="text-[11px] text-[#DDF32C]">{previewDoc.doc_number} · {previewDoc.doc_type}</div>
                <h4 className="text-[15px] font-semibold">{previewDoc.title}</h4>
              </div>
              <div className="flex items-center gap-2">
                <button
                  onClick={() => handlePrintDoc(previewDoc)}
                  className="uyol-btn-primary px-3 py-1.5 text-[12px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Printer className="w-3.5 h-3.5" /> Çap / PDF
                </button>
                <button onClick={() => setPreviewDoc(null)} className="p-1 cursor-pointer">
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <div className="p-5 overflow-y-auto grid grid-cols-1 lg:grid-cols-12 gap-5">
              <div
                className="lg:col-span-8 p-4 rounded-[12px] bg-[#F2F2F7] border border-[#E6E6E6]"
                dangerouslySetInnerHTML={{ __html: previewDoc.rendered_html }}
              />

              {/* E-Signature Integration-Ready Sidebar */}
              <div className="lg:col-span-4 space-y-3">
                <div className="p-4 rounded-[12px] bg-[#F2F2F7] border border-[#E6E6E6] space-y-3">
                  <div className="flex items-center justify-between">
                    <span className="text-[13px] font-semibold text-[#333333] inline-flex items-center gap-1.5">
                      <ShieldCheck className="w-4 h-4" /> E-İmza İnteqrasiyası
                    </span>
                    <StatusBadge value={previewDoc.esign_status} />
                  </div>
                  <p className="text-[11.5px] text-[#3A3A3A]">
                    E-İmza provayder interfeysi hazırdır. API açarları qoşulduqda bu sənəd birbaşa imzaya göndəriləcək.
                  </p>

                  <select
                    value={esignProvider}
                    onChange={(e) => setEsignProvider(e.target.value)}
                    className="uyol-input w-full px-3 py-2 text-[12px] bg-white border border-[#E6E6E6]"
                  >
                    {providers.map((p) => (
                      <option key={p.code} value={p.code}>
                        {p.name} (İnteqrasiya hazırdır)
                      </option>
                    ))}
                  </select>
                  <input
                    value={signerName}
                    onChange={(e) => setSignerName(e.target.value)}
                    placeholder="İmzalayan şəxs"
                    className="uyol-input w-full px-3 py-2 text-[12px] bg-white border border-[#E6E6E6]"
                  />
                  <input
                    value={signerId}
                    onChange={(e) => setSignerId(e.target.value)}
                    placeholder="FİN kod / Mobil / E-poçt"
                    className="uyol-input w-full px-3 py-2 text-[12px] bg-white border border-[#E6E6E6]"
                  />

                  <button
                    onClick={handleInitiateESign}
                    className="uyol-btn-dark w-full py-2 text-[12px] cursor-pointer"
                  >
                    E-İmza sorğusunu qeydə alın (Test)
                  </button>

                  {esignNotice && (
                    <div className="p-2.5 rounded-[8px] bg-[#FFF1D6] text-[#8A4B08] text-[11px] flex items-start gap-1.5">
                      <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{esignNotice}</span>
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
