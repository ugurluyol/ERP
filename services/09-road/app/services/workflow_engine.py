from __future__ import annotations

from datetime import date, datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote


# 9-stage situational trip workflow (purely operational logistics — finance/legal stay in their own services)
STAGES: list[dict[str, Any]] = [
    {"index": 0, "name": "Sifariş qəbul edildi", "short": "Sifariş", "hint": "Müştəri sorğusu, marşrut və yük təsdiqləndi"},
    {"index": 1, "name": "Maşın təyin edildi", "short": "Maşın", "hint": "Dartıcı, qoşqu və sürücü sənəd yoxlaması ilə seçildi"},
    {"index": 2, "name": "Şərtlər razılaşdırıldı", "short": "Şərtlər", "hint": "Yükləmə tarixi, vaxt pəncərəsi və təhvil şərtləri"},
    {"index": 3, "name": "Reys sənədləşməsi", "short": "Sənədlər", "hint": "CMR, icazə blankı (Dozvol), TIR Carnet, Platon"},
    {"index": 4, "name": "Yükləndi, yola çıxdı", "short": "Yükləndi", "hint": "Yükləmə odometri + foto, CMR 1–23, plomb"},
    {"index": 5, "name": "Marşrut boyu", "short": "Yolda", "hint": "Sərhədlər, gömrük möhürləri, aralıq dayanacaqlar"},
    {"index": 6, "name": "Boşaldı, təhvil verildi", "short": "Boşaldı", "hint": "Boşaltma odometri + foto, CMR 24-cü xana (POD)"},
    {"index": 7, "name": "Sənəd təhvil-təslimi", "short": "Təhvil", "hint": "Orijinal CMR və TIR Carnet ofisə təhvil verildi"},
    {"index": 8, "name": "Reys bağlandı", "short": "Bağlandı", "hint": "Yekun yoxlama tamamlandı, reys arxivləndi"},
]

TIR_STATUSES: dict[str, tuple[str, str]] = {
    "anbar": ("Anbarda", "neutral"),
    "sur": ("Sürücüdə", "accent"),
    "reys": ("Reysdə", "ok"),
    "qay": ("Ofisə qaytarılıb", "warn"),
    "done": ("ABADA-ya təhvil verilib", "ok"),
    "itib": ("İtib — ABADA!", "danger"),
}


def today_iso() -> str:
    return date.today().isoformat()


def parse_iso_date(val: str | None) -> date | None:
    if not val:
        return None
    try:
        return date.fromisoformat(str(val).strip()[:10])
    except ValueError:
        return None


def days_until(date_str: str | None, ref: date | None = None) -> int | None:
    d = parse_iso_date(date_str)
    if not d:
        return None
    base = ref or date.today()
    return (d - base).days


def default_stages(completed_count: int = 1, start_date: str | None = None) -> list[dict[str, Any]]:
    base_dt = parse_iso_date(start_date) or date.today()
    out: list[dict[str, Any]] = []
    for st in STAGES:
        idx = st["index"]
        done = idx < completed_count
        out.append(
            {
                "index": idx,
                "done": done,
                "date": (base_dt + timedelta(days=idx)).isoformat() if done else "",
                "time": "10:00" if done else "",
                "place": "",
                "note": "",
            }
        )
    return out


def compute_stage_index(stages: list[dict[str, Any]] | None) -> int:
    """Return index of first incomplete stage (0..8), or 9 when all 9 stages are done."""
    if not stages:
        return 0
    for i in range(len(STAGES)):
        item = stages[i] if i < len(stages) else {}
        if not item.get("done"):
            return i
    return len(STAGES)


