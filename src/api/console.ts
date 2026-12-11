/**
 * Small web console for the Skill engine. It talks to the same JSON API that
 * the Android app uses, so it is a real client and not a mock.
 */

export const CONSOLE_HTML = `<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>AIVideoStudio Skills Console</title>
<style>
  :root { color-scheme: dark; --bg:#0b0f14; --panel:#131a23; --line:#22303f; --text:#e6edf3; --muted:#8b9bb0; --accent:#4cc2ff; --ok:#3ddc97; --bad:#ff6b6b; }
  * { box-sizing: border-box; }
  body { margin:0; font-family: ui-sans-serif, system-ui, -apple-system, "Segoe UI", sans-serif; background:var(--bg); color:var(--text); }
  header { padding:20px 24px; border-bottom:1px solid var(--line); display:flex; gap:16px; align-items:baseline; flex-wrap:wrap; }
  h1 { font-size:18px; margin:0; }
  header span { color:var(--muted); font-size:13px; }
  main { display:grid; grid-template-columns: 1.4fr 1fr; gap:16px; padding:16px 24px 40px; }
  @media (max-width: 900px) { main { grid-template-columns: 1fr; } }
  section { background:var(--panel); border:1px solid var(--line); border-radius:12px; padding:16px; }
  h2 { font-size:13px; text-transform:uppercase; letter-spacing:.08em; color:var(--muted); margin:0 0 12px; }
  form { display:flex; gap:8px; }
  input[type=text] { flex:1; padding:12px; border-radius:8px; border:1px solid var(--line); background:#0d141c; color:var(--text); font-size:14px; }
  button { padding:12px 16px; border-radius:8px; border:1px solid #2b4356; background:#17313f; color:var(--text); cursor:pointer; font-size:14px; }
  button:hover { border-color:var(--accent); }
  button.ghost { background:transparent; font-size:12px; padding:6px 10px; }
  .examples { display:flex; flex-wrap:wrap; gap:6px; margin-top:12px; }
  #log { display:flex; flex-direction:column; gap:10px; margin-top:16px; }
  .msg { border:1px solid var(--line); border-radius:10px; padding:12px; background:#0d141c; }
  .msg .cmd { color:var(--muted); font-size:12px; margin-bottom:6px; }
  .msg .status { font-size:11px; text-transform:uppercase; letter-spacing:.06em; padding:2px 8px; border-radius:999px; border:1px solid currentColor; margin-right:8px; }
  .executed { color:var(--ok); } .rejected, .unknown, .approval_required { color:var(--bad); } .clarify { color:#ffd166; } .dry_run { color:var(--accent); }
  .summary { font-size:14px; margin-bottom:6px; }
  details { margin-top:8px; } summary { cursor:pointer; color:var(--muted); font-size:12px; } pre { white-space:pre-wrap; font-size:12px; color:#b9c8d8; margin:8px 0 0; }
  dl { display:grid; grid-template-columns:auto 1fr; gap:4px 12px; font-size:13px; margin:0; } dt { color:var(--muted); } dd { margin:0; }
  .badge { display:inline-block; font-size:11px; padding:2px 8px; border-radius:999px; background:#17313f; border:1px solid #2b4356; margin:0 4px 4px 0; }
  .hint { color:var(--muted); font-size:12px; margin-top:8px; line-height:1.5; }
</style>
</head>
<body>
<header>
  <h1>AIVideoStudio Skills Console</h1>
  <span id="meta">memuat…</span>
</header>
<main>
  <section>
    <h2>Perintah bahasa alami</h2>
    <form id="form">
      <input id="text" type="text" autocomplete="off" placeholder='Contoh: "bikin video ini lebih cinematic"' />
      <button type="submit">Jalankan</button>
    </form>
    <div class="examples" id="examples"></div>
    <div id="log"></div>
  </section>
  <section>
    <h2>Project</h2>
    <dl id="project"></dl>
    <h2 style="margin-top:20px">Izin aktif</h2>
    <div id="permissions"></div>
    <h2 style="margin-top:20px">Provider AI</h2>
    <div id="providers"></div>
    <p class="hint">AI generation hanya berjalan setelah provider dan API key dikonfigurasi lewat variabel AIVS_AI_*.</p>
    <div style="margin-top:16px; display:flex; gap:8px; flex-wrap:wrap">
      <button class="ghost" id="refresh">Muat ulang data</button>
      <button class="ghost" id="undo">Undo</button>
      <button class="ghost" id="save">Simpan project</button>
    </div>
  </section>
</main>
<script>
const EXAMPLES = [
  'Bikin video ini lebih cinematic',
  'Potong bagian awal sedikit',
  'Kasih efek slowmo di bagian ini',
  'Bikin transisinya lebih halus',
  'Naikin brightness tapi jangan terlalu terang',
  'Ikuti beat musiknya',
  'Tambahin subtitle otomatis',
  'Buat seperti video TikTok',
  'Undo perubahan terakhir',
  'Simpan project ini'
];
const el = (id) => document.getElementById(id);
const log = el('log');
el('examples').innerHTML = EXAMPLES.map((e) => '<button class="ghost" data-cmd="' + e + '">' + e + '</button>').join('');
el('examples').addEventListener('click', (event) => {
  const cmd = event.target.dataset ? event.target.dataset.cmd : undefined;
  if (cmd) { el('text').value = cmd; runCommand(cmd); }
});

async function api(path, options) {
  const response = await fetch(path, options);
  const body = await response.json().catch(() => ({ ok: false, status: 'error', message: 'Respons bukan JSON.' }));
  return { status: response.status, body };
}

async function refresh() {
  const [health, project] = await Promise.all([api('/api/health'), api('/api/project')]);
  const h = health.body;
  el('meta').textContent = h.ok ? h.skills + ' skill · ' + h.hostCapabilities.length + ' kapabilitas host' : 'API tidak siap';
  const badges = (h.permissions || []).map((p) => '<span class="badge">' + p + '</span>').join('');
  el('permissions').innerHTML = badges || '<span class="hint">Tidak ada izin.</span>';
  const providers = (h.aiProviders || []).length === 0
    ? '<span class="hint">Belum ada provider AI yang terkonfigurasi.</span>'
    : h.aiProviders.map((p) => '<span class="badge">' + p.name + (p.configured ? '' : ' (belum dikonfigurasi)') + '</span>').join('');
  el('providers').innerHTML = providers;
  const p = project.body.project;
  if (p) {
    const clips = p.tracks.reduce((sum, t) => sum + t.clips.length, 0);
    el('project').innerHTML =
      '<dt>Nama</dt><dd>' + p.name + '</dd>' +
      '<dt>Revisi</dt><dd>' + p.revision + '</dd>' +
      '<dt>Frame</dt><dd>' + p.settings.width + '×' + p.settings.height + ' (' + p.settings.aspectRatio + ')</dd>' +
      '<dt>FPS</dt><dd>' + p.settings.fps + '</dd>' +
      '<dt>Klip</dt><dd>' + clips + '</dd>' +
      '<dt>Subtitle</dt><dd>' + p.subtitles.cues.length + '</dd>' +
      '<dt>Beat</dt><dd>' + p.beats.length + '</dd>' +
      '<dt>Preset</dt><dd>' + (p.appliedPresets.join(', ') || '-') + '</dd>';
  }
}

function render(outcome) {
  const box = document.createElement('div');
  box.className = 'msg';
  const status = outcome.status || 'error';
  const verdicts = outcome.record && outcome.record.verifications
    ? outcome.record.verifications.map((v) => (v.passed ? '✓ ' : '✗ ') + v.description).join('\\n')
    : '';
  box.innerHTML =
    '<div class="cmd">' + (outcome.utterance || '') + '</div>' +
    '<div><span class="status ' + status + '">' + status + '</span><span class="summary">' + (outcome.message || '') + '</span></div>' +
    (outcome.question ? '<div style="margin-top:6px">' + outcome.question + (outcome.options ? ' (' + outcome.options.join(' / ') + ')' : '') + '</div>' : '') +
    '<details><summary>Detail teknis</summary><pre>' + JSON.stringify(outcome, null, 2).replace(/</g, '&lt;') + '</pre></details>';
  log.prepend(box);
  if (verdicts) console.debug(verdicts);
}

async function runCommand(text) {
  const result = await api('/api/command', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text }) });
  render(result.body);
  refresh();
}

el('form').addEventListener('submit', (event) => {
  event.preventDefault();
  const text = el('text').value.trim();
  if (text) runCommand(text);
});
el('refresh').addEventListener('click', refresh);
el('undo').addEventListener('click', async () => {
  const result = await api('/api/command', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'undo' }) });
  render(result.body); refresh();
});
el('save').addEventListener('click', async () => {
  const result = await api('/api/command', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'simpan project ini' }) });
  render(result.body); refresh();
});
refresh();
</script>
</body>
</html>`;
