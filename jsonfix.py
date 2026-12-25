#!/usr/bin/env python3
"""jsonfix: repair the JSON an AI chat hands you, and say what was wrong.

Chat models wrap JSON in prose and code fences, use single quotes, leave a
trailing comma, and write True and None instead of true and null. This reads
that text, repairs the parts that have exactly one sensible meaning, and prints
the JSON plus a list of what it changed. Anything it cannot repair is reported
as an error, never guessed at.

    python3 jsonfix.py reply.txt
    cat reply.txt | python3 jsonfix.py
    python3 jsonfix.py reply.txt --out fixed.json
"""

import argparse
import json
import re
import sys

SMART = {"\u201c": '"', "\u201d": '"', "\u2018": "'", "\u2019": "'"}
FENCE_RE = re.compile(r"```[a-zA-Z0-9_-]*[ \t]*\r?\n?")
WORD_RE = re.compile(r"[^\s{}\[\],:\"'/]+")
PUNCT = "{}[],:"


def strip_fences(text):
    if "```" not in text:
        return text, False
    cleaned = FENCE_RE.sub("\n", text)
    return cleaned, cleaned != text


def trim_to_json(text):
    first = last = -1
    for i, ch in enumerate(text):
        if ch in "{[" and first == -1:
            first = i
        if ch in "}]":
            last = i
    if first == -1 or last == -1 or last < first:
        return text, False
    cut = text[first:last + 1]
    return cut, cut != text.strip()


def tokenize(text):
    tokens = []
    problems = []
    i = 0
    n = len(text)
    while i < n:
        c = text[i]
        if c in " \t\r\n":
            i += 1
            continue
        if c == "/" and i + 1 < n and text[i + 1] == "/":
            end = text.find("\n", i)
            if end == -1:
                end = n
            tokens.append(("comment", text[i:end]))
            i = end
            continue
        if c == "/" and i + 1 < n and text[i + 1] == "*":
            end = text.find("*/", i + 2)
            if end == -1:
                problems.append("a /* comment is never closed")
                end = n - 2
            tokens.append(("comment", text[i:end + 2]))
            i = end + 2
            continue
        if c == '"' or c == "'" or c in SMART:
            quote = SMART.get(c, c)
            start = i
            out = []
            i += 1
            closed = False
            while i < n:
                ch = text[i]
                plain = SMART.get(ch, ch)
                if plain == "\\":
                    out.append(text[i])
                    if i + 1 < n:
                        out.append(text[i + 1])
                    i += 2
                    continue
                if plain == quote:
                    closed = True
                    i += 1
                    break
                if ch == "\n":
                    break
                out.append(ch)
                i += 1
            if not closed:
                problems.append("a string starting at character %d is never closed" % start)
            tokens.append(("string", "".join(out), quote))
            continue
        if c in PUNCT:
            tokens.append(("punct", c))
            i += 1
            continue
        m = WORD_RE.match(text, i)
        if m:
            tokens.append(("word", m.group(0)))
            i = m.end()
            continue
        tokens.append(("other", c))
        i += 1
    return tokens, problems


def quote_string(inner):
    out = []
    i = 0
    while i < len(inner):
        c = inner[i]
        if c == "\\":
            nx = inner[i + 1] if i + 1 < len(inner) else ""
            if nx == "'":
                out.append("'")
            else:
                out.append(c + nx)
            i += 2
            continue
        if c == '"':
            out.append('\\"')
            i += 1
            continue
        out.append(c)
        i += 1
    return '"' + "".join(out) + '"'


