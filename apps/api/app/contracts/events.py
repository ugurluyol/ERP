"""
Shared Domain Event & Contract names — the ONLY contract shared between isolated modules.
No module may import another module's models, services, or repositories.
"""

EVENT_QUOTE_ACCEPTED = "commercial.quote.accepted"
EVENT_SHIPMENT_CREATED = "tms.shipment.created"
EVENT_SHIPMENT_STATUS_CHANGED = "tms.shipment.status_changed"
EVENT_LFD_APPROACHING = "tms.container.lfd_approaching"
EVENT_EPOD_CAPTURED = "fleet.epod.captured"
EVENT_DRIVER_TELEMETRY = "fleet.telemetry.updated"
EVENT_STORAGE_ACCRUED = "wms.storage.accrued"
EVENT_CUSTOMS_CLEARED = "customs.declaration.cleared"
EVENT_DOCUMENT_GENERATED = "documents.document.generated"
EVENT_EXCEPTION_RAISED = "platform.exception.raised"
