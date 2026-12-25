import json
import os
import sys
import unittest

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import jsonfix  # noqa: E402

SAMPLE = """Here is the JSON you asked for:

```json
{
  'name': 'Cedar Studio',
  'plan': 'pro',
  'seats': 3,
  'active': True,
  'notes': None,   // no notes yet
  'tags': ['a', 'b',],
}
```

Let me know if you need anything else!"""


class TestRepair(unittest.TestCase):
    def test_sample_repairs(self):
        self.assertTrue(jsonfix.repair(SAMPLE)["ok"])

    def test_sample_value(self):
        self.assertEqual(jsonfix.repair(SAMPLE)["value"], {
            "name": "Cedar Studio", "plan": "pro", "seats": 3,
            "active": True, "notes": None, "tags": ["a", "b"],
        })

    def kinds(self, text):
        return {r["kind"]: r["count"] for r in jsonfix.repair(text)["repairs"]}

    def test_sample_counts(self):
        k = self.kinds(SAMPLE)
        self.assertEqual(k["fence"], 1)
        self.assertEqual(k["prose"], 1)
        self.assertEqual(k["single-quotes"], 10)
        self.assertEqual(k["python-literals"], 2)
        self.assertEqual(k["comments"], 1)
        self.assertEqual(k["trailing-commas"], 2)

    def test_clean_json_untouched(self):
        r = jsonfix.repair('{"a": 1, "b": [1, 2]}')
        self.assertTrue(r["ok"])
        self.assertEqual(r["repairs"], [])
        self.assertFalse(r["changed"])

    def test_bare_keys(self):
        r = jsonfix.repair('{name: "Cedar Studio", seats: 3}')
        self.assertEqual(r["value"], {"name": "Cedar Studio", "seats": 3})
        self.assertEqual(self.kinds('{name: 1}')["bare-keys"], 1)

    def test_curly_quotes(self):
        self.assertEqual(jsonfix.repair('{\u201cname\u201d: \u201cCedar\u201d}')["value"], {"name": "Cedar"})

    def test_escaped_quote_kept(self):
        self.assertEqual(jsonfix.repair('{"quote": "he said \\"hi\\""}')["value"], {"quote": 'he said "hi"'})

    def test_apostrophe_kept(self):
        self.assertEqual(jsonfix.repair("{'note': 'it\\'s fine'}")["value"], {"note": "it's fine"})

    def test_block_comment(self):
        self.assertEqual(jsonfix.repair('{/* why */ "a": 1}')["value"], {"a": 1})

    def test_nan_becomes_null(self):
        self.assertEqual(jsonfix.repair('{"score": NaN}')["value"], {"score": None})

    def test_unrepairable(self):
        r = jsonfix.repair('{"a": 1, "b": }')
        self.assertFalse(r["ok"])
        self.assertTrue(r["error"])

    def test_empty(self):
        self.assertFalse(jsonfix.repair("")["ok"])

    def test_array(self):
        self.assertEqual(jsonfix.repair("[{'id': 1}, {'id': 2},]")["value"], [{"id": 1}, {"id": 2}])

    def test_big_number_kept_exactly(self):
        r = jsonfix.repair('{"id": 9007199254740993}')
        self.assertEqual(r["value"]["id"], 9007199254740993)


class TestCli(unittest.TestCase):
    def test_cli_on_a_file(self):
        import io
        import tempfile
        from contextlib import redirect_stderr, redirect_stdout
        with tempfile.NamedTemporaryFile("w", suffix=".txt", delete=False) as fh:
            fh.write("{'a': 1, 'b': True,}")
            path = fh.name
        out, err = io.StringIO(), io.StringIO()
        with redirect_stdout(out), redirect_stderr(err):
            code = jsonfix.main([path])
        os.unlink(path)
        self.assertEqual(code, 0)
        self.assertIn('"a": 1', out.getvalue())
        self.assertIn("What I changed", err.getvalue())


if __name__ == "__main__":
    unittest.main(verbosity=2)
