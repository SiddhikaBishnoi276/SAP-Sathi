function createMaskSession(orgList = []) {
  const toToken = new Map();
  const toValue = new Map();
  let counter = 0;

  function tokenFor(prefix, value) {
    const key = `${prefix}:${value}`;
    if (toToken.has(key)) return toToken.get(key);
    counter += 1;
    const token = `<${prefix}_${counter}>`;
    toToken.set(key, token);
    toValue.set(token, value);
    return token;
  }

  function mask(text) {
    let out = String(text || '');

    // Emails & phone numbers
    out = out.replace(/\b[\w.+-]+@[\w-]+\.[\w.-]+\b/g, (m) => tokenFor('CONTACT', m));
    out = out.replace(/\b(?:\+?\d{1,3}[-.\s]?)?\d{10}\b/g, (m) => tokenFor('CONTACT', m));

    // Currency amounts
    out = out.replace(/\b(?:INR|USD|EUR|GBP|₹|\$)\s?\d[\d,]*(?:\.\d+)?\b/gi, (m) => tokenFor('AMOUNT', m));

    // User / Client identifiers when explicitly labeled (e.g., SY-UNAME / MANDT / USER=)
    out = out.replace(/\b(USER|UNAME|MANDT|CLIENT)\s*[:=]\s*([A-Z0-9_-]{2,})\b/gi, (full, k, v) => {
      const prefix = /MANDT|CLIENT/i.test(k) ? 'CLIENT' : 'USER';
      return `${k}=${tokenFor(prefix, v)}`;
    });

    // Org / plant names from local list
    for (const org of orgList) {
      if (!org) continue;
      const escaped = org.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      out = out.replace(new RegExp(`\\b${escaped}\\b`, 'gi'), (m) => tokenFor('ORG', m));
    }

    // Long document / customer / vendor / material IDs (7+ digits)
    out = out.replace(/\b\d{7,}\b/g, (m) => tokenFor('MASKED', m));

    return out;
  }

  function unmask(text) {
    let out = String(text || '');
    for (const [token, value] of toValue.entries()) {
      out = out.split(token).join(value);
    }
    return out;
  }

  function summary() {
    const counts = {};
    for (const token of toValue.keys()) {
      const prefix = token.replace(/^<|_\d+>$/g, '');
      counts[prefix] = (counts[prefix] || 0) + 1;
    }
    return { totalMasked: toValue.size, counts };
  }

  return { mask, unmask, summary };
}

module.exports = { createMaskSession };