const PLAYBOOKS = {
  dump_root_cause: {
    title: 'Dump Root Cause Investigation',
    steps: [
      'Read current ST22 dump or screen state',
      'Read ABAP source around the failing line if available',
      'Ask Allow to open SM21 for the same time window',
      'Ask Allow to open SLG1 for the affected user',
      'Summarize what happened, likely root cause, how to confirm, and a manual fix idea'
    ],
    promptHint: 'Follow a read-only root-cause trail across screens. Never assume the cause is on the first screen.'
  },
  slow_report: {
    title: 'Slow Report Diagnosis',
    steps: [
      'Read the open ABAP report source',
      'Check for SELECT inside LOOP, missing indexes, or unindexed FOR ALL ENTRIES',
      'Optionally ask Allow to open ST05 or SAT if trace results exist',
      'Explain likely bottlenecks and manual optimization ideas'
    ],
    promptHint: 'Focus strictly on read-only performance diagnosis from source and visible screens.'
  },
  explain_report: {
    title: 'Explain ABAP Report',
    steps: [
      'Read the open ABAP source',
      'List selection-screen inputs and main flow in simple steps',
      'List all database tables read',
      'Suggest cleaner/simpler alternatives as text only'
    ],
    promptHint: 'Explain the open report clearly in plain language without modifying anything.'
  }
};

function detectPlaybook(prompt) {
  const s = String(prompt || '').toLowerCase();
  if (/\b(dump|st22|root cause|zero divide|short dump|why did .* fail)\b/.test(s)) return 'dump_root_cause';
  if (/\b(slow|performance|timeout|st05|sat|optimize)\b/.test(s)) return 'slow_report';
  if (/\b(explain|samjha|flow|tables used|report logic)\b/.test(s)) return 'explain_report';
  return null;
}

module.exports = { PLAYBOOKS, detectPlaybook };