def default_checkpoints_for_route(
    origin: str,
    destination: str,
    scope: str,
    borders: list[str] | None = None,
) -> list[dict[str, Any]]:
    cps: list[dict[str, Any]] = []
    if borders:
        for i, b in enumerate(borders):
            cps.append(
                {
                    "id": f"cp-border-{i+1}",
                    "name": b,
                    "kind": "border",
                    "done": False,
                    "date": "",
                    "time": "",
                    "note": "",
                    "cmr_stamp": False,
                    "cmr_no_stamp": False,
                }
            )
    elif scope == "int":
        cps.append(
            {
                "id": "cp-border-1",
                "name": f"Çıxış gömrüyü ({origin.split('(')[0].strip()})",
                "kind": "customs",
                "done": False,
                "date": "",
                "time": "",
                "note": "",
                "cmr_stamp": False,
                "cmr_no_stamp": False,
            }
        )
        cps.append(
            {
                "id": "cp-border-2",
                "name": f"Daxilolma sərhədi / Gömrük ({destination.split('(')[0].strip()})",
                "kind": "border",
                "done": False,
                "date": "",
                "time": "",
                "note": "",
                "cmr_stamp": False,
                "cmr_no_stamp": False,
            }
        )
    else:
        cps.append(
            {
                "id": "cp-mid-1",
                "name": "Yolda nəzarət nöqtəsi",
                "kind": "stop",
                "done": False,
                "date": "",
                "time": "",
                "note": "",
                "cmr_stamp": False,
                "cmr_no_stamp": False,
            }
        )
    return cps


