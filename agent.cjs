const readline = require('readline');
const fs = require('fs');
const path = require('path');
const { BLOCKED, read_screen, read_source, open_tcode } = require('./tools.cjs');
const { createMaskSession } = require('./mask.cjs');
const { detectPlaybook, PLAYBOOKS } = require('./playbooks.cjs');

function loadDotEnvFallback() {
  const envPath = path.join(__dirname, '.env');
  if (fs.existsSync(envPath)) {
    const lines = fs.readFileSync(envPath, 'utf8').split(/\r?\n/);
    for (const line of lines) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex === -1) continue;
      const key = trimmed.slice(0, eqIndex).trim();
      let val = trimmed.slice(eqIndex + 1).trim();
      if (
        (val.startsWith('"') && val.endsWith('"')) ||
        (val.startsWith("'") && val.endsWith("'"))
      ) {
        val = val.slice(1, -1);
      }
      if (!process.env[key]) {
        process.env[key] = val;
      }
    }
  }
  if (!process.env.GEMINI_API_KEY) {
    process.env.GEMINI_API_KEY =
      process.env.GOOGLE_API_KEY ||
      process.env.geminiapikey ||
      process.env.GEMINIAPIKEY ||
      '';
  }
}

loadDotEnvFallback();

const MAX_STEPS = 5;

function askAllowCli(label) {
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  return new Promise((resolve) =>
    rl.question(`Allow ${label}? [y/N]: `, (ans) => {
      rl.close();
      resolve(ans.trim().toLowerCase() === 'y');
    })
  );
}

const MODEL = (process.env.GEMINI_TEXT_MODEL || 'gemini-flash-latest').replace(/^models\//, '').trim();
const FALLBACK_MODEL = 'gemini-3.5-flash-lite';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function callGeminiJson(apiKey, prompt) {
  const models = MODEL === FALLBACK_MODEL ? [MODEL] : [MODEL, FALLBACK_MODEL];
  let lastStatus = 0;

  for (const model of models) {
    const delays = [0, 2000];
    for (const delay of delays) {
      if (delay) await sleep(delay);
      const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
      const res = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey
        },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }]
        })
      });
      lastStatus = res.status;
      if (res.status === 503 || res.status === 429) continue;

      const data = await res.json().catch(() => ({}));
      const raw = data?.candidates?.[0]?.content?.parts?.map((p) => p.text || '').join('').trim() || '';
      const cleaned = raw.replace(/^```(?:json)?\s*|\s*```$/gi, '').trim();
      if (!res.ok || !cleaned) {
        return { action: 'done', answer: `API Error (HTTP ${res.status} on ${model}): ${data?.error?.message || 'Empty response'}` };
      }
      try {
        return JSON.parse(cleaned);
      } catch {
        return { action: 'done', answer: cleaned };
      }
    }
  }
  return { action: 'done', answer: `Model busy (HTTP ${lastStatus}) after retries.` };
}

