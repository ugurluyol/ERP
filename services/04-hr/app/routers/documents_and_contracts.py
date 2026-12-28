from __future__ import annotations

import io
import re
from datetime import date
from decimal import Decimal
from pathlib import Path
from typing import Any, Optional
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, Request, UploadFile
from fastapi.responses import FileResponse, StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.audit import record_hr_audit
from app.config import SERVICE_DIR, config
from app.database import get_db
from app.decimal_utils import ZERO, money_str, q_money
from app.models import HrContract, HrDriverProfile, HrEmployee, HrStoredDocument
from uyol_sdk.company_context import get_requested_company_id
from uyol_sdk.excel import export_rows_to_xlsx, xlsx_response

router = APIRouter(prefix="/api/v1/hr", tags=["HR: Sənəd Arxivi (Fayllar) & Müqavilələr"])

DOCS_STORAGE_DIR = SERVICE_DIR / "storage" / "documents"
CONTRACTS_STORAGE_DIR = SERVICE_DIR / "storage" / "contracts"
DOCS_STORAGE_DIR.mkdir(parents=True, exist_ok=True)
CONTRACTS_STORAGE_DIR.mkdir(parents=True, exist_ok=True)

DOC_CATEGORIES = [
    {"key": "driver_license", "label": "Sürücülük Vəsiqəsi (CE)"},
    {"key": "adr_certificate", "label": "ADR (Təhlükəli Yük Sertifikatı)"},
    {"key": "tachograph_card", "label": "Rəqəmsal Taxoqraf Kartı"},
    {"key": "medical_certificate", "label": "Tibbi / Narkoloji Arayış"},
    {"key": "passport", "label": "Xarici Pasport"},
    {"key": "visa", "label": "Beynəlxalq Viza (Şengen / Türkiyə)"},
    {"key": "id_card", "label": "Şəxsiyyət Vəsiqəsi"},
    {"key": "training_cert", "label": "SƏTƏM / Təlim Sertifikatı"},
    {"key": "other", "label": "Digər Sənəd"},
]

CONTRACT_TYPES = [
    {"key": "employment", "label": "Əmək Müqaviləsi"},
    {"key": "material_liability", "label": "Tam Maddi Məsuliyyət Müqaviləsi (TIR / Yük)"},
    {"key": "amendment", "label": "Əlavə Saziş (Maaş / Vəzifə)"},
    {"key": "nda", "label": "Məxfilik Müqaviləsi (NDA)"},
    {"key": "service_contract", "label": "Xidmət / Podrat Müqaviləsi"},
    {"key": "termination_order", "label": "Əmək Müqaviləsinə Xitam Əmri"},
]


def _safe_filename(original: str) -> str:
    clean = re.sub(r"[^A-Za-z0-9._-]+", "_", Path(original).name).strip("_")
    return f"{uuid4().hex[:10]}_{clean or 'document.bin'}"