def build_stage_tasks(trip: dict[str, Any], stage_idx: int) -> list[dict[str, Any]]:
    """
    Situational task checklist for a given stage of a trip.
    Adapts dynamically to: domestic vs international, own vs external truck,
    groupage intermediate stops, CMR photo checkpoints, odometer, TIR Carnet, and return load.
    """
    docs = trip.get("docs") or {}
    odo = trip.get("odometer") or {}
    stops = trip.get("stops") or []
    cps = trip.get("checkpoints") or []
    is_int = trip.get("scope") == "int"
    is_own = trip.get("ownership_kind") in ("oz", "ortaq")
    tasks: list[dict[str, Any]] = []

    def _doc_done(key: str) -> bool:
        d = docs.get(key)
        return bool(isinstance(d, dict) and d.get("got"))

    if stage_idx == 0:
        tasks.append(
            {
                "id": "req",
                "kind": "doc",
                "doc_key": "req",
                "title": "Müştəri sorğusu və yükləmə ünvanı təsdiqləndi",
                "hint": f"{trip.get('client_name', '')} · {trip.get('origin', '')} → {trip.get('destination', '')}",
                "done": _doc_done("req") or bool(trip.get("client_name") and trip.get("origin")),
                "required": True,
            }
        )
        tasks.append(
            {
                "id": "cargo_spec",
                "kind": "info",
                "title": "Yük parametrləri dəqiqləşdirildi",
                "hint": f"{trip.get('cargo_name', '')} · {trip.get('cargo_kg', 0)} kq · {trip.get('cargo_type', 'FTL')}",
                "done": bool(trip.get("cargo_name") and (trip.get("cargo_kg") or 0) > 0),
                "required": True,
            }
        )

    elif stage_idx == 1:
        tasks.append(
            {
                "id": "assign_truck",
                "kind": "vehicle",
                "title": "Dartıcı maşın və qoşqu təyin edildi",
                "hint": f"{trip.get('truck_plate') or 'Seçilməyib'} / {trip.get('trailer_plate') or 'Qoşqu yoxdur'}",
                "done": bool(trip.get("truck_plate")),
                "required": True,
            }
        )
        tasks.append(
            {
                "id": "assign_driver",
                "kind": "driver",
                "title": "Sürücü təyin edildi və əlaqə yoxlanıldı",
                "hint": trip.get("driver_name") or "Sürücü seçilməyib",
                "done": bool(trip.get("driver_name")),
                "required": True,
            }
        )

    elif stage_idx == 2:
        tasks.append(
            {
                "id": "load_date",
                "kind": "info",
                "title": "Yükləmə tarixi və vaxt pəncərəsi təsdiqləndi",
                "hint": trip.get("load_date") or "Tarix qeyd edilməyib",
                "done": bool(trip.get("load_date")),
                "required": True,
            }
        )
        tasks.append(
            {
                "id": "dispatch_confirm",
                "kind": "doc",
                "doc_key": "zay",
                "title": "Daşıma sifarişi (Zayavka) təsdiqləndi",
                "hint": "Yükləmə/boşaltma ünvanları, əlaqə şəxsləri və vaxt şərtləri",
                "done": _doc_done("zay"),
                "required": False,
            }
        )

    elif stage_idx == 3:
        if is_int:
            tasks.append(
                {
                    "id": "permit_dozvol",
                    "kind": "doc",
                    "doc_key": "dozvol",
                    "title": "İcazə blankı (Dozvol) maşında hazırdır",
                    "hint": "Beynəlxalq marşrut üçün tranzit / ikitərəfli icazə blankı",
                    "done": _doc_done("dozvol"),
                    "required": True,
                }
            )
            tasks.append(
                {
                    "id": "tir_attach",
                    "kind": "tir",
                    "title": "TIR Carnet reysə bağlandı",
                    "hint": f"Carnet №: {trip.get('tir_carnet_no')}" if trip.get("tir_carnet_no") else "Beynəlxalq reysdə TIR Carnet tələb olunursa bağlayın",
                    "done": bool(trip.get("tir_carnet_no")) or _doc_done("tir_skip"),
                    "required": False,
                }
            )
            if "RU" in (trip.get("destination", "") + trip.get("via_route", "")).upper() or "MOSKVA" in trip.get("destination", "").upper():
                tasks.append(
                    {
                        "id": "platon",
                        "kind": "doc",
                        "doc_key": "platon",
                        "title": "Platon (Rusiya yol sistemi) aktivdir",
                        "hint": "Rusiya ərazisindən keçən yük maşınları üçün məcburidir",
                        "done": _doc_done("platon"),
                        "required": True,
                    }
                )
        tasks.append(
            {
                "id": "loading_docs",
                "kind": "doc",
                "doc_key": "pl",
                "title": "Packing List / Yükləmə təlimatı sürücüyə göndərildi",
                "hint": "Yükün yer sayı, çəkisi və yükləmə ünvanı",
                "done": _doc_done("pl"),
                "required": True,
            }
        )

    elif stage_idx == 4:
        if is_own:
            tasks.append(
                {
                    "id": "odo_ld",
                    "kind": "odometer",
                    "side": "loading",
                    "title": "Yükləmə anında odometr (km) qeydə alındı",
                    "hint": f"Qeyd: {odo.get('loading_km')} km" if odo.get("loading_km") else "Öz/partnyor maşında yürüş və boş gediş hesabı üçün",
                    "done": bool(odo.get("loading_km")),
                    "required": True,
                }
            )
        tasks.append(
            {
                "id": "cmr1",
                "kind": "doc",
                "doc_key": "cmr1",
                "title": "CMR yükləmə şəkli (1–15, 18, 22–23-cü xanalar)",
                "hint": "Göndərənin möhürü + sürücünün imzası/iradları aydın görünməlidir",
                "done": _doc_done("cmr1"),
                "required": True,
            }
        )
        tasks.append(
            {
                "id": "foto1",
                "kind": "doc",
                "doc_key": "foto1",
                "title": "Yükləmə + plomb fotosu yükləndi",
                "hint": "Yükün bərkidilməsi və qoşqu plombunun şəkli",
                "done": _doc_done("foto1"),
                "required": False,
            }
        )
        for stp in stops:
            if stp.get("type") == "ld":
                tasks.append(
                    {
                        "id": f"stop_{stp.get('id')}",
                        "kind": "stop",
                        "stop_id": stp.get("id"),
                        "title": f"Əlavə yükləmə: {stp.get('place')}",
                        "hint": f"{stp.get('who') or 'Qruppaj'} · {stp.get('kg') or 0} kq",
                        "done": bool(stp.get("done")),
                        "required": True,
                    }
                )

    elif stage_idx == 5:
        for idx, cp in enumerate(cps):
            tasks.append(
                {
                    "id": f"cp_{cp.get('id', idx)}",
                    "kind": "checkpoint",
                    "cp_index": idx,
                    "title": f"Nöqtə keçidi: {cp.get('name')}",
                    "hint": (
                        f"Keçildi · {cp.get('date')} {cp.get('time')} · "
                        + ("CMR möhür şəkli var" if cp.get("cmr_stamp") else ("Möhür vurulmadı" if cp.get("cmr_no_stamp") else "CMR möhür şəkli gözləyir"))
                        if cp.get("done")
                        else "Keçid tarixi + gömrük möhürlü CMR şəkli qeyd edilməlidir"
                    ),
                    "done": bool(cp.get("done")),
                    "required": True,
                }
            )
        if not cps:
            tasks.append(
                {
                    "id": "in_transit_ok",
                    "kind": "info",
                    "title": "Yolda status yeniləndi",
                    "hint": trip.get("gps_last_location") or "GPS / sürücü əlaqəsi",
                    "done": bool(trip.get("gps_last_location")),
                    "required": False,
                }
            )

    elif stage_idx == 6:
        for stp in stops:
            if stp.get("type") == "un":
                tasks.append(
                    {
                        "id": f"stop_{stp.get('id')}",
                        "kind": "stop",
                        "stop_id": stp.get("id"),
                        "title": f"Aralıq boşaltma: {stp.get('place')}",
                        "hint": f"{stp.get('who') or 'Qruppaj'} · {stp.get('kg') or 0} kq",
                        "done": bool(stp.get("done")),
                        "required": True,
                    }
                )
        if is_own:
            tasks.append(
                {
                    "id": "odo_un",
                    "kind": "odometer",
                    "side": "unloading",
                    "title": "Boşaltma anında odometr (km) qeydə alındı",
                    "hint": f"Qeyd: {odo.get('unloading_km')} km" if odo.get("unloading_km") else "Real yürüş (km) avtomatik hesablanacaq",
                    "done": bool(odo.get("unloading_km")),
                    "required": True,
                }
            )
        tasks.append(
            {
                "id": "cmr2",
                "kind": "doc",
                "doc_key": "cmr2",
                "title": "CMR boşaltma şəkli (24-cü xana — alanın imza və möhürü / POD)",
                "hint": "Çatdırılma sübutu (POD) — Maliyyə servisində faktura kəsilməsi üçün vacibdir",
                "done": _doc_done("cmr2"),
                "required": True,
            }
        )
        tasks.append(
            {
                "id": "foto2",
                "kind": "doc",
                "doc_key": "foto2",
                "title": "Boşaltma fotosu / Zərər yoxlaması",
                "hint": "Zədə varsa «Hadisələr & Zərər aktı» bölməsində qeyd edin",
                "done": _doc_done("foto2"),
                "required": False,
            }
        )

    elif stage_idx == 7:
        tasks.append(
            {
                "id": "cmr_orig",
                "kind": "doc",
                "doc_key": "cmr_orig",
                "title": "Orijinal CMR ofisə təhvil verildi",
                "hint": "Sürücüdən kağız orijinal qəbul edildi",
                "done": _doc_done("cmr_orig"),
                "required": True,
            }
        )
        if trip.get("tir_carnet_no"):
            tasks.append(
                {
                    "id": "tir_return",
                    "kind": "doc",
                    "doc_key": "tir_ret",
                    "title": f"TIR Carnet ({trip.get('tir_carnet_no')}) geri təhvil verildi",
                    "hint": "TIR Carnet bölməsindən ofisə qaytarma / ABADA təhvili qeyd edin",
                    "done": _doc_done("tir_ret"),
                    "required": True,
                }
            )

    elif stage_idx == 8:
        tasks.append(
            {
                "id": "final_check",
                "kind": "info",
                "title": "Bütün operativ mərhələlər və sənədlər tamamlandı",
                "hint": "Reys bağlandıqdan sonra istənilən vaxt yenidən açıla bilər",
                "done": compute_stage_index(trip.get("stages")) >= 9,
                "required": True,
            }
        )

    return tasks


