from __future__ import annotations

from typing import Any
from pydantic import BaseModel, Field


class VehicleUnitInput(BaseModel):
    truck_plate: str = ""
    trailer_plate: str = ""
    driver_name: str = ""
    ownership_kind: str = "oz"
    carrier_name: str = ""
    tir_carnet_no: str = ""


class GroupageStopInput(BaseModel):
    id: str = ""
    type: str = "ld"  # ld | un
    place: str
    who: str = ""
    kg: float = 0.0
    arrived: bool = False
    done: bool = False
    doc_no: str = ""


class TripCreateRequest(BaseModel):
    scope: str = "int"  # dom | int
    transport_mode: str = "avto"
    client_name: str
    sender_name: str = ""
    receiver_name: str = ""
    dispatcher_name: str = ""
    origin: str
    destination: str
    via_route: str = ""
    distance_km: float = 0.0
    est_days: int = 3
    load_date: str = ""
    cargo_name: str = "Ümumi yük"
    cargo_kg: float = 0.0
    cargo_m3: float = 0.0
    cargo_pcs: int = 0
    cargo_pack: str = "Paleta"
    cargo_ldm: float = 0.0
    cargo_type: str = "FTL"
    cargo_temp: str = "Adi"
    cargo_adr: bool = False
    stops: list[GroupageStopInput] = Field(default_factory=list)
    units: list[VehicleUnitInput] = Field(default_factory=list)
    back_of_trip_code: str = ""
    notes: str = ""


class TripUpdateRequest(BaseModel):
    client_name: str | None = None
    sender_name: str | None = None
    receiver_name: str | None = None
    origin: str | None = None
    destination: str | None = None
    via_route: str | None = None
    load_date: str | None = None
    truck_plate: str | None = None
    trailer_plate: str | None = None
    driver_name: str | None = None
    ownership_kind: str | None = None
    carrier_name: str | None = None
    cmr_number: str | None = None
    tir_carnet_no: str | None = None
    cargo_name: str | None = None
    cargo_kg: float | None = None
    cargo_m3: float | None = None
    cargo_pcs: int | None = None
    cargo_pack: str | None = None
    cargo_ldm: float | None = None
    cargo_type: str | None = None
    cargo_temp: str | None = None
    cargo_adr: bool | None = None
    gps_last_location: str | None = None
    notes: str | None = None


class StageActionRequest(BaseModel):
    stage_index: int
    done: bool = True
    date: str = ""
    time: str = ""
    place: str = ""
    note: str = ""


class CheckpointUpdateRequest(BaseModel):
    cp_index: int
    done: bool | None = None
    date: str | None = None
    time: str | None = None
    note: str | None = None
    cmr_stamp: bool | None = None
    cmr_no_stamp: bool | None = None


class CheckpointAddRequest(BaseModel):
    name: str
    kind: str = "border"  # border | customs | stop


class DocToggleRequest(BaseModel):
    doc_key: str
    got: bool = True
    file_name: str = ""
    note: str = ""


class OdometerRecordRequest(BaseModel):
    side: str = "loading"  # loading | unloading
    km: float
    recorded_at: str = ""
    photo_name: str = ""


class StopToggleRequest(BaseModel):
    stop_id: str
    arrived: bool | None = None
    done: bool | None = None
    doc_no: str | None = None


class RoadEventRequest(BaseModel):
    date: str = ""
    time: str = ""
    type: str = "Sərhəd keçidi"
    place: str = ""
    note: str = ""


class VehicleSwapRequest(BaseModel):
    change_type: str = "trailer"  # truck | trailer | driver
    new_value: str
    reason: str = ""
    place: str = ""
    note: str = ""


class VehicleCreateRequest(BaseModel):
    plate_number: str
    ownership_kind: str = "oz"
    brand: str = ""
    model: str = ""
    year: int = 2022
    carrier_name: str = ""
    attached_trailer_plate: str = ""
    default_driver_name: str = ""
    insurance_expiry: str = ""
    tech_inspection_expiry: str = ""
    green_card_expiry: str = ""
    tachograph_calib_expiry: str = ""
    cmr_insurance_expiry: str = ""
    platon_active: bool = False
    carrier_license_expiry: str = ""
    has_gps: bool = True
    current_odometer_km: float = 0.0
    notes: str = ""


