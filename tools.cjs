const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const BLOCKED = ['SAVE', 'DELETE', 'ACTIVATE', 'TRANSPORT'];
const ROOT = __dirname;

function runVbs(file, args = []) {
  try {
    const scriptPath = path.join(ROOT, 'scripts', file);
    const target = fs.existsSync(scriptPath) ? scriptPath : path.join(ROOT, file);
    const out = execFileSync('cscript', ['//nologo', target, ...args], {
      encoding: 'utf8',
      timeout: 15000
    }).trim();
    return { ok: true, output: out };
  } catch (err) {
    return { ok: false, error: (err.stdout || err.message || String(err)).trim() };
  }
}

function parseEditorOutput(raw) {
  const text = String(raw || '').trim();
  const start = text.indexOf('---SOURCE_START---');
  const end = text.indexOf('---SOURCE_END---');
  const source = start !== -1
    ? (end !== -1 ? text.slice(start + 18, end).trim() : text.slice(start + 18).trim())
    : '';
  return { hasEditor: source.length > 0, source };
}

function parseScreenHeader(raw) {
  const firstLine = String(raw || '').split(/\r?\n/)[0] || '';
  const parts = Object.fromEntries(
    firstLine
      .split('|')
      .map((p) => p.split(':'))
      .filter(([k, v]) => k && v)
      .map(([k, v]) => [k.trim().toLowerCase(), v.trim()])
  );
  return parts;
}

function read_screen() {
  const custom = runVbs('test_sap.vbs');
  if (custom.ok) return { ok: true, source: 'test_sap.vbs', raw: custom.output };

  const editor = runVbs('read_Editor.vbs');
  if (!editor.ok) return { ok: false, error: editor.error };

  const meta = parseScreenHeader(editor.output);
  return {
    ok: true,
    source: 'read_Editor.vbs (header fallback)',
    program: meta.prog || '',
    tcode: meta.tcode || '',
    screen: meta.screen || ''
  };
}

function read_source() {
  const res = runVbs('read_Editor.vbs');
  if (!res.ok) return { ok: false, error: res.error };
  const parsed = parseEditorOutput(res.output);
  return { ok: parsed.hasEditor, source: parsed.source, raw: res.output };
}

function open_tcode(tcode) {
  const code = String(tcode || '').toUpperCase().replace(/[^A-Z0-9_]/g, '');
  if (!code) return { ok: false, error: 'Missing T-code' };
  if (BLOCKED.some((b) => code.includes(b))) {
    return { ok: false, blocked: true, error: `Blocked for safety: ${code}` };
  }
  return runVbs('open_tcode.vbs', [code]);
}

function take_screenshot() {
  const outPath = path.join(process.env.TEMP || '.', 'sap_screen.png');
  const psScript = path.join(ROOT, 'capture_sap_png.ps1');
  if (!fs.existsSync(psScript)) return { ok: false, error: 'capture_sap_png.ps1 not found' };
  try {
    execFileSync('powershell', ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-File', psScript, '-OutPath', outPath], {
      encoding: 'utf8',
      timeout: 20000
    });
    return fs.existsSync(outPath) ? { ok: true, path: outPath } : { ok: false, error: 'PNG not created' };
  } catch (err) {
    return { ok: false, error: (err.stderr || err.stdout || err.message || String(err)).trim() };
  }
}

if (require.main === module) {
  const cmd = process.argv[2] || 'read_screen';
  const arg = process.argv[3];
  const map = { read_screen, read_source, open_tcode, take_screenshot };
  const fn = map[cmd];
  console.log(JSON.stringify(fn ? fn(arg) : { ok: false, error: `Unknown tool: ${cmd}` }, null, 2));
}

module.exports = { BLOCKED, read_screen, read_source, open_tcode, take_screenshot };