def compute_odometer_metrics(odometer: dict[str, Any] | None, planned_km: float = 0.0) -> dict[str, Any]:
    odo = odometer or {}
    ld = odo.get("loading_km")
    un = odo.get("unloading_km")
    prev = odo.get("prev_unloading_km")
    actual_km = round(float(un) - float(ld), 1) if (ld is not None and un is not None and float(un) >= float(ld)) else None
    deadhead_km = round(float(ld) - float(prev), 1) if (ld is not None and prev is not None and float(ld) >= float(prev)) else None
    diff_km = round(actual_km - planned_km, 1) if (actual_km is not None and planned_km > 0) else None
    return {
        "loading_km": ld,
        "unloading_km": un,
        "prev_unloading_km": prev,
        "actual_km": actual_km,
        "deadhead_km": deadhead_km,
        "planned_km": planned_km,
        "variance_km": diff_km,
    }


def evaluate_vehicle_eligibility(
    vehicles: list[dict[str, Any]],
    trailers: list[dict[str, Any]],
    drivers: list[dict[str, Any]],
    parties: list[dict[str, Any]],
    active_trips: list[dict[str, Any]],
    tir_carnets: list[dict[str, Any]],
    *,
    scope: str = "int",
    load_date_str: str = "",
    est_days: int = 3,
    required_visas: list[str] | None = None,
    requires_platon: bool = False,
    doc_strict_mode: bool = False,
) -> list[dict[str, Any]]:
    """
    Situational Vehicle Eligibility Engine (inspired by road's truckFit/truckDocs):
    Evaluates every vehicle against:
    - Active trip overlap on load_date
    - Document validity through (load_date + est_days + 3 buffer days)
    - Trailer tech inspection
    - International requirements (Green Card, Tachograph calibration, CMR insurance, Platon, Driver passport/tacho/qual/visas)
    - Available TIR Carnet indicator for international routes
    Returns both eligible vehicles and hidden/blocked vehicles with clear human-readable Azerbaijani reasons.
    """
    load_dt = parse_iso_date(load_date_str) or date.today()
    finish_dt = load_dt + timedelta(days=max(1, est_days) + 3)
    visas_needed = [v.upper() for v in (required_visas or []) if v]

    trailer_by_plate = {t["plate_number"]: t for t in trailers}
    party_by_name = {p["name"].lower(): p for p in parties if p.get("party_type") == "carrier"}
    busy_plates = {
        tr["truck_plate"]
        for tr in active_trips
        if tr.get("truck_plate") and tr.get("current_stage", 0) < 7
    }
    tir_plates = {
        c["truck_plate"]
        for c in tir_carnets
        if c.get("status") in ("anbar", "sur") and c.get("truck_plate")
    }
    tir_drivers = {
        c["driver_name"]
        for c in tir_carnets
        if c.get("status") in ("anbar", "sur") and c.get("driver_name")
    }

    results: list[dict[str, Any]] = []

    for v in vehicles:
        if not v.get("is_active", True):
            continue
        plate = v["plate_number"]
        kind = v.get("ownership_kind", "oz")
        blockers: list[str] = []
        warnings: list[str] = []

        if plate in busy_plates:
            blockers.append("Hazırda başqa aktiv reysdədir")

        def _check_doc(label: str, exp_str: str | None, required: bool = True) -> None:
            if not exp_str:
                if required:
                    if doc_strict_mode:
                        blockers.append(f"{label} tarixi yazılmayıb")
                    else:
                        warnings.append(f"{label} tarixi yazılmayıb")
                return
            d = parse_iso_date(exp_str)
            if not d:
                return
            if d < date.today():
                blockers.append(f"{label} müddəti bitib ({exp_str})")
            elif d < finish_dt:
                blockers.append(f"{label} reys bitməmiş bitir ({exp_str})")

        if kind in ("oz", "ortaq"):
            _check_doc("Sığorta", v.get("insurance_expiry"), True)
            _check_doc("Texniki baxış", v.get("tech_inspection_expiry"), True)
            if scope == "int":
                _check_doc("Yaşıl Kart", v.get("green_card_expiry"), True)
                _check_doc("Takoqraf kalibrləmə", v.get("tachograph_calib_expiry"), True)
                _check_doc("CMR sığortası", v.get("cmr_insurance_expiry"), True)
                if requires_platon and not v.get("platon_active"):
                    blockers.append("Rusiya Platon hesabı aktiv deyil")
            tr_plate = v.get("attached_trailer_plate")
            if tr_plate and tr_plate in trailer_by_plate:
                _check_doc(f"Qoşqu ({tr_plate}) texbaxışı", trailer_by_plate[tr_plate].get("tech_inspection_expiry"), True)
        else:
            # External carrier truck
            carrier = party_by_name.get((v.get("carrier_name") or "").lower(), {})
            lic_exp = v.get("carrier_license_expiry") or carrier.get("license_expiry")
            cmr_exp = v.get("cmr_insurance_expiry") or carrier.get("cmr_insurance_expiry")
            _check_doc("Daşıyıcı lisenziyası", lic_exp, scope == "int")
            _check_doc("Daşıyıcı CMR sığortası", cmr_exp, scope == "int")

        # Driver check (for own/partner trucks)
        matched_driver = None
        if v.get("default_driver_name"):
            matched_driver = next((dr for dr in drivers if dr["full_name"] == v["default_driver_name"] and dr.get("is_active", True)), None)
        if matched_driver:
            _check_doc("Sürücü vəsiqəsi", matched_driver.get("license_expiry"), True)
            if scope == "int":
                _check_doc("Sürücü pasportu", matched_driver.get("passport_expiry"), True)
                _check_doc("Takoqraf kartı", matched_driver.get("tachograph_card_expiry"), True)
                _check_doc("Peşəkarlıq sertifikatı", matched_driver.get("qualification_expiry"), False)
                if visas_needed:
                    drv_visas = {str(x.get("country", "")).upper(): x.get("expiry", "") for x in (matched_driver.get("visas") or []) if isinstance(x, dict)}
                    for vc in visas_needed:
                        if vc not in drv_visas:
                            blockers.append(f"Sürücüdə {vc} vizası yoxdur")
                        else:
                            _check_doc(f"{vc} vizası", drv_visas[vc], True)

        has_tir = plate in tir_plates or (matched_driver and matched_driver["full_name"] in tir_drivers)
        results.append(
            {
                "vehicle_id": v["id"],
                "plate_number": plate,
                "ownership_kind": kind,
                "brand_model": f"{v.get('brand', '')} {v.get('model', '')}".strip(),
                "carrier_name": v.get("carrier_name", ""),
                "attached_trailer_plate": v.get("attached_trailer_plate", ""),
                "default_driver_name": v.get("default_driver_name", ""),
                "has_tir_carnet": bool(has_tir),
                "has_gps": bool(v.get("has_gps", True)),
                "eligible": len(blockers) == 0,
                "blockers": blockers,
                "warnings": warnings,
            }
        )

    # Sort: eligible first, international TIR Carnet priority, own fleet before external
    kind_rank = {"oz": 0, "ortaq": 1, "kenar": 2}
    results.sort(
        key=lambda r: (
            0 if r["eligible"] else 1,
            0 if (scope == "int" and r["has_tir_carnet"]) else 1,
            kind_rank.get(r["ownership_kind"], 3),
            r["plate_number"],
        )
    )
    return results