async function runAgent({ prompt, orgList = [], approveFn = askAllowCli }) {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return { ok: false, output: 'Set GEMINI_API_KEY first (via setx).' };
  }

  const masker = createMaskSession(orgList);
  const playbookKey = detectPlaybook(prompt);
  const activePlaybook = playbookKey ? PLAYBOOKS[playbookKey] : null;
  const trace = [];
  let misses = 0;

  let screen = read_screen();
  let lastObservation = JSON.stringify(screen);

  for (let step = 1; step <= MAX_STEPS; step++) {
    const maskedObs = masker.mask(lastObservation);
    const maskedPrompt = masker.mask(prompt);

    const instruction = [
      'You are SAP Sathi, a strictly read-only SAP GUI helper.',
      'Never propose save, delete, activate, or transport actions.',
      `Step ${step}/${MAX_STEPS}.`,
      `User goal: ${maskedPrompt}`,
      activePlaybook
        ? `Active playbook (${playbookKey} - ${activePlaybook.title}): ${activePlaybook.promptHint} Steps: ${activePlaybook.steps.join(' -> ')}.`
        : 'Active playbook: none (general read-only investigation).',
      `Latest observation (masked): ${maskedObs}`,
      'Reply in JSON only with ONE of:',
      '{"action":"read_screen","reason":"..."}',
      '{"action":"read_source","reason":"..."}',
      '{"action":"open_tcode","tcode":"SM21","reason":"..."}',
      '{"action":"done","answer":"plain language summary using any tokens as-is"}'
    ].join('\n');

    const plan = await callGeminiJson(apiKey, instruction);

    if (plan.action === 'done' || !plan.action) {
      return {
        ok: true,
        playbook: playbookKey,
        output: masker.unmask(plan.answer || 'Done.'),
        maskedSummary: masker.summary(),
        trace
      };
    }

    if (plan.action === 'read_screen') {
      screen = read_screen();
      trace.push(`Step ${step}: read_screen -> ${screen.ok ? screen.tcode : 'error'}`);
      lastObservation = JSON.stringify(screen);
      misses = screen.ok ? 0 : misses + 1;
    } else if (plan.action === 'read_source') {
      const src = read_source();
      trace.push(`Step ${step}: read_source -> ${src.ok ? 'ok' : 'error'}`);
      lastObservation = JSON.stringify(src.ok ? { ok: true, source: src.source.slice(0, 8000) } : src);
      misses = src.ok ? 0 : misses + 1;
    } else if (plan.action === 'open_tcode') {
      const tcode = String(plan.tcode || '').toUpperCase().replace(/[^A-Z0-9_]/g, '');
      if (!tcode || BLOCKED.some((b) => tcode.includes(b))) {
        return { ok: false, blocked: true, playbook: playbookKey, output: `Blocked for safety: ${tcode}`, trace };
      }

      const prevSig = screen && screen.ok
        ? `${screen.session || 0}:${screen.tcode || ''}:${screen.program || ''}:${screen.screen || ''}`
        : '';

      const isSameExactState =
        !plan.newSession &&
        prevSig &&
        prevSig.startsWith(`${screen.session || 0}:${tcode}:`) &&
        trace.some((t) => t.includes(`open_tcode ${tcode} -> opened`));

      if (isSameExactState && screen.program && screen.program !== 'SAPLS38E') {
        trace.push(`Step ${step}: open_tcode ${tcode} -> skipped (already active in session ${screen.session || 0})`);
        lastObservation = JSON.stringify({ ok: true, skippedDuplicate: true, screen });
        continue;
      }

      const allowed = await approveFn(`open_tcode ${tcode} (${plan.reason || ''})`);
      if (!allowed) {
        trace.push(`Step ${step}: open_tcode ${tcode} -> DENIED`);
        return { ok: false, cancelled: true, playbook: playbookKey, output: `Cancelled by user (${tcode}).`, trace };
      }
      const res = open_tcode(tcode);
      trace.push(`Step ${step}: open_tcode ${tcode} -> ${res.ok ? 'opened' : 'error'}`);
      screen = read_screen();
      lastObservation = JSON.stringify({ openResult: res, screenAfter: screen });
      misses = screen.ok && (!screen.tcode || screen.tcode === tcode) ? 0 : misses + 1;
    } else {
      misses += 1;
      trace.push(`Step ${step}: unknown action ${plan.action}`);
    }

    if (misses >= 2) {
      return {
        ok: false,
        playbook: playbookKey,
        output: 'Stopped early: unexpected screen/result twice in a row.',
        maskedSummary: masker.summary(),
        trace
      };
    }
  }

  return {
    ok: true,
    playbook: playbookKey,
    output: `Reached max steps (${MAX_STEPS}).\nLast state: ${masker.unmask(lastObservation)}`,
    maskedSummary: masker.summary(),
    trace
  };
}

if (require.main === module) {
  const prompt = process.argv.slice(2).join(' ') || 'Explain what is on the current SAP screen.';
  runAgent({ prompt }).then((r) => console.log(JSON.stringify(r, null, 2)));
}

module.exports = { runAgent };