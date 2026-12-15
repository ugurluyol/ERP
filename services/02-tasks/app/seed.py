from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import config
from app.models import (
    TaskChatMember,
    TaskChatMessage,
    TaskChatRoom,
    TaskComment,
    TaskCustomColumn,
    TaskItem,
    TaskRoleDefinition,
    TaskTeamMember,
    TaskWorkspaceSettings,
)


async def seed_tasks_data(db: AsyncSession) -> None:
    tid = config.default_tenant_id

    # Seed Roles, Team Members & Workspace Settings idempotently
    has_settings = (
        await db.execute(select(TaskWorkspaceSettings).where(TaskWorkspaceSettings.tenant_id == tid))
    ).scalar_one_or_none()
    if not has_settings:
        db.add(
            TaskWorkspaceSettings(
                tenant_id=tid,
                kanban_columns=[
                    {"key": "backlog", "label": "Gözləyir", "accent": "#E6E6E6", "wip_limit": 0},
                    {"key": "todo", "label": "Ediləcək", "accent": "#333333", "wip_limit": 12},
                    {"key": "in_progress", "label": "İcradadır", "accent": "#DDF32C", "wip_limit": 6},
                    {"key": "review", "label": "Yoxlanılır", "accent": "#F59E0B", "wip_limit": 6},
                    {"key": "done", "label": "Tamamlandı", "accent": "#16A34A", "wip_limit": 0},
                ],
                categories=[
                    "Yükləmə / Boşaltma",
                    "Gömrük / Sənəd",
                    "Dispetçer",
                    "Anbar (WMS)",
                    "Avtopark Təmir",
                    "Maliyyə / POD",
                    "Müştəri / Satış",
                    "Əməliyyat",
                    "Ümumi",
                ],
                default_priority="medium",
                overdue_reminder_hours=24,
                auto_archive_done_days=30,
            )
        )

    has_roles = (await db.execute(select(TaskRoleDefinition.id).where(TaskRoleDefinition.tenant_id == tid))).first()
    if not has_roles:
        db.add_all(
            [
                TaskRoleDefinition(tenant_id=tid, role_code="owner", role_name="Şirkət Sahibi (Owner)", description="Bütün bölmələr, hesablar, loglar və parametrlərə tam icazə.", can_create_tasks=True, can_edit_all_tasks=True, can_delete_tasks=True, can_export_reports=True, can_manage_settings=True, is_system=True),
                TaskRoleDefinition(tenant_id=tid, role_code="manager", role_name="Əməliyyat Meneceri", description="Tapşırıqların bölgüsü, redaktəsi, silinməsi və hesabatların ixracı.", can_create_tasks=True, can_edit_all_tasks=True, can_delete_tasks=True, can_export_reports=True, can_manage_settings=False, is_system=True),
                TaskRoleDefinition(tenant_id=tid, role_code="dispatcher", role_name="Dispetçer", description="Daşıma, TIR və deadline tapşırıqlarının yaradılması və izlənməsi.", can_create_tasks=True, can_edit_all_tasks=True, can_delete_tasks=False, can_export_reports=True, can_manage_settings=False, is_system=True),
                TaskRoleDefinition(tenant_id=tid, role_code="broker", role_name="Gömrük Brokeri", description="Gömrük və sənəd tapşırıqlarının icrası və status yenilənməsi.", can_create_tasks=True, can_edit_all_tasks=False, can_delete_tasks=False, can_export_reports=True, can_manage_settings=False, is_system=True),
                TaskRoleDefinition(tenant_id=tid, role_code="warehouse", role_name="Anbar Operatoru", description="Anbar qəbulu, FEFO və yükləmə tapşırıqlarının icrası.", can_create_tasks=True, can_edit_all_tasks=False, can_delete_tasks=False, can_export_reports=False, can_manage_settings=False, is_system=True),
                TaskRoleDefinition(tenant_id=tid, role_code="viewer", role_name="Müşahidəçi (Yalnız Oxuma)", description="Tapşırıqları və təqvimi izləyə bilir, dəyişiklik edə bilməz.", can_create_tasks=False, can_edit_all_tasks=False, can_delete_tasks=False, can_export_reports=False, can_manage_settings=False, is_system=True),
            ]
        )

    has_members = (await db.execute(select(TaskTeamMember.id).where(TaskTeamMember.tenant_id == tid))).first()
    if not has_members:
        db.add_all(
            [
                TaskTeamMember(tenant_id=tid, full_name="Elşən Məmmədov", email="elshan@uyol.az", phone="+994 50 200 10 01", department="Rəhbərlik", role_code="owner", is_active=True),
                TaskTeamMember(tenant_id=tid, full_name="Orxan Əliyev", email="orxan@uyol.az", phone="+994 50 211 22 33", department="Dispetçer", role_code="dispatcher", is_active=True),
                TaskTeamMember(tenant_id=tid, full_name="Aysel Rəhimova", email="aysel@uyol.az", phone="+994 55 312 44 55", department="Gömrük", role_code="broker", is_active=True),
                TaskTeamMember(tenant_id=tid, full_name="Tural Qasımov", email="tural@uyol.az", phone="+994 70 415 66 77", department="Avtopark", role_code="manager", is_active=True),
                TaskTeamMember(tenant_id=tid, full_name="Nigar Həsənova", email="nigar@uyol.az", phone="+994 51 518 88 99", department="Dispetçer", role_code="dispatcher", is_active=True),
                TaskTeamMember(tenant_id=tid, full_name="Rəşad Kərimov", email="reshad@uyol.az", phone="+994 55 620 11 22", department="Anbar (WMS)", role_code="warehouse", is_active=True),
            ]
        )
    await db.commit()

    # Seed starter Team Chat rooms (General & Birthdays, Dispatch Group, Finance & Customs Group, 1 DM)
    has_chat = (await db.execute(select(TaskChatRoom.id).where(TaskChatRoom.tenant_id == tid))).first()
    if not has_chat:
        r_general = TaskChatRoom(
            tenant_id=tid,
            room_type="announcements",
            name="Ümumi Ofis & Təbriklər",
            description="Bütün şirkət üzrə ümumi yazışma, elanlar və əməkdaşların ad günü təbrikləri",
            is_announcements_channel=True,
            created_by="Sistem",
        )
        r_dispatch = TaskChatRoom(
            tenant_id=tid,
            room_type="group",
            name="Dispetçer & Əməliyyat Qrupu",
            description="Reys izləmə, yükləmə/boşaltma deadline və TIR yönləndirmə qrupu",
            created_by="Elşən Məmmədov",
        )
        r_customs = TaskChatRoom(
            tenant_id=tid,
            room_type="group",
            name="Gömrük & Maliyyə Komandası",
            description="DGK bəyannamələri, CMR sənədləri, e-Qaimə və ödəniş koordinasiyası",
            created_by="Elşən Məmmədov",
        )
        r_dm = TaskChatRoom(
            tenant_id=tid,
            room_type="direct",
            name="Elşən Məmmədov ↔ Kamran Vəliyev",
            description="Şəxsi yazışma (1-ə-1)",
            dm_pair_key="dm::elşən məmmədov::kamran vəliyev",
            created_by="Elşən Məmmədov",
        )
        db.add_all([r_general, r_dispatch, r_customs, r_dm])
        await db.flush()

        for mname in ["Elşən Məmmədov", "Kamran Vəliyev", "Aynurə Kərimova", "Nigar Sultanova", "Orxan Əhmədov", "Rəşad Əliyev"]:
            db.add(TaskChatMember(tenant_id=tid, room_id=r_general.id, member_name=mname, member_role="admin" if mname == "Elşən Məmmədov" else "member"))
        for mname in ["Elşən Məmmədov", "Kamran Vəliyev", "Orxan Əhmədov", "Rəşad Əliyev", "Tural Qasımov"]:
            db.add(TaskChatMember(tenant_id=tid, room_id=r_dispatch.id, member_name=mname, member_role="admin" if mname == "Elşən Məmmədov" else "member"))
        for mname in ["Elşən Məmmədov", "Aynurə Kərimova", "Nigar Sultanova"]:
            db.add(TaskChatMember(tenant_id=tid, room_id=r_customs.id, member_name=mname, member_role="admin" if mname == "Elşən Məmmədov" else "member"))
        for mname in ["Elşən Məmmədov", "Kamran Vəliyev"]:
            db.add(TaskChatMember(tenant_id=tid, room_id=r_dm.id, member_name=mname, member_role="member"))

        db.add_all(
            [
                TaskChatMessage(
                    tenant_id=tid,
                    room_id=r_general.id,
                    sender_name="Elşən Məmmədov",
                    sender_role="Şirkət Sahibi",
                    body="Sabahınız xeyir komanda! Bütün şirkət üzrə əməliyyat yenilikləri və ad günü təbrikləri bu ümumi kanalda paylaşılacaq.",
                    message_type="text",
                    reactions={"👍": ["Kamran Vəliyev", "Aynurə Kərimova"]},
                ),
                TaskChatMessage(
                    tenant_id=tid,
                    room_id=r_dispatch.id,
                    sender_name="Kamran Vəliyev",
                    sender_role="Əməliyyat Meneceri",
                    body="99-UY-312 TIR-ı Bakı anbarına çatdı, boşaltma rampası saat 14:00-a təsdiqləndi.",
                    linked_task_code="TSK-101",
                    message_type="text",
                ),
                TaskChatMessage(
                    tenant_id=tid,
                    room_id=r_customs.id,
                    sender_name="Nigar Sultanova",
                    sender_role="Baş Gömrük Brokeri",
                    body="Poti konteynerinin IM-40 bəyannaməsi göndərildi, yaşıl dəhliz gözləyirik.",
                    linked_task_code="TSK-102",
                    message_type="text",
                ),
                TaskChatMessage(
                    tenant_id=tid,
                    room_id=r_dm.id,
                    sender_name="Kamran Vəliyev",
                    sender_role="Əməliyyat Meneceri",
                    body="Elşən bəy, İstanbul marşrutunun boşdayanma aktı müştəri ilə razılaşdırıldı.",
                    message_type="text",
                ),
            ]
        )
        await db.commit()

    exists = (await db.execute(select(TaskItem.id).where(TaskItem.tenant_id == tid))).first()
    if exists:
        return

    db.add(
        TaskCustomColumn(
            tenant_id=tid,
            entity_type="tasks_items",
            column_key="departament",
            label="Şöbə",
            data_type="select",
            options=["Əməliyyat", "Dispetçer", "Gömrük", "Anbar", "Satış"],
            order_index=101,
        )
    )

    t1 = TaskItem(
        tenant_id=tid, task_code="TSK-101",
        title="Boşaltma deadline gecikməsi üzrə müştəri ilə əlaqə (99-UY-312)",
        description="Xəzər Tekstil Qrup MMC-nin Rotterdam → Bakı TIR yükündə boşaltma 3 gün gecikib (540 EUR). Rampa növbəsi dərhal təsdiqlənməlidir.",
        status="in_progress", position=0, priority="urgent", category="Yükləmə / Boşaltma",
        assignee_name="Orxan Əliyev", due_date="2026-12-14",
        linked_shipment_code="UY-LOG-1002", linked_vehicle_plate="99-UY-312", linked_customer_name="Xəzər Tekstil Qrup MMC",
        tags=["Deadline", "Boşdayanma", "Təcili"],
        checklist=[
            {"id": "c1", "text": "Müştəri anbar müdirinə zəng et", "done": True},
            {"id": "c2", "text": "3 günlük boşdayanma aktını razılaşdır", "done": True},
            {"id": "c3", "text": "Boşaltma saatını sürücüyə göndər", "done": False},
        ],
        custom_fields={"departament": "Dispetçer"},
    )
    t2 = TaskItem(
        tenant_id=tid, task_code="TSK-102",
        title="Poti limanı konteyneri üçün LFD bitməzdən əvvəl gömrük buraxılışı",
        description="MSKU-904821-4 konteynerinin ödənişsiz qalma müddəti 16 Dekabrda bitir. Brokerlə sənədləri yoxlayın.",
        status="todo", position=0, priority="high", category="Gömrük / Sənəd",
        assignee_name="Aysel Rəhimova", due_date="2026-12-15",
        linked_shipment_code="UY-LOG-1004", linked_vehicle_plate="99-UY-884", linked_customer_name="Baku Electro Tech ASC",
        tags=["LFD", "Poti", "Gömrük"],
        checklist=[
            {"id": "c1", "text": "Original BoL və Invoice yoxla", "done": True},
            {"id": "c2", "text": "Tranzit bəyannaməsini təsdiqlə", "done": False},
            {"id": "c3", "text": "Konteyner daşıyan TIR-ı Poti terminalına yönləndir", "done": False},
        ],
        custom_fields={"departament": "Gömrük"},
    )
    t3 = TaskItem(
        tenant_id=tid, task_code="TSK-103",
        title="Scania R450 (90-UY-445) planlı texniki baxış və yağ dəyişimi",
        description="Yeni Avropa reysindən əvvəl texniki baxış, əyləc yoxlaması və DOZVOL icazə blankının yoxlanılması.",
        status="todo", position=1, priority="medium", category="Avtopark Təmir",
        assignee_name="Tural Qasımov", due_date="2026-12-20",
        linked_vehicle_plate="90-UY-445",
        tags=["Servis", "Avtopark"],
        checklist=[
            {"id": "c1", "text": "Servis mərkəzindən növbə al", "done": True},
            {"id": "c2", "text": "Əlavə xərci Lojistika sisteminə yaz", "done": False},
        ],
        custom_fields={"departament": "Əməliyyat"},
    )
    t4 = TaskItem(
        tenant_id=tid, task_code="TSK-104",
        title="İstanbuldan qayıdan boş TIR üçün geri dönüş yükü tap",
        description="77-UY-508 Refrijerator boşaldıqdan sonra boş qayıtmaması üçün İstanbul → Bakı soyuducu yük sifarişi bağlanmalıdır.",
        status="backlog", position=0, priority="medium", category="Dispetçer",
        assignee_name="Nigar Həsənova", due_date="2026-12-18",
        linked_shipment_code="UY-LOG-1003", linked_vehicle_plate="77-UY-508", linked_customer_name="Qafqaz Qida İxrac MMC",
        tags=["Qayıdış yükü", "Refrijerator"],
        checklist=[
            {"id": "c1", "text": "Türkiyə agentlərinə boş tarix göndər", "done": False},
            {"id": "c2", "text": "Tarif bazasından minimum qiyməti yoxla", "done": False},
        ],
        custom_fields={"departament": "Dispetçer"},
    )
    t5 = TaskItem(
        tenant_id=tid, task_code="TSK-105",
        title="Sarp sərhəd rüsumu və forklift qəbzlərinin yoxlanılması",
        description="UY-LOG-1001 üzrə sürücü Kamran Həsənovun təqdim etdiyi 3 əlavə xərc qəbzinin təsdiqi.",
        status="review", position=0, priority="high", category="Maliyyə / POD",
        assignee_name="Elşən Məmmədov", due_date="2026-12-15",
        linked_shipment_code="UY-LOG-1001", linked_vehicle_plate="90-UY-701", linked_customer_name="AzərSənaye Holdinq MMC",
        tags=["Əlavə xərc", "Qəbz"],
        checklist=[
            {"id": "c1", "text": "3,200 TRY sərhəd qəbzini yoxla", "done": True},
            {"id": "c2", "text": "120 USD forklift xərcini müştəri hesabına işarələ", "done": True},
        ],
        custom_fields={"departament": "Əməliyyat"},
    )
    t6 = TaskItem(
        tenant_id=tid, task_code="TSK-106",
        title="SOYUQ zona FEFO stok yoxlaması (Bakı Anbarı)",
        description="Son istifadə tarixi yaxınlaşan qida partiyalarının palet sayımı və temperatur qeydiyyatı.",
        status="done", position=0, priority="low", category="Anbar (WMS)",
        assignee_name="Rəşad Kərimov", due_date="2026-12-13",
        linked_shipment_code="UY-LOG-1003", linked_customer_name="Qafqaz Qida İxrac MMC",
        tags=["WMS", "FEFO"],
        checklist=[
            {"id": "c1", "text": "Soyuducu temperatur logunu yoxla (+4°C)", "done": True},
            {"id": "c2", "text": "10 paletin barkodunu təsdiqlə", "done": True},
        ],
        custom_fields={"departament": "Anbar"},
    )

    db.add_all([t1, t2, t3, t4, t5, t6])
    await db.flush()

    db.add_all(
        [
            TaskComment(tenant_id=tid, task_id=t1.id, author_name="Orxan Əliyev", body="Anbar rəhbəri ilə danışdım, sabah saat 09:00-da 2-ci rampa ayrılacaq."),
            TaskComment(tenant_id=tid, task_id=t2.id, author_name="Aysel Rəhimova", body="Invoice və Packing List hazırdır, gömrük növbəsi gözlənilir."),
        ]
    )
    await db.commit()