def compute_fleet_doc_issues(
    vehicles: list[dict[str, Any]],
    trailers: list[dict[str, Any]],
    drivers: list[dict[str, Any]],
    tir_carnets: list[dict[str, Any]],
    warn_days: int = 30,
) -> list[dict[str, Any]]:
    issues: list[dict[str, Any]] = []

    def _add(entity_type: str, entity_name: str, doc_label: str, exp_str: str | None) -> None:
        if not exp_str:
            return
        dl = days_until(exp_str)
        if dl is None:
            return
        if dl < 0:
            issues.append(
                {
                    "severity": "danger",
                    "entity_type": entity_type,
                    "entity_name": entity_name,
                    "doc_label": doc_label,
                    "expiry_date": exp_str,
                    "days_left": dl,
                    "message": f"{entity_name} · {doc_label} müddəti {abs(dl)} gün əvvəl bitib ({exp_str})",
                }
            )
        elif dl <= warn_days:
            issues.append(
                {
                    "severity": "warn",
                    "entity_type": entity_type,
                    "entity_name": entity_name,
                    "doc_label": doc_label,
                    "expiry_date": exp_str,
                    "days_left": dl,
                    "message": f"{entity_name} · {doc_label} bitməsinə {dl} gün qalıb ({exp_str})",
                }
            )

    for v in vehicles:
        if not v.get("is_active", True):
            continue
        p = v["plate_number"]
        _add("vehicle", p, "Sığorta", v.get("insurance_expiry"))
        _add("vehicle", p, "Texniki baxış", v.get("tech_inspection_expiry"))
        _add("vehicle", p, "Yaşıl Kart", v.get("green_card_expiry"))
        _add("vehicle", p, "Takoqraf kalibrləmə", v.get("tachograph_calib_expiry"))
        _add("vehicle", p, "CMR sığortası", v.get("cmr_insurance_expiry"))

    for tr in trailers:
        if not tr.get("is_active", True):
            continue
        _add("trailer", tr["plate_number"], "Qoşqu texniki baxışı", tr.get("tech_inspection_expiry"))

    for d in drivers:
        if not d.get("is_active", True):
            continue
        nm = d["full_name"]
        _add("driver", nm, "Sürücülük vəsiqəsi", d.get("license_expiry"))
        _add("driver", nm, "Pasport", d.get("passport_expiry"))
        _add("driver", nm, "Takoqraf kartı", d.get("tachograph_card_expiry"))
        _add("driver", nm, "Peşəkarlıq sertifikatı", d.get("qualification_expiry"))
        for vs in d.get("visas") or []:
            if isinstance(vs, dict):
                _add("driver", nm, f"{vs.get('country', '')} vizası", vs.get("expiry"))

    for c in tir_carnets:
        if c.get("status") == "done":
            continue
        if c.get("status") == "itib":
            issues.append(
                {
                    "severity": "danger",
                    "entity_type": "tir",
                    "entity_name": f"TIR № {c['carnet_no']}",
                    "doc_label": "İtirilmiş TIR Carnet",
                    "expiry_date": c.get("valid_until", ""),
                    "days_left": -999,
                    "message": f"TIR Carnet № {c['carnet_no']} İTİB! ABADA və gömrüyə yazılı bildiriş tələb olunur.",
                }
            )
        else:
            _add("tir", f"TIR № {c['carnet_no']}", "TIR Carnet etibarlılığı", c.get("valid_until"))

    issues.sort(key=lambda x: (0 if x["severity"] == "danger" else 1, x["days_left"]))
    return issues