def _build_contract_template_text(
    *,
    contract_number: str,
    contract_type: str,
    emp: HrEmployee,
    start_date: date,
    end_date: Optional[date],
    duration_type: str,
    salary_azn: Decimal,
    probation_months: int,
) -> str:
    full_name = f"{emp.first_name} {emp.last_name} {emp.patronymic}".strip()
    type_label = next((c["label"] for c in CONTRACT_TYPES if c["key"] == contract_type), contract_type)
    dur_txt = (
        f"Müddətli ({start_date.isoformat()} — {end_date.isoformat()})"
        if duration_type == "fixed_term" and end_date
        else f"Müddətsiz (Başlanğıc: {start_date.isoformat()})"
    )
    if contract_type == "material_liability":
        return (
            f"TAM MADDİ MƏSULİYYƏT MÜQAVİLƏSİ № {contract_number}\n"
            f"Bakı şəhəri · Tarix: {start_date.isoformat()}\n\n"
            f"1. TƏRƏFLƏR:\n"
            f"İşəgötürən: «UYOL Logistics MMC» (VÖEN: 1405982311)\n"
            f"İşçi: {full_name} (FİN: {emp.fin_code or '—'}, Vəzifə: {emp.position})\n\n"
            f"2. MÜQAVİLƏNİN PREDMETİ:\n"
            f"İşçi daşınması həvalə edilmiş nəqliyyat vasitəsinin (TIR/qoşqu), yanacaq kartlarının, CMR/gömrük "
            f"sənədlərinin və müştəriyə məxsus yüklərin təhlükəsizliyi və tam qorunub saxlanması üzrə tam maddi məsuliyyət daşıyır.\n\n"
            f"3. İŞÇİNİN ÖHDƏLİKLƏRİ:\n"
            f"- Yükü plomblu və zədəsiz qəbul edib təhvil vermək, imzalı POD/CMR sənədlərini vaxtında təqdim etmək;\n"
            f"- AETR iş-istirahət rejiminə, yol hərəkəti və ADR təhlükəsizlik qaydalarına riayət etmək;\n"
            f"- Qəza, zədələnmə və ya gecikmə riski yarandıqda dərhal Dispetçer Mərkəzinə məlumat vermək.\n\n"
            f"4. İMZALAR:\n"
            f"İşəgötürən: UYOL Logistics MMC (M.Y.)          İşçi: {full_name} (İmza)"
        )
    return (
        f"{type_label.upper()} № {contract_number}\n"
        f"Bakı şəhəri · Tarix: {start_date.isoformat()}\n\n"
        f"1. TƏRƏFLƏR:\n"
        f"İşəgötürən: «UYOL Logistics MMC» (VÖEN: 1405982311)\n"
        f"İşçi: {full_name} (FİN: {emp.fin_code or '—'}, Ş/V: {emp.id_card_number or '—'}, Tel: {emp.phone})\n\n"
        f"2. VƏZİFƏ VƏ İŞ ŞƏRAİTİ:\n"
        f"- Şöbə: {emp.department}\n"
        f"- Vəzifə: {emp.position}\n"
        f"- Müqavilənin müddəti: {dur_txt}\n"
        f"- Sınaq müddəti: {probation_months} ay\n"
        f"- İş rejimi: {emp.work_schedule}\n\n"
        f"3. ƏMƏKHAQQI VƏ SOSİAL TƏMİNAT:\n"
        f"- Aylıq əsas vəzifə maaşı (Brutto): {money_str(salary_azn)} AZN\n"
        f"- İllik əsas əmək məzuniyyəti: {emp.annual_leave_balance_days} təqvim günü\n"
        f"- Vergi, DSMF, İTS və işsizlikdən sığorta tutulmaları AR qanunvericiliyinə əsasən tətbiq edilir.\n\n"
        f"4. İMZALAR:\n"
        f"İşəgötürən: UYOL Logistics MMC (M.Y.)          İşçi: {full_name} (İmza)"
    )


def _serialize_doc(d: HrStoredDocument) -> dict[str, Any]:
    today = date.today()
    days_left = (d.expiry_date - today).days if d.expiry_date else None
    doc_status = (
        "expired"
        if days_left is not None and days_left < 0
        else "expiring_soon"
        if days_left is not None and days_left <= 30
        else "valid"
    )
    return {
        "id": d.id,
        "company_id": getattr(d, "company_id", "") or "",
        "employee_id": d.employee_id,
        "employee_name": d.employee_name,
        "vehicle_plate": d.vehicle_plate,
        "doc_category": d.doc_category,
        "doc_category_label": next((c["label"] for c in DOC_CATEGORIES if c["key"] == d.doc_category), d.doc_category),
        "title": d.title,
        "document_number": d.document_number,
        "issue_date": d.issue_date.isoformat() if d.issue_date else None,
        "expiry_date": d.expiry_date.isoformat() if d.expiry_date else None,
        "days_left": days_left,
        "status": doc_status,
        "original_filename": d.original_filename,
        "content_type": d.content_type,
        "file_size_bytes": d.file_size_bytes,
        "download_url": f"/api/v1/hr/documents/{d.id}/download",
        "uploaded_by": d.uploaded_by,
        "notes": d.notes,
        "created_at": d.created_at.isoformat() if d.created_at else "",
    }


