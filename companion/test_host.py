import io
import json
import struct
import unittest
from unittest.mock import patch, Mock
import account
from account import Failure
from host import read_frame, manifest_path
from providers import discover, validate, offers

MESSAGE = dict(site="shop.example", region="US", provider="openai", codes=[])
URL = "https://shop.example/deals"
LINE = "PUBLIC|Orders above $40|" + URL


class CompanionTests(unittest.TestCase):
    def test_native(self):
        raw = json.dumps(MESSAGE).encode()
        self.assertEqual(MESSAGE, read_frame(io.BytesIO(struct.pack("=I", len(raw)) + raw)))
        for length in (0, 9000, 5):
            with self.assertRaises(Failure):
                read_frame(io.BytesIO(struct.pack("=I", length)))
        self.assertTrue(manifest_path("chrome").is_absolute())

    def test_callback_and_grants(self):
        for query in ({"state": "other"}, {"state": "ok", "error": "access_denied"},
                      {"state": "ok", "client_id": "wrong"}):
            with self.assertRaises(Failure):
                account.check_callback(query, "ok", "saved")
        self.assertEqual(account.check_callback(dict(state="ok", code="abc"), "ok", "saved"), ("saved", "abc"))
        with self.assertRaises(Failure):
            account.save_session(dict(scope="openid"), "id", "sub")

    def test_revoke(self):
        fake = Mock()
        fake.get_password.return_value = json.dumps(dict(refresh="fake", client_id="id"))
        with patch("account.vault", return_value=fake), patch("account.request", side_effect=OSError):
            with self.assertRaises(OSError):
                account.disconnect("chatgpt")
        fake.delete_password.assert_called_once()

    def test_private_data(self):
        for extra in [dict(cart="private"), dict(site=URL), dict(codes=["SECRET"]), dict(provider="unknown")]:
            with self.assertRaises(Failure):
                validate({**MESSAGE, **extra})
        self.assertFalse(offers(LINE, set(), "shop.example", "US"))
        self.assertFalse(offers(LINE, {URL}, "other.example", "US"))

    @patch("providers.get")
    @patch("providers.request")
    def test_providers(self, request, get):
        get.return_value = {}
        with self.assertRaises(Failure):
            discover(MESSAGE)
        request.assert_not_called()
        get.return_value = {"model": "fixture", "key": "fake"}
        request.return_value = {"output": []}
        with self.assertRaises(Failure):
            discover(MESSAGE)
        request.return_value = {"output": [{"type": "message", "content": [
            {"text": LINE, "annotations": [{"type": "url_citation", "url": URL}]}]}]}
        self.assertEqual(discover(MESSAGE)["offers"][0]["code"], "PUBLIC")
        request.return_value = {"content": [{"type": "web_search_tool_result", "content": [{"url": URL}]},
                                           {"type": "text", "text": LINE}]}
        self.assertEqual(discover({**MESSAGE, "provider": "claude"})["offers"][0]["code"], "PUBLIC")
        for provider in ("ollama", "gemini"):
            request.return_value = {"message": {"content": '["B"]'},
                                    "candidates": [{"content": {"parts": [{"text": '["B"]'}]}}]}
            result = discover({**MESSAGE, "provider": provider, "codes": ["A", "B"]})
            self.assertEqual(result["order"], ["B", "A"])


class NetworkErrors(unittest.TestCase):
    def test_denial_and_throttling_do_not_surface_raw_errors(self):
        for status, expected in ((401, "Access denied"), (403, "Access denied"), (429, "Rate")):
            opener = Mock()
            opener.open.side_effect = account.HTTPError(URL, status, "private provider detail", {}, None)
            with patch("account.urllib.request.build_opener", return_value=opener):
                with self.assertRaisesRegex(Failure, expected) as caught:
                    account.request(URL, {"query": "fixture"})
                self.assertNotIn("private", str(caught.exception))
                self.assertEqual(opener.open.call_count, 1)

    def test_plan_search_requires_a_listed_model_and_streamed_citations(self):
        with patch("providers.get", return_value={"client_id": "id"}), \
             patch("providers.access", return_value="fixture"), patch("providers.request") as request:
            request.return_value = {"models": []}
            with self.assertRaisesRegex(Failure, "eligible"):
                discover({**MESSAGE, "provider": "chatgpt"})
            request.side_effect = [
                {"models": [{"slug": "fixture", "visibility": "list"}]},
                {"output": [{"type": "message", "content": [
                    {"text": LINE, "annotations": [{"type": "url_citation", "url": URL}]}]}]},
            ]
            self.assertEqual(discover({**MESSAGE, "provider": "chatgpt"})["offers"][0]["code"], "PUBLIC")
            body = request.call_args.args[1]
            self.assertFalse(body["store"])
            self.assertTrue(body["stream"])
            self.assertTrue(request.call_args.kwargs["stream"])


if __name__ == "__main__":
    unittest.main()
