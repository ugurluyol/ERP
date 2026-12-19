from __future__ import annotations

import json
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


SERVICE_DIR = Path(__file__).resolve().parent.parent


class EmailServiceConfig(BaseSettings):
    model_config = SettingsConfigDict(env_file=".env", env_file_encoding="utf-8", extra="ignore")

    service_name: str = "U YOL Servis 8: E-mail (08-email)"
    service_version: str = "1.0.0"
    port: int = 8008

    database_url: str = f"sqlite+aiosqlite:///{(SERVICE_DIR / 'email_service.db').as_posix()}"
    default_tenant_id: str = "uyol-tenant-01"
    admin_service_url: str = "http://127.0.0.1:8000"

    # Mail server connection defaults (mail.uyol.app)
    mail_imap_host: str = "mail.uyol.app"
    mail_imap_port: int = 993
    mail_imap_ssl: bool = True
    mail_smtp_host: str = "mail.uyol.app"
    mail_smtp_port: int = 587
    mail_smtp_starttls: bool = True
    mail_smtp_ssl: bool = False
    mail_default_domain: str = "uyol.app"
    mail_server_mx: str = "mail.uyol.app"

    # Symmetric key for encrypting per-user mailbox credentials at rest
    mail_credential_secret: str = "uyol-dev-mail-secret-change-in-prod"
    # Shared secret for internal 00-admin -> 08-email account/password sync
    internal_sync_secret: str = "uyol-internal-sync-change-in-prod"

    # Pluggable mailbox provisioner driver:
    # manual | mailcow | mailu | stalwart | miab | webhook
    mail_provisioner_type: str = "manual"
    mail_provisioner_url: str = "https://mail.uyol.app"
    mail_provisioner_api_key: str = ""
    mail_provisioner_user: str = ""
    mail_provisioner_password: str = ""

    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000", "*"]

    @property
    def is_postgres(self) -> bool:
        return self.database_url.startswith("postgresql")


config = EmailServiceConfig()
