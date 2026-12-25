# jsonfix: repair the JSON an AI chat hands you

أداة بتصلّح الـ JSON اللي بيرجّعه شات الذكاء الاصطناعي: بتشيل الكود فينس والنص حواليه، وبتصلّح علامات التنصيص والفاصلة الزايدة والكومنت و True/None، وبتقول لك شو غيّرت.

Chat models answer with JSON that is almost valid: wrapped in a code fence, single quotes, a trailing comma, a `// comment`, `True` and `None`. `jsonfix` repairs the parts that have exactly one sensible meaning, prints valid JSON, and lists every change it made. It never guesses: what it cannot repair is reported as an error.

**[Try it in the browser](https://shakra000.github.io/shakra-python-jsonfix/)** — paste the whole answer, nothing is uploaded, no account, no key.

## Use it

```bash
python3 jsonfix.py reply.txt              # read a file
cat reply.txt | python3 jsonfix.py        # or a pipe
python3 jsonfix.py reply.txt --out fixed.json
python3 jsonfix.py reply.txt --quiet      # only the JSON on stdout
```

What it repairs:

| Problem | What it does |
|---|---|
| A markdown code fence | Removes the fence, keeps the JSON |
| Text before or after the JSON | Cuts to the first `{` or `[` and the last `}` or `]` |
| `'single quotes'`, curly quotes | Turns them into JSON strings, keeping escapes and apostrophes |
| `//` and `/* */` comments | Removes them, since JSON does not allow comments |
| A trailing comma before `}` or `]` | Removes it |
| A key with no quotes | Puts the quotes on |
| `True`, `False`, `None`, `NaN`, `Infinity` | `true`, `false`, `null` |

## What this does not do

- It only repairs what has exactly one sensible meaning. A missing bracket, a dropped field or an invented value is not something it can know, so it stops with the parser's message instead of guessing.
- It does not know whether the content is right. Valid JSON can still be the wrong answer.
- It does not check your schema or types. A number the model wrote as a string stays a string.
- The browser page uses the browser's JSON parser, so integers above 2^53 lose precision there. The Python tool keeps them exact.

## Tests

```bash
python3 tests/test_jsonfix.py     # the command line tool
node tests/jsonfix.test.cjs       # the same logic in the page
```

## Licence

MIT. Copyright (c) 2026 Majida Shakra.
