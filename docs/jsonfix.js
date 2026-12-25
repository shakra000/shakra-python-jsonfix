/* jsonfix: repair the JSON an AI chat hands you, and say what was wrong.
   Pure functions, no DOM: the same file runs in the page and in the tests. */
(function (root) {
  var SMART = { '\u201c': '"', '\u201d': '"', '\u2018': "'", '\u2019': "'" };

  function stripFences(text) {
    var s = String(text == null ? '' : text);
    if (s.indexOf('```') === -1) return { text: s, changed: false };
    var cleaned = s.replace(/```[a-zA-Z0-9_-]*[ \t]*\r?\n?/g, '\n');
    if (cleaned === s) return { text: s, changed: false };
    return { text: cleaned, changed: true };
  }

  function trimToJson(text) {
    var s = text;
    var first = -1, last = -1, opens = 0, closes = 0;
    for (var i = 0; i < s.length; i++) {
      var c = s[i];
      if (c === '{' || c === '[') { if (first === -1) first = i; opens++; }
      else if (c === '}' || c === ']') { last = i; closes++; }
    }
    if (first === -1 || last === -1 || last < first) return { text: s, changed: false };
    var cut = s.slice(first, last + 1);
    return { text: cut, changed: cut.length !== s.trim().length };
  }

  function tokenize(text) {
    var tokens = [];
    var i = 0;
    var n = text.length;
    var problems = [];

    while (i < n) {
      var c = text[i];

      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') { i++; continue; }

      if (c === '/' && text[i + 1] === '/') {
        var endLine = text.indexOf('\n', i);
        if (endLine === -1) endLine = n;
        tokens.push({ type: 'comment', raw: text.slice(i, endLine) });
        i = endLine;
        continue;
      }
      if (c === '/' && text[i + 1] === '*') {
        var endBlock = text.indexOf('*/', i + 2);
        if (endBlock === -1) { problems.push('a /* comment is never closed'); endBlock = n - 2; }
        tokens.push({ type: 'comment', raw: text.slice(i, endBlock + 2) });
        i = endBlock + 2;
        continue;
      }

      if (c === '"' || c === "'" || SMART[c]) {
        var quote = SMART[c] || c;
        var start = i;
        var out = '';
        i++;
        var closed = false;
        while (i < n) {
          var ch = text[i];
          var plain = SMART[ch] || ch;
          if (plain === '\\') {
            out += text[i] + (text[i + 1] === undefined ? '' : text[i + 1]);
            i += 2;
            continue;
          }
          if (plain === quote) { closed = true; i++; break; }
          if (ch === '\n') { break; }
          out += ch;
          i++;
        }
        if (!closed) problems.push('a string starting at character ' + start + ' is never closed');
        tokens.push({ type: 'string', raw: out, quote: quote, start: start });
        continue;
      }

      if ('{}[],:'.indexOf(c) !== -1) {
        tokens.push({ type: 'punct', raw: c });
        i++;
        continue;
      }

      var wordMatch = text.slice(i).match(/^[^\s{}[\],:"'\/]+/);
      if (wordMatch) {
        tokens.push({ type: 'word', raw: wordMatch[0] });
        i += wordMatch[0].length;
        continue;
      }

      tokens.push({ type: 'other', raw: c });
      i++;
    }
    return { tokens: tokens, problems: problems };
  }

  function quoteString(inner) {
    var out = '';
    var i = 0;
    while (i < inner.length) {
      var c = inner[i];
      if (c === '\\') {
        var nx = inner[i + 1];
        if (nx === "'") { out += "'"; i += 2; continue; }
        out += c + (nx === undefined ? '' : nx);
        i += 2;
        continue;
      }
      if (c === '"') { out += '\\"'; i++; continue; }
      out += c;
      i++;
    }
    return '"' + out + '"';
  }

  function repair(text) {
    var repairs = [];
    var notes = [];

    function add(kind, label, count) {
      if (!count) return;
      var found = null;
      for (var i = 0; i < repairs.length; i++) if (repairs[i].kind === kind) found = repairs[i];
      if (found) found.count += count;
      else repairs.push({ kind: kind, label: label, count: count });
    }

    var fenced = stripFences(text);
    if (fenced.changed) add('fence', 'removed the markdown code fence around the JSON', 1);

    var trimmed = trimToJson(fenced.text);
    if (trimmed.changed) add('prose', 'removed the text around the JSON (before the first { or [, after the last } or ])', 1);

    var tok = tokenize(trimmed.text);
    var tokens = tok.tokens;
    var singleQuotes = 0, smartQuotes = 0, comments = 0, pyLiterals = 0, bareKeys = 0, trailingCommas = 0;

    var out = [];
    for (var i = 0; i < tokens.length; i++) {
      var t = tokens[i];
      var next = tokens[i + 1];

      if (t.type === 'comment') { comments++; continue; }

      if (t.type === 'punct' && t.raw === ',') {
        if (next && next.type === 'punct' && (next.raw === '}' || next.raw === ']')) { trailingCommas++; continue; }
        out.push(',');
        continue;
      }

      if (t.type === 'string') {
        if (t.quote === "'") singleQuotes++;
        if (t.quote !== '"' && SMART[t.quote] === undefined && t.quote !== "'") smartQuotes++;
        out.push(quoteString(t.raw));
        continue;
      }

      if (t.type === 'word') {
        var w = t.raw;
        var asKey = next && next.type === 'punct' && next.raw === ':';
        if (asKey) {
          if (/^(true|false|null|nan|infinity|-infinity)$/i.test(w) === false) {
            bareKeys++;
            out.push(quoteString(w));
            continue;
          }
        }
        if (/^(true|false)$/i.test(w)) { if (w !== w.toLowerCase()) pyLiterals++; out.push(w.toLowerCase()); continue; }
        if (/^(null)$/i.test(w)) { out.push('null'); continue; }
        if (/^(none|nil)$/i.test(w)) { pyLiterals++; out.push('null'); continue; }
        if (/^(nan|infinity|-infinity)$/i.test(w)) { pyLiterals++; out.push('null'); continue; }
        if (/^(True|False)$/.test(w)) { pyLiterals++; out.push(w.toLowerCase()); continue; }
        if (/^None$/.test(w)) { pyLiterals++; out.push('null'); continue; }
        out.push(w);
        continue;
      }

      out.push(t.raw);
    }

    add('single-quotes', "turned single-quoted strings into double-quoted strings", singleQuotes);
    add('smart-quotes', 'turned curly quotes into straight quotes', smartQuotes);
    add('comments', 'removed comments, which JSON does not allow', comments);
    add('python-literals', 'turned Python values (True, False, None, NaN) into true, false, null', pyLiterals);
    add('bare-keys', 'put quotes around keys that had none', bareKeys);
    add('trailing-commas', 'removed commas before a closing } or ]', trailingCommas);

    var repaired = out.join(' ');
    var value = null;
    var error = null;
    try {
      value = JSON.parse(repaired);
    } catch (e) {
      error = e && e.message ? e.message : String(e);
    }

    for (var p = 0; p < tok.problems.length; p++) notes.push(tok.problems[p]);

    return {
      ok: error === null,
      value: value,
      repaired: error === null ? JSON.stringify(value, null, 2) : repaired,
      repairs: repairs,
      notes: notes,
      error: error,
      changed: repairs.length > 0
    };
  }

  var api = { repair: repair, tokenize: tokenize, stripFences: stripFences, trimToJson: trimToJson };

  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Jsonfix = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