def compute_operational_alerts(
    trips: list[dict[str, Any]],
    doc_issues: list[dict[str, Any]],
    return_load_stage: int = 5,
) -> list[dict[str, Any]]:
    alerts: list[dict[str, Any]] = []
    for t in trips:
        s = t.get("current_stage", 0)
        if s >= 9:
            continue
        # Return load prompt for own/partner trucks approaching unloading
        if t.get("ownership_kind") in ("oz", "ortaq") and s in (return_load_stage, 6) and not t.get("return_trip_code"):
            alerts.append(
                {
                    "severity": "warn",
                    "kind": "return_load",
                    "trip_code": t["trip_code"],
                    "message": f"🔁 Qayıdış yükü tapın: {t['trip_code']} ({t.get('truck_plate') or '—'}) → {t['destination']} boşalır",
                }
            )
        # Missing loading odometer on active own trip
        odo = t.get("odometer") or {}
        if t.get("ownership_kind") in ("oz", "ortaq") and s >= 5 and not odo.get("loading_km"):
            alerts.append(
                {
                    "severity": "warn",
                    "kind": "odometer",
                    "trip_code": t["trip_code"],
                    "message": f"📏 Odometr yazılmayıb: {t['trip_code']} ({t.get('truck_plate')}) yükləmə km-i əlavə edin",
                }
            )
        # Missing CMR2 after unloading
        docs = t.get("docs") or {}
        if s >= 7 and not (isinstance(docs.get("cmr2"), dict) and docs["cmr2"].get("got")):
            alerts.append(
                {
                    "severity": "danger",
                    "kind": "cmr_pod",
                    "trip_code": t["trip_code"],
                    "message": f"📄 POD / CMR 24-cü xana yüklənməyib: {t['trip_code']} ({t['client_name']})",
                }
            )

    for di in doc_issues[:10]:
        alerts.append(
            {
                "severity": di["severity"],
                "kind": f"doc_{di['entity_type']}",
                "trip_code": "",
                "message": di["message"],
            }
        )
    return alerts