def _serialize_contract(c: HrContract) -> dict[str, Any]:
    today = date.today()
    days_left = (c.end_date - today).days if c.end_date else None
    computed_alert = (
        "expired"
        if c.status == "active" and days_left is not None and days_left < 0
        else "expiring_soon"
        if c.status == "active" and days_left is not None and days_left <= 30
        else "ok"
    )
    return {
        "id": c.id,
        "company_id": getattr(c, "company_id", "") or "",
        "contract_number": c.contract_number,
        "employee_id": c.employee_id,
        "employee_name": c.employee_name,
        "department": c.department,
        "position": c.position,
        "contract_type": c.contract_type,
        "contract_type_label": next((t["label"] for t in CONTRACT_TYPES if t["key"] == c.contract_type), c.contract_type),
        "duration_type": c.duration_type,
        "start_date": c.start_date.isoformat(),
        "end_date": c.end_date.isoformat() if c.end_date else None,
        "days_until_expiry": days_left,
        "expiry_alert": computed_alert,
        "probation_months": c.probation_months,
        "salary_azn": money_str(c.salary_azn),
        "status": c.status,
        "esign_status": c.esign_status,
        "content_text": c.content_text,
        "has_attachment": bool(c.stored_filename),
        "original_filename": c.original_filename,
        "file_size_bytes": c.file_size_bytes,
        "download_url": f"/api/v1/hr/contracts/{c.id}/download",
        "notes": c.notes,
        "created_by": c.created_by,
        "created_at": c.created_at.isoformat() if c.created_at else "",
    }


# ============================================================================
# 1. DRIVER & EMPLOYEE DOCUMENT VAULT (Fayl Saxlama, Önizləmə, Yükləmə)
# ============================================================================

@router.get("/documents/meta")
async def get_documents_meta():
    return {"doc_categories": DOC_CATEGORIES, "contract_types": CONTRACT_TYPES}


