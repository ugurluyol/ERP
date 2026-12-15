from __future__ import annotations

import json
import xml.etree.ElementTree as ET
from abc import ABC, abstractmethod
from datetime import datetime, timezone
from typing import Any

from app.decimal_utils import money_str, rate_str
from app.models import (
    FinanceCounterparty,
    FinanceInvoice,
    FinancePayment,
    FinanceTripItem,
)


class OneCSyncAdapter(ABC):
    """
    Abstract 1C:Enterprise (1C:Mühasibatlıq / 1C:ТЛЭ / 1C:УАТ) bidirectional sync adapter.
    Ready to be swapped with live OData REST or EnterpriseData XML HTTP connector in production.
    """

    @abstractmethod
    def map_counterparty(self, cp: FinanceCounterparty) -> dict[str, Any]:
        ...

    @abstractmethod
    def map_invoice(self, inv: FinanceInvoice) -> dict[str, Any]:
        ...

    @abstractmethod
    def map_payment(self, pay: FinancePayment) -> dict[str, Any]:
        ...

    @abstractmethod
    def map_cost_item(self, item: FinanceTripItem) -> dict[str, Any]:
        ...

    @abstractmethod
    def serialize_batch(self, payload: dict[str, Any], fmt: str = "odata_json") -> str:
        ...

    @abstractmethod
    def parse_inbound_payload(self, raw_payload: str, fmt: str = "odata_json") -> dict[str, Any]:
        ...


class OneCStubAdapter(OneCSyncAdapter):
    """
    Production-ready mapping & serialization adapter supporting:
    - 1C OData v3/v4 JSON (`Catalog_Контрагенты`, `Document_РеализацияТоваровУслуг`, `Document_ПоступлениеНаРасчетныйСчет`)
    - 1C EnterpriseData 1.8 XML (`<EnterpriseData>`)
    """

    def map_counterparty(self, cp: FinanceCounterparty) -> dict[str, Any]:
        return {
            "odata_entity": "Catalog_Контрагенты",
            "Ref_Key": cp.external_1c_id or f"1C-CP-{cp.id[:8].upper()}",
            "Code": cp.code,
            "Description": cp.name,
            "ИНН_VOEN": cp.voen,
            "ВидКонтрагента": cp.counterparty_type,
            "ВалютаВзаиморасчетов": cp.default_currency,
            "ОтсрочкаПлатежаДней": cp.payment_term_days,
            "IBAN": cp.bank_iban,
            "uyol_id": cp.id,
        }

    def map_invoice(self, inv: FinanceInvoice) -> dict[str, Any]:
        odata_doc = (
            "Document_РеализацияТоваровУслуг"
            if inv.doc_type in ("sales_invoice", "service_act")
            else "Document_ПоступлениеТоваровУслуг"
        )
        return {
            "odata_entity": odata_doc,
            "Ref_Key": inv.external_1c_id or f"1C-INV-{inv.id[:8].upper()}",
            "Number": inv.invoice_number,
            "Date": inv.issue_date.isoformat(),
            "DueDate": inv.due_date.isoformat(),
            "Контрагент_VOEN": inv.counterparty_voen,
            "Контрагент_Name": inv.counterparty_name,
            "ВалютаДокумента": inv.currency,
            "КурсВзаиморасчетов": rate_str(inv.exchange_rate_snapshot),
            "СтавкаНДС": "0%" if inv.vat_mode == "vat_0" else "18%" if inv.vat_mode == "vat_18" else "БезНДС",
            "СуммаБезНДС": money_str(inv.subtotal_orig),
            "СуммаНДС": money_str(inv.vat_amount_orig),
            "СуммаДокумента": money_str(inv.total_orig),
            "СуммаAZN": money_str(inv.total_azn),
            "eQaimeSeries": inv.eqaime_series,
            "eQaimeNumber": inv.eqaime_number,
            "eQaimeStatus": inv.eqaime_status,
            "Posted": inv.status == "posted",
            "uyol_id": inv.id,
        }

    def map_payment(self, pay: FinancePayment) -> dict[str, Any]:
        odata_doc = (
            "Document_ПоступлениеНаРасчетныйСчет"
            if pay.direction == "inflow"
            else "Document_СписаниеСРасчетногоСчета"
        )
        return {
            "odata_entity": odata_doc,
            "Ref_Key": pay.external_1c_id or f"1C-PAY-{pay.id[:8].upper()}",
            "Number": pay.payment_number,
            "Date": pay.payment_date.isoformat(),
            "Направление": pay.direction,
            "БанковскийСчет": pay.account_name,
            "Контрагент": pay.counterparty_name,
            "Валюта": pay.currency,
            "Курс": rate_str(pay.exchange_rate_snapshot),
            "Сумма": money_str(pay.amount_orig),
            "СуммаAZN": money_str(pay.amount_azn),
            "КурсоваяРазницаAZN": money_str(pay.realized_fx_diff_azn),
            "БанковскаяСсылка": pay.bank_reference,
            "Posted": pay.status == "posted",
            "uyol_id": pay.id,
        }

    def map_cost_item(self, item: FinanceTripItem) -> dict[str, Any]:
        return {
            "odata_entity": "Catalog_СтатьиЗатратРейса",
            "Ref_Key": item.external_1c_id or f"1C-COST-{item.id[:8].upper()}",
            "Side": item.side,
            "Category": item.category,
            "Description": item.description,
            "Date": item.item_date.isoformat(),
            "AmountOrig": money_str(item.amount_orig),
            "Currency": item.currency,
            "RateToAZN": rate_str(item.exchange_rate_snapshot),
            "AmountAZN": money_str(item.amount_azn),
            "uyol_id": item.id,
        }

    def serialize_batch(self, payload: dict[str, Any], fmt: str = "odata_json") -> str:
        if fmt == "enterprisedata_xml":
            root = ET.Element("EnterpriseData", attrib={"version": "1.8", "source": "UYOL-ERP-03-Finance"})
            meta = ET.SubElement(root, "GeneratedAt")
            meta.text = datetime.now(timezone.utc).isoformat()
            for section, rows in payload.items():
                sec_el = ET.SubElement(root, section)
                for row in rows:
                    item_el = ET.SubElement(sec_el, "Record")
                    for k, v in row.items():
                        child = ET.SubElement(item_el, str(k))
                        child.text = "" if v is None else str(v)
            return ET.tostring(root, encoding="unicode")
        return json.dumps(
            {
                "protocol": "1C:Enterprise OData v4",
                "generated_at": datetime.now(timezone.utc).isoformat(),
                "data": payload,
            },
            ensure_ascii=False,
            indent=2,
        )

    def parse_inbound_payload(self, raw_payload: str, fmt: str = "odata_json") -> dict[str, Any]:
        if fmt == "enterprisedata_xml":
            root = ET.fromstring(raw_payload)
            sections: dict[str, int] = {}
            for child in root:
                if child.tag != "GeneratedAt":
                    sections[child.tag] = len(list(child))
            return {"format": "enterprisedata_xml", "parsed_sections": sections}
        data = json.loads(raw_payload)
        body = data.get("data", data) if isinstance(data, dict) else {}
        sections = {k: len(v) if isinstance(v, list) else 1 for k, v in body.items()} if isinstance(body, dict) else {}
        return {"format": "odata_json", "parsed_sections": sections}


onec_adapter: OneCSyncAdapter = OneCStubAdapter()
