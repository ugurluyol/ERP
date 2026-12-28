from __future__ import annotations

from typing import Any, Optional

import httpx
from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.database import get_db
from app.models import LogisticsDriver, Vehicle
from app.routers.core import get_merged_columns, get_settings_row
from uyol_sdk.excel import export_rows_to_xlsx, parse_spreadsheet_bytes, xlsx_response

router = APIRouter(prefix="/api/v1/logistics/vehicles", tags=["Logistics: Vehicles (TIR Parkı)"])

VEHICLE_COLUMNS = [
    {"key": "plate_number", "label": "Dövlət nömrəsi"},
    {"key": "vehicle_type", "label": "Nəqliyyat növü"},
    {"key": "brand", "label": "Marka"},
    {"key": "model", "label": "Model"},
    {"key": "year", "label": "İl"},
    {"key": "max_volume_cbm", "label": "Yük həcmi (m³ / CBM)"},
    {"key": "max_weight_kg", "label": "Maks. çəki (kq)"},
    {"key": "driver_full_name", "label": "Sürücü (Ad Soyad)"},
    {"key": "driver_phone", "label": "Sürücü mobil"},
    {"key": "status", "label": "Status"},
    {"key": "current_location", "label": "Cari yer"},
    {"key": "next_service_date", "label": "Texniki baxış"},
    {"key": "insurance_expiry", "label": "Sığorta bitmə"},
    {"key": "permit_expiry", "label": "DOZVOL / İcazə"},
]

# Simulated HR Driver pool shown ONLY when hr_service_enabled=True
MOCK_HR_DRIVERS = [
    {"id": "HR-DRV-01", "first_name": "Kamran", "last_name": "Həsənov", "phone": "+994 50 311 45 20"},
    {"id": "HR-DRV-02", "first_name": "Rəvan", "last_name": "Quliyev", "phone": "+994 55 480 12 90"},
    {"id": "HR-DRV-03", "first_name": "Fərid", "last_name": "Məmmədli", "phone": "+994 70 212 99 04"},
    {"id": "HR-DRV-04", "first_name": "Elvin", "last_name": "Sadıqov", "phone": "+994 51 605 22 11"},
    {"id": "HR-DRV-05", "first_name": "Teymur", "last_name": "Vəliyev", "phone": "+994 50 908 11 42"},
]


class VehicleCreate(BaseModel):
    plate_number: str = Field(..., min_length=2)
    vehicle_type: str = "TIR"
    brand: str = Field(..., min_length=1)
    model: str = Field(..., min_length=1)
    year: int = 2024
    max_volume_cbm: float = 90.0
    max_weight_kg: float = 22000.0
    local_driver_id: str = ""
    hr_driver_id: str = ""
    driver_first_name: str = ""
    driver_last_name: str = ""
    driver_phone: str = ""
    status: str = "available"
    current_location: str = "Bakı Əsas Park"
    next_service_date: str = "2027-03-01"
    insurance_expiry: str = "2027-08-01"
    permit_expiry: str = "2027-05-01"
    fuel_l_per_100km: float = 29.0
    notes: str = ""
    custom_fields: dict[str, Any] = Field(default_factory=dict)


class VehicleUpdate(BaseModel):
    plate_number: Optional[str] = None
    vehicle_type: Optional[str] = None
    brand: Optional[str] = None
    model: Optional[str] = None
    year: Optional[int] = None
    max_volume_cbm: Optional[float] = None
    max_weight_kg: Optional[float] = None
    local_driver_id: Optional[str] = None
    hr_driver_id: Optional[str] = None
    driver_first_name: Optional[str] = None
    driver_last_name: Optional[str] = None
    driver_phone: Optional[str] = None
    status: Optional[str] = None
    current_location: Optional[str] = None
    next_service_date: Optional[str] = None
    insurance_expiry: Optional[str] = None
    permit_expiry: Optional[str] = None
    notes: Optional[str] = None
    custom_fields: Optional[dict[str, Any]] = None


class CustomFieldsPatch(BaseModel):
    custom_fields: dict[str, Any]