def compute_message_queue(
    trips: list[dict[str, Any]],
    drivers: list[dict[str, Any]],
    parties: list[dict[str, Any]],
    sent_keys_today: set[str],
) -> list[dict[str, Any]]:
    """
    Operational WhatsApp/Telegram dispatch notification queue:
    - Driver CMR photo rules before loading
    - Driver border CMR stamp reminder while in transit
    - Driver TIR Carnet return reminder after unloading
    - Customer "yük yola düşdü" / "yük boşaldı" status update
    """
    drv_map = {d["full_name"]: d for d in drivers}
    cli_map = {p["name"]: p for p in parties if p.get("party_type") == "client"}
    queue: list[dict[str, Any]] = []

    def _build_link(channel: str, phone: str, tg: str, text: str) -> str:
        if channel == "tg":
            handle = tg.lstrip("@").strip()
            return f"https://t.me/{handle}" if handle else f"https://t.me/share/url?text={quote(text)}"
        digits = "".join(ch for ch in (phone or "") if ch.isdigit())
        return f"https://wa.me/{digits}?text={quote(text)}" if digits else ""

    for t in trips:
        s = t.get("current_stage", 0)
        if s >= 9:
            continue
        code = t["trip_code"]
        drv_name = t.get("driver_name") or ""
        drv = drv_map.get(drv_name, {})
        cli_name = t.get("client_name") or ""
        cli = cli_map.get(cli_name, {})

        # 1. Driver CMR rule reminder (stages 3-4)
        if drv_name and s in (3, 4) and t.get("scope") == "int":
            mk = f"{code}:drv_cmr_rule"
            if mk not in sent_keys_today:
                ch = drv.get("preferred_channel") or "wa"
                text = (
                    f"Salam {drv_name.split()[0]}! Reys {code} ({t['origin']} → {t['destination']}).\n"
                    f"Xahiş edirik yükləmədə CMR (1–15, 18, 22–23-cü xanalar), plomb və odometr şəklinizi göndərin. "
                    f"Hər sərhəd/gömrük məntəqəsində möhürlü CMR səhifəsini çəkib göndərməyi unutmayın."
                )
                queue.append(
                    {
                        "msg_key": mk,
                        "trip_code": code,
                        "route": f"{t['origin']} → {t['destination']}",
                        "title": "Sürücüyə CMR & Odometr qaydası",
                        "recipient_type": "driver",
                        "recipient_name": drv_name,
                        "channel": ch,
                        "phone": drv.get("phone", ""),
                        "telegram_handle": drv.get("telegram_handle", ""),
                        "text": text,
                        "open_link": _build_link(ch, drv.get("phone", ""), drv.get("telegram_handle", ""), text),
                    }
                )

        # 2. Customer "yük yola düşdü" update (stage 5)
        if cli_name and s == 5:
            mk = f"{code}:cli_transit"
            if mk not in sent_keys_today:
                ch = cli.get("preferred_channel") or "wa"
                loc = t.get("gps_last_location") or "Marşrut üzrə hərəkətdədir"
                text = (
                    f"Hörmətli {cli_name},\n"
                    f"Reys {code} ({t['origin']} → {t['destination']}, maşın: {t.get('truck_plate') or '—'}) yüklənib və yoldadır.\n"
                    f"Son vəziyyət: {loc}. Yenilik olduqca məlumat verəcəyik."
                )
                queue.append(
                    {
                        "msg_key": mk,
                        "trip_code": code,
                        "route": f"{t['origin']} → {t['destination']}",
                        "title": "Müştəriyə status: Yük yoldadır",
                        "recipient_type": "client",
                        "recipient_name": cli_name,
                        "channel": ch,
                        "phone": cli.get("phone", ""),
                        "telegram_handle": cli.get("telegram_handle", ""),
                        "text": text,
                        "open_link": _build_link(ch, cli.get("phone", ""), cli.get("telegram_handle", ""), text),
                    }
                )

        # 3. Driver TIR Carnet & original CMR return reminder (stages 6-7)
        if drv_name and s in (6, 7) and t.get("tir_carnet_no"):
            mk = f"{code}:drv_tir_return"
            if mk not in sent_keys_today:
                ch = drv.get("preferred_channel") or "wa"
                text = (
                    f"Salam {drv_name.split()[0]}! Reys {code} boşaldı.\n"
                    f"Xahiş edirik boşaltma odometr şəklini, 24-cü xanası möhürlənmiş CMR-i və TIR Carnet (№ {t['tir_carnet_no']}) "
                    f"kitabçasını ofisə təhvil verin."
                )
                queue.append(
                    {
                        "msg_key": mk,
                        "trip_code": code,
                        "route": f"{t['origin']} → {t['destination']}",
                        "title": f"Sürücüyə TIR Carnet ({t['tir_carnet_no']}) qaytarma xatırlatması",
                        "recipient_type": "driver",
                        "recipient_name": drv_name,
                        "channel": ch,
                        "phone": drv.get("phone", ""),
                        "telegram_handle": drv.get("telegram_handle", ""),
                        "text": text,
                        "open_link": _build_link(ch, drv.get("phone", ""), drv.get("telegram_handle", ""), text),
                    }
                )

    return queue