def repair(text):
    repairs = []

    def add(kind, label, count):
        if not count:
            return
        for item in repairs:
            if item["kind"] == kind:
                item["count"] += count
                return
        repairs.append({"kind": kind, "label": label, "count": count})

    text = "" if text is None else str(text)
    body, fenced = strip_fences(text)
    if fenced:
        add("fence", "removed the markdown code fence around the JSON", 1)
    body, trimmed = trim_to_json(body)
    if trimmed:
        add("prose", "removed the text around the JSON (before the first { or [, after the last } or ])", 1)

    tokens, problems = tokenize(body)
    counts = {"single": 0, "comments": 0, "python": 0, "bare": 0, "trailing": 0}
    out = []

    for index, tok in enumerate(tokens):
        kind = tok[0]
        raw = tok[1]
        nxt = tokens[index + 1] if index + 1 < len(tokens) else None

        if kind == "comment":
            counts["comments"] += 1
            continue

        if kind == "punct" and raw == ",":
            if nxt and nxt[0] == "punct" and nxt[1] in "}]":
                counts["trailing"] += 1
                continue
            out.append(",")
            continue

        if kind == "string":
            if len(tok) > 2 and tok[2] != '"':
                counts["single"] += 1
            out.append(quote_string(raw))
            continue

        if kind == "word":
            low = raw.lower()
            is_key = nxt is not None and nxt[0] == "punct" and nxt[1] == ":"
            if is_key and low not in ("true", "false", "null", "nan", "infinity", "-infinity"):
                counts["bare"] += 1
                out.append(quote_string(raw))
                continue
            if low in ("true", "false"):
                if raw != low:
                    counts["python"] += 1
                out.append(low)
                continue
            if low == "null":
                out.append("null")
                continue
            if low in ("none", "nil", "nan", "infinity", "-infinity"):
                counts["python"] += 1
                out.append("null")
                continue
            out.append(raw)
            continue

        out.append(raw)

    add("single-quotes", "turned single-quoted strings into double-quoted strings", counts["single"])
    add("comments", "removed comments, which JSON does not allow", counts["comments"])
    add("python-literals", "turned Python values (True, False, None, NaN) into true, false, null", counts["python"])
    add("bare-keys", "put quotes around keys that had none", counts["bare"])
    add("trailing-commas", "removed commas before a closing } or ]", counts["trailing"])

    repaired_text = " ".join(out)
    value = None
    error = None
    try:
        value = json.loads(repaired_text)
    except Exception as exc:  # noqa: BLE001 - the message is the point
        error = str(exc)

    return {
        "ok": error is None,
        "value": value,
        "repaired": json.dumps(value, indent=2, ensure_ascii=False) if error is None else repaired_text,
        "repairs": repairs,
        "notes": problems,
        "error": error,
        "changed": bool(repairs),
    }


def main(argv=None):
    ap = argparse.ArgumentParser(description="Repair the JSON an AI chat hands you.")
    ap.add_argument("file", nargs="?", help="file to read (default: standard input)")
    ap.add_argument("--out", help="write the repaired JSON to this file")
    ap.add_argument("--quiet", action="store_true", help="print only the repaired JSON")
    args = ap.parse_args(argv)

    if args.file:
        try:
            with open(args.file, "r", encoding="utf-8", errors="replace") as fh:
                text = fh.read()
        except OSError as exc:
            print("cannot read %s: %s" % (args.file, exc), file=sys.stderr)
            return 2
    else:
        text = sys.stdin.read()

    result = repair(text)

    if not result["ok"]:
        print("I could not repair this: %s" % result["error"], file=sys.stderr)
        for note in result["notes"]:
            print("note: " + note, file=sys.stderr)
        return 1

    if args.out:
        with open(args.out, "w", encoding="utf-8") as fh:
            fh.write(result["repaired"] + "\n")
        if not args.quiet:
            print("wrote %s" % args.out, file=sys.stderr)

    if not args.quiet:
        print(result["repaired"])
        if result["repairs"]:
            print("", file=sys.stderr)
            print("What I changed:", file=sys.stderr)
            for item in result["repairs"]:
                print("  - %s (%d)" % (item["label"], item["count"]), file=sys.stderr)
        else:
            print("Nothing to repair: that was already valid JSON.", file=sys.stderr)
    return 0


if __name__ == "__main__":
    sys.exit(main())