def _serialize(v: Vehicle) -> dict:
    full_name = f"{v.driver_first_name} {v.driver_last_name}".strip()
    return {
        "id": v.id,
        "plate_number": v.plate_number,
        "vehicle_type": v.vehicle_type,
        "brand": v.brand,
        "model": v.model,
        "year": v.year,
        "max_volume_cbm": v.max_volume_cbm,
        "max_weight_kg": v.max_weight_kg,
        "local_driver_id": v.local_driver_id,
        "hr_driver_id": v.hr_driver_id,
        "driver_first_name": v.driver_first_name,
        "driver_last_name": v.driver_last_name,
        "driver_full_name": full_name or "Təyin edilməyib",
        "driver_phone": v.driver_phone,
        "status": v.status,
        "current_location": v.current_location,
        "next_service_date": v.next_service_date,
        "insurance_expiry": v.insurance_expiry,
        "permit_expiry": v.permit_expiry,
        "fuel_l_per_100km": v.fuel_l_per_100km,
        "notes": v.notes,
        "custom_fields": v.custom_fields or {},
    }


async def _fetch_live_hr_drivers() -> list[dict[str, Any]]:
    try:
        async with httpx.AsyncClient(timeout=2.5) as client:
            r = await client.get(f"{config.hr_service_url}/api/v1/hr/drivers")
            if r.status_code == 200:
                drvs = r.json().get("drivers") or []
                if drvs:
                    return [
                        {
                            "id": d["id"],
                            "first_name": d["first_name"],
                            "last_name": d["last_name"],
                            "phone": d["phone"],
                        }
                        for d in drvs
                    ]
    except Exception:
        pass
    return MOCK_HR_DRIVERS


@router.get("/hr-drivers")
async def list_hr_drivers_if_enabled(db: AsyncSession = Depends(get_db)):
    s = await get_settings_row(db)
    drivers = await _fetch_live_hr_drivers() if s.hr_service_enabled else []
    return {
        "hr_service_enabled": s.hr_service_enabled,
        "drivers": drivers,
    }


@router.get("")
async def list_vehicles(db: AsyncSession = Depends(get_db)):
    rows = (
        await db.execute(
            select(Vehicle).where(Vehicle.tenant_id == config.default_tenant_id).order_by(Vehicle.created_at.desc())
        )
    ).scalars().all()
    return [_serialize(v) for v in rows]


@router.post("")
async def create_vehicle(body: VehicleCreate, db: AsyncSession = Depends(get_db)):
    data = body.model_dump()
    if data.get("local_driver_id"):
        ld = (await db.execute(select(LogisticsDriver).where(LogisticsDriver.id == data["local_driver_id"]))).scalar_one_or_none()
        if ld:
            data["driver_first_name"] = ld.first_name
            data["driver_last_name"] = ld.last_name
            data["driver_phone"] = ld.phone
    elif data.get("hr_driver_id"):
        pool = await _fetch_live_hr_drivers()
        hr = next((d for d in pool if d["id"] == data["hr_driver_id"]), None)
        if hr:
            data["driver_first_name"] = hr["first_name"]
            data["driver_last_name"] = hr["last_name"]
            data["driver_phone"] = hr["phone"]
    v = Vehicle(tenant_id=config.default_tenant_id, **data)
    db.add(v)
    await db.commit()
    await db.refresh(v)
    return _serialize(v)


