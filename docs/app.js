(function () {
  var input = document.getElementById('input');
  var output = document.getElementById('output');
  var summaryEl = document.getElementById('summary');
  var repairsEl = document.getElementById('repairs');
  var statusEl = document.getElementById('status');
  var copyBtn = document.getElementById('copy');
  var hintEl = document.getElementById('hint');

  var SAMPLE = [
    'Here is the JSON you asked for:',
    '',
    '```json',
    '{',
    "  'name': 'Cedar Studio',",
    "  'plan': 'pro',",
    "  'seats': 3,",
    "  'active': True,",
    "  'notes': None,   // no notes yet",
    "  'tags': ['a', 'b',],",
    '}',
    '```',
    '',
    'Let me know if you need anything else!'
  ].join('\n');

  function render() {
    var text = input.value;
    if (!text.trim()) {
      summaryEl.textContent = 'Nothing pasted yet.';
      repairsEl.innerHTML = '';
      output.value = '';
      statusEl.textContent = '';
      copyBtn.disabled = true;
      hintEl.textContent = 'Repairs are listed above, one line each, so you can see exactly what changed.';
      return;
    }

    var r = Jsonfix.repair(text);

    if (!r.ok) {
      summaryEl.textContent = 'Could not repair this.';
      repairsEl.innerHTML = '';
      output.value = '';
      copyBtn.disabled = true;
      statusEl.textContent = 'The parser still says: ' + r.error + '. A missing bracket or a cut-off answer cannot be repaired without guessing, so nothing was changed.';
      hintEl.textContent = 'Nothing to copy until the JSON can be read.';
      return;
    }

    output.value = r.repaired;
    copyBtn.disabled = false;

    if (r.repairs.length === 0) {
      summaryEl.textContent = 'Already valid JSON, nothing to repair.';
      repairsEl.innerHTML = '<li>No repairs needed. The text was valid JSON as it arrived.</li>';
    } else {
      var total = r.repairs.reduce(function (sum, item) { return sum + item.count; }, 0);
      summaryEl.textContent = total + (total === 1 ? ' change' : ' changes') + ' in ' + r.repairs.length + (r.repairs.length === 1 ? ' kind' : ' kinds');
      repairsEl.innerHTML = r.repairs.map(function (item) {
        return '<li>' + escapeHtml(item.label) + ' <strong>(' + item.count + ')</strong></li>';
      }).join('');
    }

    var notes = r.notes.slice();
    if (notes.length) statusEl.textContent = 'Note: ' + notes.join('; ') + '.';
    else statusEl.textContent = 'Checked: the repaired text parses as JSON.';
    hintEl.textContent = 'Repairs are listed above, one line each, so you can see exactly what changed.';
  }

  function escapeHtml(s) {
    return String(s).replace(/[&<>"]/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c];
    });
  }

  document.getElementById('sample').addEventListener('click', function () {
    input.value = SAMPLE;
    render();
    input.focus();
  });

  document.getElementById('clear').addEventListener('click', function () {
    input.value = '';
    render();
    input.focus();
  });

  copyBtn.addEventListener('click', function () {
    var text = output.value;
    if (!text) return;
    function done() {
      copyBtn.textContent = 'Copied';
      setTimeout(function () { copyBtn.textContent = 'Copy the JSON'; }, 1600);
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(done, function () { output.select(); });
    } else {
      output.select();
    }
  });

  input.addEventListener('input', render);
  render();
})();
