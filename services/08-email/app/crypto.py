from __future__ import annotations

import base64
import hashlib
import hmac
import secrets

from app.config import config

try:
    from cryptography.fernet import Fernet, InvalidToken

    _HAS_FERNET = True
except Exception:  # pragma: no cover - stdlib fallback when cryptography isn't installed locally
    _HAS_FERNET = False
    Fernet = None  # type: ignore
    InvalidToken = Exception  # type: ignore


def _derive_key_bytes() -> bytes:
    return hashlib.pbkdf2_hmac(
        "sha256",
        config.mail_credential_secret.encode("utf-8"),
        b"uyol-email-cred-salt-v1",
        100_000,
        dklen=32,
    )


def encrypt_secret(plaintext: str) -> str:
    if not plaintext:
        return ""
    key = _derive_key_bytes()
    if _HAS_FERNET:
        f = Fernet(base64.urlsafe_b64encode(key))
        return "f1:" + f.encrypt(plaintext.encode("utf-8")).decode("ascii")

    # Authenticated stream cipher fallback (PBKDF2 key + SHA256-CTR + HMAC-SHA256)
    nonce = secrets.token_bytes(16)
    data = plaintext.encode("utf-8")
    stream = bytearray()
    counter = 0
    while len(stream) < len(data):
        stream.extend(hashlib.sha256(key + nonce + counter.to_bytes(4, "big")).digest())
        counter += 1
    ct = bytes(a ^ b for a, b in zip(data, stream[: len(data)]))
    mac = hmac.new(key, nonce + ct, hashlib.sha256).digest()
    token = base64.urlsafe_b64encode(nonce + mac + ct).decode("ascii")
    return "s1:" + token


def decrypt_secret(ciphertext: str) -> str:
    if not ciphertext:
        return ""
    key = _derive_key_bytes()
    if ciphertext.startswith("f1:"):
        if not _HAS_FERNET:
            return ""
        f = Fernet(base64.urlsafe_b64encode(key))
        try:
            return f.decrypt(ciphertext[3:].encode("ascii")).decode("utf-8")
        except InvalidToken:
            return ""
    if ciphertext.startswith("s1:"):
        raw = base64.urlsafe_b64decode(ciphertext[3:].encode("ascii"))
        if len(raw) < 48:
            return ""
        nonce, mac, ct = raw[:16], raw[16:48], raw[48:]
        expected = hmac.new(key, nonce + ct, hashlib.sha256).digest()
        if not hmac.compare_digest(mac, expected):
            return ""
        stream = bytearray()
        counter = 0
        while len(stream) < len(ct):
            stream.extend(hashlib.sha256(key + nonce + counter.to_bytes(4, "big")).digest())
            counter += 1
        return bytes(a ^ b for a, b in zip(ct, stream[: len(ct)])).decode("utf-8")
    return ""