@router.patch("/{vehicle_id}")
async def update_vehicle(vehicle_id: str, body: VehicleUpdate, db: AsyncSession = Depends(get_db)):
    v = (
        await db.execute(select(Vehicle).where(Vehicle.id == vehicle_id, Vehicle.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if not v:
        raise HTTPException(status_code=404, detail="Nəqliyyat vasitəsi tapılmadı")
    updates = body.model_dump(exclude_none=True)
    if updates.get("local_driver_id"):
        ld = (await db.execute(select(LogisticsDriver).where(LogisticsDriver.id == updates["local_driver_id"]))).scalar_one_or_none()
        if ld:
            updates["driver_first_name"] = ld.first_name
            updates["driver_last_name"] = ld.last_name
            updates["driver_phone"] = ld.phone
    elif updates.get("hr_driver_id"):
        hr = next((d for d in MOCK_HR_DRIVERS if d["id"] == updates["hr_driver_id"]), None)
        if hr:
            updates["driver_first_name"] = hr["first_name"]
            updates["driver_last_name"] = hr["last_name"]
            updates["driver_phone"] = hr["phone"]
    for k, val in updates.items():
        if k == "custom_fields":
            v.custom_fields = {**(v.custom_fields or {}), **val}
        else:
            setattr(v, k, val)
    await db.commit()
    await db.refresh(v)
    return _serialize(v)


@router.delete("/{vehicle_id}")
async def delete_vehicle(vehicle_id: str, request: Request, db: AsyncSession = Depends(get_db)):
    v = (
        await db.execute(select(Vehicle).where(Vehicle.id == vehicle_id, Vehicle.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if not v:
        raise HTTPException(status_code=404, detail="Nəqliyyat vasitəsi tapılmadı")
    from uyol_sdk.recycle_bin import archive_to_recycle_bin
    await archive_to_recycle_bin(
        service_code="16-update",
        entity_type="update_vehicle",
        entity_label="Nəqliyyat Vasitəsi (Update)",
        entity_id=v.id,
        title=f"{v.plate_number} — {v.brand} {v.model}".strip(),
        subtitle=v.vehicle_type or "",
        obj=v,
        request=request,
    )
    await db.delete(v)
    await db.commit()
    return {"deleted": True, "in_recycle_bin": True}


@router.patch("/{vehicle_id}/custom-fields")
async def patch_vehicle_custom(vehicle_id: str, body: CustomFieldsPatch, db: AsyncSession = Depends(get_db)):
    v = (
        await db.execute(select(Vehicle).where(Vehicle.id == vehicle_id, Vehicle.tenant_id == config.default_tenant_id))
    ).scalar_one_or_none()
    if not v:
        raise HTTPException(status_code=404, detail="Nəqliyyat vasitəsi tapılmadı")
    v.custom_fields = {**(v.custom_fields or {}), **body.custom_fields}
    await db.commit()
    return _serialize(v)


@router.get("/export")
async def export_vehicles(db: AsyncSession = Depends(get_db)):
    rows = (await db.execute(select(Vehicle).where(Vehicle.tenant_id == config.default_tenant_id))).scalars().all()
    cols = await get_merged_columns(db, "logistics_vehicles", VEHICLE_COLUMNS)
    return xlsx_response(export_rows_to_xlsx("Nəqliyyat Vasitələri", cols, [_serialize(r) for r in rows]), "uyol_vehicles.xlsx")


@router.get("/template")
async def template_vehicles(db: AsyncSession = Depends(get_db)):
    cols = await get_merged_columns(db, "logistics_vehicles", VEHICLE_COLUMNS)
    sample = [{"plate_number": "90-UY-999", "vehicle_type": "TIR", "brand": "Mercedes-Benz", "model": "Actros 1845", "year": 2024, "max_volume_cbm": 90, "max_weight_kg": 22000, "driver_full_name": "Nurlan Əliyev", "driver_phone": "+994501234567", "status": "available", "current_location": "Bakı Park", "next_service_date": "2027-03-01", "insurance_expiry": "2027-08-01", "permit_expiry": "2027-05-01", "custom_fields": {}}]
    return xlsx_response(export_rows_to_xlsx("Nəqliyyat Şablonu", cols, sample), "uyol_vehicles_template.xlsx")


@router.post("/import")
async def import_vehicles(file: UploadFile = File(...), db: AsyncSession = Depends(get_db)):
    raw = await file.read()
    cols = await get_merged_columns(db, "logistics_vehicles", VEHICLE_COLUMNS)
    records, errors = parse_spreadsheet_bytes(raw, file.filename or "vehicles.xlsx", cols)
    imported = 0
    for idx, rec in enumerate(records):
        plate = str(rec.get("plate_number") or "").strip()
        if not plate:
            errors.append({"row": idx + 2, "message": "Dövlət nömrəsi boşdur"})
            continue
        full = str(rec.get("driver_full_name") or "").strip()
        parts = full.split(" ", 1) if full else ["", ""]
        db.add(
            Vehicle(
                tenant_id=config.default_tenant_id,
                plate_number=plate,
                vehicle_type=str(rec.get("vehicle_type") or "TIR"),
                brand=str(rec.get("brand") or "Mercedes-Benz"),
                model=str(rec.get("model") or "Actros"),
                year=int(float(rec.get("year") or 2024)),
                max_volume_cbm=float(rec.get("max_volume_cbm") or 90),
                max_weight_kg=float(rec.get("max_weight_kg") or 22000),
                driver_first_name=parts[0],
                driver_last_name=parts[1] if len(parts) > 1 else "",
                driver_phone=str(rec.get("driver_phone") or ""),
                status=str(rec.get("status") or "available"),
                current_location=str(rec.get("current_location") or "Bakı"),
                next_service_date=str(rec.get("next_service_date") or "2027-03-01"),
                insurance_expiry=str(rec.get("insurance_expiry") or "2027-08-01"),
                permit_expiry=str(rec.get("permit_expiry") or "2027-05-01"),
                custom_fields=rec.get("custom_fields") or {},
            )
        )
        imported += 1
    await db.commit()
    return {"imported": imported, "errors": errors}
