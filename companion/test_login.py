"""Exercise the real loopback handler and token validation against an offline issuer."""
import base64
import hashlib
import threading
import time
import unittest
import urllib.parse
import urllib.request
from unittest.mock import patch

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa

import account
from test_storage import Vault


class SignInTests(unittest.TestCase):
    def setUp(self):
        self.vault = Vault()
        self.key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
        self.previous = None
        self.invalid_nonce = False
        self.enterContext(patch("account.vault", return_value=self.vault))
        self.enterContext(patch("account.webbrowser.open", side_effect=self.authorize))
        self.enterContext(patch("account.request", side_effect=self.respond))

    def authorize(self, url):
        self.assertTrue(url.startswith(account.AUTH + "authorize?"))
        fields = dict(urllib.parse.parse_qsl(urllib.parse.urlsplit(url).query))
        self.assertTrue(fields["redirect_uri"].startswith("http://127.0.0.1:"))
        self.assertEqual(fields["code_challenge_method"], "S256")
        self.assertNotIn("code_verifier", fields)
        self.assertNotIn("id_token_hint", fields)
        result = dict(state=fields["state"], code="fixture")
        if self.previous:
            self.assertEqual(fields["client_id"], "issued")
            self.assertNotIn("agent_name_hint", fields)
            self.assertEqual(fields["ext_agent_host_id"], self.previous["ext_agent_host_id"])
            for name in ("nonce", "state", "code_challenge"):
                self.assertNotEqual(fields[name], self.previous[name])
        else:
            self.assertEqual(fields["client_id"], "dynamic_agent_client")
            result["client_id"] = "issued"
        self.previous = fields
        callback = fields["redirect_uri"] + "?" + urllib.parse.urlencode(result)

        def visit():
            opener = urllib.request.build_opener(urllib.request.ProxyHandler({}))
            with opener.open(callback, timeout=5) as response:
                response.read()

        thread = threading.Thread(target=visit, daemon=True)
        thread.start()
        self.addCleanup(thread.join, 6)
        return True

    def respond(self, url, data=None, form=False):
        if url == account.ISSUER + "/.well-known/jwks.json":
            jwk = jwt.algorithms.RSAAlgorithm.to_jwk(self.key.public_key(), as_dict=True)
            return {"keys": [dict(jwk, kid="fixture", alg="RS256")]}
        self.assertEqual(url, account.AUTH + "oauth/token")
        self.assertTrue(form)
        self.assertEqual(data["client_id"], "issued")
        self.assertEqual(data["redirect_uri"], self.previous["redirect_uri"])
        digest = hashlib.sha256(data["code_verifier"].encode()).digest()
        self.assertEqual(base64.urlsafe_b64encode(digest).decode().rstrip("="),
                         self.previous["code_challenge"])
        claims = dict(iss=account.ISSUER, aud="issued", sub="user", exp=int(time.time())+600,
                      nonce="wrong" if self.invalid_nonce else self.previous["nonce"])
        token = jwt.encode(claims, self.key, algorithm="RS256", headers={"kid": "fixture"})
        return dict(scope="resource.invoke " + account.PLAN, id_token=token,
                    access_token="fixture", refresh_token="fixture", expires_in=600)

    def test_registration_and_reauthorization(self):
        account.login()
        self.assertEqual(account.access(), "fixture")
        account.login()
        self.invalid_nonce = True
        with self.assertRaises(account.Failure):
            account.login()
        self.assertEqual(account.access(), "fixture")

    def test_insufficient_scope_blocks_refresh(self):
        with patch("account.get", return_value=dict(scope="resource.invoke " + account.PLAN, client_id="id",
                                                    expires=0, refresh="fixture", sub="user")), \
             patch("account.grant", return_value={"scope": "openid"}):
            with self.assertRaises(account.Failure):
                account.access()