class VehicleUpdateRequest(BaseModel):
    ownership_kind: str | None = None
    brand: str | None = None
    model: str | None = None
    year: int | None = None
    carrier_name: str | None = None
    attached_trailer_plate: str | None = None
    default_driver_name: str | None = None
    insurance_expiry: str | None = None
    tech_inspection_expiry: str | None = None
    green_card_expiry: str | None = None
    tachograph_calib_expiry: str | None = None
    cmr_insurance_expiry: str | None = None
    platon_active: bool | None = None
    carrier_license_expiry: str | None = None
    has_gps: bool | None = None
    current_odometer_km: float | None = None
    is_active: bool | None = None
    notes: str | None = None


class TrailerCreateRequest(BaseModel):
    plate_number: str
    trailer_type: str = "Tent"
    capacity_tons: float = 22.0
    volume_cbm: float = 86.0
    tech_inspection_expiry: str = ""
    assigned_truck_plate: str = ""
    notes: str = ""


class TrailerUpdateRequest(BaseModel):
    trailer_type: str | None = None
    capacity_tons: float | None = None
    volume_cbm: float | None = None
    tech_inspection_expiry: str | None = None
    assigned_truck_plate: str | None = None
    is_active: bool | None = None
    notes: str | None = None


class DriverCreateRequest(BaseModel):
    full_name: str
    employer_label: str = ""
    phone: str = ""
    telegram_handle: str = ""
    preferred_channel: str = "wa"
    license_categories: str = "CE"
    license_expiry: str = ""
    passport_expiry: str = ""
    tachograph_card_expiry: str = ""
    qualification_expiry: str = ""
    visas: list[dict[str, Any]] = Field(default_factory=list)
    default_truck_plate: str = ""
    notes: str = ""


class DriverUpdateRequest(BaseModel):
    employer_label: str | None = None
    phone: str | None = None
    telegram_handle: str | None = None
    preferred_channel: str | None = None
    license_categories: str | None = None
    license_expiry: str | None = None
    passport_expiry: str | None = None
    tachograph_card_expiry: str | None = None
    qualification_expiry: str | None = None
    visas: list[dict[str, Any]] | None = None
    default_truck_plate: str | None = None
    is_active: bool | None = None
    notes: str | None = None


class TirCarnetCreateRequest(BaseModel):
    carnet_no: str
    pages_count: int = 14
    valid_until: str
    driver_name: str = ""
    truck_plate: str = ""
    notes: str = ""


class TirCarnetActionRequest(BaseModel):
    action: str  # give | move | attach_trip | office | back | done | lost
    driver_name: str = ""
    truck_plate: str = ""
    trip_code: str = ""
    reason: str = ""
    note: str = ""


class RouteRefCreateRequest(BaseModel):
    origin: str
    destination: str
    via_name: str = "Əsas yol"
    scope: str = "int"
    distance_km: float = 0.0
    est_days: int = 3
    borders: list[str] = Field(default_factory=list)
    required_visas: list[str] = Field(default_factory=list)
    requires_platon: bool = False


class PartyRefCreateRequest(BaseModel):
    party_type: str = "client"  # client | carrier
    name: str
    entity_kind: str = "sirket"
    phone: str = ""
    telegram_handle: str = ""
    preferred_channel: str = "wa"
    email: str = ""
    license_expiry: str = ""
    cmr_insurance_expiry: str = ""
    notes: str = ""


class PartyRefUpdateRequest(BaseModel):
    phone: str | None = None
    telegram_handle: str | None = None
    preferred_channel: str | None = None
    email: str | None = None
    license_expiry: str | None = None
    cmr_insurance_expiry: str | None = None
    notes: str | None = None


class CargoPresetCreateRequest(BaseModel):
    name: str
    default_pack: str = "Paleta"
    default_trailer_type: str = "Tent"
    default_temp: str = "Adi"


class NormSettingsUpdateRequest(BaseModel):
    doc_strict_mode: bool | None = None
    doc_warning_days: int | None = None
    return_load_alert_stage: int | None = None
    telegram_bot_username: str | None = None


class MessageMarkSentRequest(BaseModel):
    msg_key: str
    trip_code: str = ""
    recipient_type: str = "driver"
    recipient_name: str = ""
    channel: str = "wa"
    title: str = ""
    body: str = ""
