import unittest
from unittest.mock import patch
import account


class Vault(dict):
    def get_password(self, service, name):
        return self.get((service, name))

    def set_password(self, service, name, text):
        if len(text.encode("utf-16-le")) > 2560:
            raise ValueError("Oversized blob")
        self[service, name] = text

    def delete_password(self, service, name):
        del self[service, name]


class StorageTests(unittest.TestCase):
    def test_long_credentials_rotate_and_clear(self):
        vault = Vault()
        with patch("account.vault", return_value=vault):
            value = {"key": "fixture" * 1000}
            account.put("openai", value)
            self.assertEqual(account.get("openai"), value)
            account.put("openai", {"key": "new"})
            self.assertEqual(len(vault), 1)
            account.put("openai", value)
            account.disconnect("openai")
            self.assertFalse(vault)

    def test_failed_rotation_keeps_previous_value(self):
        vault = Vault()
        save = vault.set_password

        def fail(service, name, text):
            if service.endswith(".1"):
                raise OSError()
            save(service, name, text)

        with patch("account.vault", return_value=vault):
            account.put("openai", {"key": "previous"})
            with patch.object(vault, "set_password", side_effect=fail), self.assertRaises(OSError):
                account.put("openai", {"key": "fixture" * 1000})
            self.assertEqual(len(vault), 1)
            self.assertEqual(account.get("openai"), {"key": "previous"})
