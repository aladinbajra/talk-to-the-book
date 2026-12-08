"""
Encryption service for file encryption at rest.
"""

import base64
import hashlib

from cryptography.fernet import Fernet

from app.core.config import settings


class EncryptionService:
    """Service for encrypting and decrypting files."""

    def __init__(self):
        # Derive key from settings
        key = settings.ENCRYPTION_KEY.encode()
        # Create a 32-byte key for Fernet
        key_hash = hashlib.sha256(key).digest()
        self.cipher = Fernet(base64.urlsafe_b64encode(key_hash))

    def encrypt_bytes(self, content: bytes) -> bytes:
        return self.cipher.encrypt(content)

    def decrypt_bytes(self, content: bytes) -> bytes:
        return self.cipher.decrypt(content)