@router.get("/documents")
async def list_hr_documents(
    request: Request,
    employee_id: Optional[str] = None,
    doc_category: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(HrStoredDocument).where(HrStoredDocument.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(HrStoredDocument.company_id == req_cid)
    if employee_id:
        stmt = stmt.where(HrStoredDocument.employee_id == employee_id)
    if doc_category:
        stmt = stmt.where(HrStoredDocument.doc_category == doc_category)
    rows = (await db.execute(stmt.order_by(desc(HrStoredDocument.created_at)))).scalars().all()
    items = [_serialize_doc(r) for r in rows]
    return {
        "total": len(items),
        "expired_count": sum(1 for x in items if x["status"] == "expired"),
        "expiring_soon_count": sum(1 for x in items if x["status"] == "expiring_soon"),
        "documents": items,
    }


@router.post("/documents")
async def upload_hr_document(
    request: Request,
    employee_id: str = Form(...),
    doc_category: str = Form("driver_license"),
    title: str = Form(...),
    document_number: str = Form(""),
    issue_date: Optional[str] = Form(None),
    expiry_date: Optional[str] = Form(None),
    notes: str = Form(""),
    sync_driver_expiry: bool = Form(True),
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    """Uploads an actual PDF/image/DOCX document file to HR vault and optionally syncs expiry date to Driver Profile."""
    tid = config.default_tenant_id
    emp = (
        await db.execute(select(HrEmployee).where(HrEmployee.id == employee_id, HrEmployee.tenant_id == tid))
    ).scalar_one_or_none()
    if not emp:
        raise HTTPException(status_code=404, detail="Əməkdaş tapılmadı.")

    raw = await file.read()
    if len(raw) == 0:
        raise HTTPException(status_code=400, detail="Yüklənən fayl boşdur.")
    if len(raw) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="Fayl ölçüsü 20 MB-dan böyük ola bilməz.")

    stored_name = _safe_filename(file.filename or "document.pdf")
    dest_path = DOCS_STORAGE_DIR / stored_name
    dest_path.write_bytes(raw)

    iss_dt = date.fromisoformat(issue_date) if issue_date else None
    exp_dt = date.fromisoformat(expiry_date) if expiry_date else None

    drv = (await db.execute(select(HrDriverProfile).where(HrDriverProfile.employee_id == emp.id))).scalar_one_or_none()
    vehicle_plate = drv.assigned_vehicle_plate if drv else ""

    # Auto-sync expiry date & number to driver compliance profile when uploading a driver document!
    if drv and sync_driver_expiry and exp_dt:
        if doc_category == "driver_license":
            drv.license_expiry = exp_dt
            if document_number:
                drv.license_number = document_number
        elif doc_category == "adr_certificate":
            drv.has_adr = True
            drv.adr_expiry = exp_dt
            if document_number:
                drv.adr_certificate_no = document_number
        elif doc_category == "tachograph_card":
            drv.tachograph_expiry = exp_dt
            if document_number:
                drv.tachograph_card_no = document_number
        elif doc_category == "medical_certificate":
            drv.medical_expiry = exp_dt
        elif doc_category == "passport":
            drv.passport_expiry = exp_dt
            if document_number:
                drv.passport_no = document_number
        elif doc_category == "visa":
            drv.visa_expiry = exp_dt

    doc = HrStoredDocument(
        tenant_id=tid,
        company_id=(getattr(emp, "company_id", "") or get_requested_company_id(request) or "").strip(),
        employee_id=emp.id,
        employee_name=f"{emp.first_name} {emp.last_name}",
        vehicle_plate=vehicle_plate,
        doc_category=doc_category,
        title=title.strip(),
        document_number=document_number.strip(),
        issue_date=iss_dt,
        expiry_date=exp_dt,
        original_filename=file.filename or stored_name,
        stored_filename=stored_name,
        content_type=file.content_type or "application/octet-stream",
        file_size_bytes=len(raw),
        notes=notes.strip(),
    )
    db.add(doc)
    await record_hr_audit(
        db,
        action="UPLOAD_DOCUMENT",
        entity_type="Sürücü / Kadr Sənədi",
        entity_ref=f"{emp.employee_code}/{doc_category}",
        summary=f"{doc.employee_name} üçün sənəd yükləndi: {doc.title} ({doc.original_filename})",
        path="/api/v1/hr/documents",
    )
    await db.commit()
    await db.refresh(doc)
    return _serialize_doc(doc)


@router.get("/documents/{doc_id}/download")
async def download_hr_document(doc_id: str, inline: bool = Query(default=False), db: AsyncSession = Depends(get_db)):
    doc = (await db.execute(select(HrStoredDocument).where(HrStoredDocument.id == doc_id))).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı.")
    fpath = DOCS_STORAGE_DIR / doc.stored_filename
    if not fpath.exists():
        raise HTTPException(status_code=404, detail="Fayl arxivdə tapılmadı.")
    disp = "inline" if inline else "attachment"
    return FileResponse(
        path=str(fpath),
        media_type=doc.content_type or "application/octet-stream",
        headers={"Content-Disposition": f'{disp}; filename="{doc.original_filename}"'},
    )


@router.delete("/documents/{doc_id}")
async def delete_hr_document(doc_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    doc = (
        await db.execute(select(HrStoredDocument).where(HrStoredDocument.id == doc_id, HrStoredDocument.tenant_id == tid))
    ).scalar_one_or_none()
    if not doc:
        raise HTTPException(status_code=404, detail="Sənəd tapılmadı.")
    # Keep physical file on disk for 7 days so Recycle Bin restore recovers the file intact!
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="04-hr",
        entity_type="hr_document",
        entity_label="HR / Sürücü Sənədi",
        entity_id=doc.id,
        title=f"{doc.title} — {doc.employee_name}",
        subtitle=doc.original_filename or "",
        obj=doc,
        request=request,
        restore_mode="snapshot_with_file",
    )
    title = doc.title
    emp_name = doc.employee_name
    await db.delete(doc)
    await record_hr_audit(
        db,
        action="DELETE_DOCUMENT",
        entity_type="Sürücü / Kadr Sənədi",
        entity_ref=emp_name,
        summary=f"{emp_name} sənəd faylı Səbətə köçürüldü (7 gün): {title}",
        http_method="DELETE",
        path=f"/api/v1/hr/documents/{doc_id}",
    )
    await db.commit()
    return {"deleted": True, "in_recycle_bin": True}


# ============================================================================
# 2. CONTRACTS MODULE (Əmək Müqavilələri, Maddi Məsuliyyət, Əlavə Saziş, NDA)
# ============================================================================

class ContractCreate(BaseModel):
    employee_id: str
    contract_type: str = Field(default="employment", pattern="^(employment|material_liability|amendment|nda|service_contract|termination_order)$")
    duration_type: str = Field(default="indefinite", pattern="^(indefinite|fixed_term)$")
    start_date: date = Field(default_factory=date.today)
    end_date: Optional[date] = None
    probation_months: int = 3
    salary_azn: Optional[Decimal] = None
    status: str = Field(default="active", pattern="^(draft|active|terminated)$")
    esign_status: str = Field(default="pending", pattern="^(pending|signed_manual|asan_imza_ready|signed_esign)$")
    content_text: str = ""
    notes: str = ""


class ContractPatch(BaseModel):
    end_date: Optional[date] = None
    salary_azn: Optional[Decimal] = None
    status: Optional[str] = Field(default=None, pattern="^(draft|active|terminated)$")
    esign_status: Optional[str] = Field(default=None, pattern="^(pending|signed_manual|asan_imza_ready|signed_esign)$")
    content_text: Optional[str] = None
    notes: Optional[str] = None


@router.get("/contracts/export")
async def export_hr_contracts(db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    rows_db = (
        await db.execute(select(HrContract).where(HrContract.tenant_id == tid).order_by(desc(HrContract.start_date)))
    ).scalars().all()
    cols = [
        {"key": "contract_number", "label": "Müqavilə №"},
        {"key": "employee_name", "label": "Əməkdaş"},
        {"key": "department", "label": "Şöbə"},
        {"key": "position", "label": "Vəzifə"},
        {"key": "contract_type_label", "label": "Müqavilə Növü"},
        {"key": "start_date", "label": "Başlanğıc"},
        {"key": "end_date", "label": "Bitmə"},
        {"key": "salary_azn", "label": "Maaş (AZN)"},
        {"key": "status", "label": "Status"},
        {"key": "esign_status", "label": "İmza Statusu"},
    ]
    rows = [_serialize_contract(r) for r in rows_db]
    return xlsx_response(export_rows_to_xlsx("HR Müqavilələr Reyestri", cols, rows), "uyol_hr_muqavileler.xlsx")


@router.get("/contracts")
async def list_hr_contracts(
    request: Request,
    employee_id: Optional[str] = None,
    contract_type: Optional[str] = None,
    status: Optional[str] = None,
    db: AsyncSession = Depends(get_db),
):
    tid = config.default_tenant_id
    req_cid = get_requested_company_id(request)
    stmt = select(HrContract).where(HrContract.tenant_id == tid)
    if req_cid:
        stmt = stmt.where(HrContract.company_id == req_cid)
    if employee_id:
        stmt = stmt.where(HrContract.employee_id == employee_id)
    if contract_type:
        stmt = stmt.where(HrContract.contract_type == contract_type)
    if status:
        stmt = stmt.where(HrContract.status == status)
    rows = (await db.execute(stmt.order_by(desc(HrContract.start_date), desc(HrContract.created_at)))).scalars().all()
    items = [_serialize_contract(r) for r in rows]
    return {
        "total": len(items),
        "active_count": sum(1 for x in items if x["status"] == "active"),
        "expiring_soon_count": sum(1 for x in items if x["expiry_alert"] in ("expiring_soon", "expired")),
        "material_liability_count": sum(1 for x in items if x["contract_type"] == "material_liability" and x["status"] == "active"),
        "pending_sign_count": sum(1 for x in items if x["esign_status"] == "pending"),
        "contracts": items,
    }


@router.post("/contracts")
async def create_hr_contract(body: ContractCreate, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    emp = (
        await db.execute(select(HrEmployee).where(HrEmployee.id == body.employee_id, HrEmployee.tenant_id == tid))
    ).scalar_one_or_none()
    if not emp:
        raise HTTPException(status_code=404, detail="Əməkdaş tapılmadı.")

    prefix_map = {
        "employment": "EM",
        "material_liability": "MM",
        "amendment": "AS",
        "nda": "NDA",
        "service_contract": "XM",
        "termination_order": "XT",
    }
    c_no = f"{prefix_map.get(body.contract_type, 'HR')}-{body.start_date.strftime('%Y%m')}-{str(uuid4().int)[:4]}"
    sal = q_money(body.salary_azn) if body.salary_azn is not None else emp.base_salary_azn

    content = body.content_text.strip() or _build_contract_template_text(
        contract_number=c_no,
        contract_type=body.contract_type,
        emp=emp,
        start_date=body.start_date,
        end_date=body.end_date,
        duration_type=body.duration_type,
        salary_azn=sal,
        probation_months=body.probation_months,
    )

    c = HrContract(
        tenant_id=tid,
        company_id=(getattr(emp, "company_id", "") or get_requested_company_id(request) or "").strip(),
        contract_number=c_no,
        employee_id=emp.id,
        employee_name=f"{emp.first_name} {emp.last_name}",
        department=emp.department,
        position=emp.position,
        contract_type=body.contract_type,
        duration_type=body.duration_type,
        start_date=body.start_date,
        end_date=body.end_date,
        probation_months=body.probation_months,
        salary_azn=sal,
        status=body.status,
        esign_status=body.esign_status,
        content_text=content,
        notes=body.notes,
    )
    db.add(c)
    await record_hr_audit(
        db,
        action="CREATE_CONTRACT",
        entity_type="HR Müqavilə",
        entity_ref=c.contract_number,
        summary=f"{c.employee_name} üçün {c.contract_type} müqaviləsi yaradıldı ({c.contract_number})",
        path="/api/v1/hr/contracts",
    )
    await db.commit()
    await db.refresh(c)
    return _serialize_contract(c)


@router.post("/contracts/{contract_id}/upload")
async def upload_contract_scan(
    contract_id: str,
    file: UploadFile = File(...),
    db: AsyncSession = Depends(get_db),
):
    """Attaches a signed scanned PDF/DOCX/image file to an HR contract."""
    tid = config.default_tenant_id
    c = (
        await db.execute(select(HrContract).where(HrContract.id == contract_id, HrContract.tenant_id == tid))
    ).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Müqavilə tapılmadı.")
    raw = await file.read()
    if len(raw) == 0:
        raise HTTPException(status_code=400, detail="Fayl boşdur.")

    stored_name = _safe_filename(file.filename or f"{c.contract_number}.pdf")
    (CONTRACTS_STORAGE_DIR / stored_name).write_bytes(raw)

    c.original_filename = file.filename or stored_name
    c.stored_filename = stored_name
    c.content_type = file.content_type or "application/pdf"
    c.file_size_bytes = len(raw)
    if c.esign_status == "pending":
        c.esign_status = "signed_manual"

    await record_hr_audit(
        db,
        action="UPLOAD_CONTRACT_SCAN",
        entity_type="HR Müqavilə",
        entity_ref=c.contract_number,
        summary=f"{c.contract_number} müqaviləsinə imzalı fayl əlavə edildi: {c.original_filename}",
        path=f"/api/v1/hr/contracts/{contract_id}/upload",
    )
    await db.commit()
    return _serialize_contract(c)


@router.get("/contracts/{contract_id}/download")
async def download_hr_contract(contract_id: str, db: AsyncSession = Depends(get_db)):
    c = (await db.execute(select(HrContract).where(HrContract.id == contract_id))).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Müqavilə tapılmadı.")
    if c.stored_filename:
        fpath = CONTRACTS_STORAGE_DIR / c.stored_filename
        if fpath.exists():
            return FileResponse(
                path=str(fpath),
                media_type=c.content_type or "application/octet-stream",
                headers={"Content-Disposition": f'attachment; filename="{c.original_filename}"'},
            )
    # Fallback: serve generated UTF-8 contract text file cleanly
    txt_bytes = (c.content_text or "").encode("utf-8-sig")
    return StreamingResponse(
        io.BytesIO(txt_bytes),
        media_type="text/plain; charset=utf-8",
        headers={"Content-Disposition": f'attachment; filename="{c.contract_number}.txt"'},
    )


@router.patch("/contracts/{contract_id}")
async def update_hr_contract(contract_id: str, body: ContractPatch, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    c = (
        await db.execute(select(HrContract).where(HrContract.id == contract_id, HrContract.tenant_id == tid))
    ).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Müqavilə tapılmadı.")
    updates = body.model_dump(exclude_none=True)
    for k, v in updates.items():
        if k == "salary_azn":
            v = q_money(v)
        setattr(c, k, v)
    await record_hr_audit(
        db,
        action="UPDATE_CONTRACT",
        entity_type="HR Müqavilə",
        entity_ref=c.contract_number,
        summary=f"{c.contract_number} yeniləndi ({', '.join(updates.keys())})",
        http_method="PATCH",
        path=f"/api/v1/hr/contracts/{contract_id}",
    )
    await db.commit()
    return _serialize_contract(c)


@router.delete("/contracts/{contract_id}")
async def delete_draft_contract(contract_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    tid = config.default_tenant_id
    c = (
        await db.execute(select(HrContract).where(HrContract.id == contract_id, HrContract.tenant_id == tid))
    ).scalar_one_or_none()
    if not c:
        raise HTTPException(status_code=404, detail="Müqavilə tapılmadı.")
    if c.status != "draft":
        raise HTTPException(
            status_code=403,
            detail="Aktiv və ya xitam verilmiş müqavilə silinə bilməz! Yalnız 'Xitam Ver' (terminated) statusuna keçirin.",
        )
    c_no = c.contract_number
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="04-hr",
        entity_type="hr_contract",
        entity_label="Əmək Müqaviləsi (Qaralama)",
        entity_id=c.id,
        title=f"{c_no} — {c.employee_name}",
        subtitle=c.position_title or "",
        obj=c,
        request=request,
    )
    await db.delete(c)
    await record_hr_audit(
        db,
        action="DELETE_CONTRACT",
        entity_type="HR Müqavilə (Qaralama)",
        entity_ref=c_no,
        summary=f"Qaralama müqavilə Səbətə köçürüldü (7 gün): {c_no}",
        http_method="DELETE",
        path=f"/api/v1/hr/contracts/{contract_id}",
    )
    await db.commit()
    return {"deleted": True, "contract_number": c_no, "in_recycle_bin": True}
