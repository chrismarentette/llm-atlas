/**
 * Advisory candidate-swap report builder. Reads the curated model data plus an
 * optional weekly live catalog snapshot and proposes top candidates per
 * weight-class archetype. Never mutates data or applies swaps.
 */

export function extractParamsB(text) {
  if (typeof text !== 'string' || !text) return null;
  const values = [];
  for (const match of text.matchAll(/(\d+(?:\.\d+)?)\s*([bB]|t|T)(?![a-zA-Z0-9])/g)) {
    const num = Number(match[1]);
    if (!Number.isFinite(num)) continue;
    const unit = match[2].toLowerCase();
    values.push(unit === 't' ? num * 1000 : num);
  }
  if (values.length === 0) return null;
  const filtered = values.filter((v) => v >= 1 && v <= 3000);
  if (filtered.length === 0) return null;
  return Math.max(...filtered);
}

export function getLiveModelParamsB(model) {
  if (!model || typeof model !== 'object') return null;
  for (const key of ['inferredParamsB', 'totalB', 'backboneB']) {
    const value = model[key];
    if (typeof value === 'number' && Number.isFinite(value) && value > 0) return value;
  }
  return extractParamsB(model.name ?? '') ?? extractParamsB(model.id ?? '');
}

function memberTotalsByArchetype(models) {
  const map = new Map();
  for (const m of models) {
    if (!m || typeof m.weightClass !== 'string') continue;
    const total = typeof m.totalB === 'number' && m.totalB > 0 ? m.totalB : null;
    if (!map.has(m.weightClass)) map.set(m.weightClass, []);
    if (total !== null) map.get(m.weightClass).push(total);
  }
  return map;
}

export function classifyCandidateArchetype(totalB, weightClasses, models) {
  if (typeof totalB !== 'number' || !Number.isFinite(totalB) || totalB <= 0) return null;
  const totalsByArchetype = memberTotalsByArchetype(models);
  let best = null;
  for (const wc of weightClasses) {
    const totals = totalsByArchetype.get(wc.id) ?? [];
    if (totals.length === 0) continue;
    const min = Math.min(...totals);
    const max = Math.max(...totals);
    const low = min * 0.85;
    const high = max * 1.15;
    if (totalB < low || totalB > high) continue;
    const nearest = Math.min(...totals.map((t) => Math.abs(Math.log(totalB / t))));
    if (!best || nearest < best.distance) {
      best = { archetype: wc.id, distance: nearest };
    }
  }
  return best ? best.archetype : null;
}

function normalizeToken(value) {
  return String(value ?? '')
    .toLowerCase()
    .replace(/[^a-z0-9.]+/g, ' ')
    .trim();
}

export function isAlreadyCurated(candidateId, candidateName, models) {
  const haystack = `${normalizeToken(candidateId)} ${normalizeToken(candidateName)}`;
  for (const model of models) {
    const keywords = Array.isArray(model.matchKeywords) ? model.matchKeywords : [];
    for (const keyword of keywords) {
      const token = normalizeToken(keyword);
      if (token.length >= 4 && haystack.includes(token)) return true;
    }
    const nameToken = normalizeToken(model.name);
    if (nameToken.length >= 4 && haystack.includes(nameToken)) return true;
  }
  return false;
}

function rankOpenRouterCandidate(model) {
  // Prefer cheaper blended inference pricing, then newer listings, then stable id.
  const price = typeof model.blendedPricePerM === 'number' ? model.blendedPricePerM : Number.POSITIVE_INFINITY;
  const createdAt = typeof model.createdAt === 'number' ? model.createdAt : 0;
  return { price, createdAt };
}

function compareOpenRouter(a, b) {
  const ra = rankOpenRouterCandidate(a);
  const rb = rankOpenRouterCandidate(b);
  if (ra.price !== rb.price) return ra.price - rb.price;
  if (ra.createdAt !== rb.createdAt) return rb.createdAt - ra.createdAt;
  return String(a.id).localeCompare(String(b.id));
}

function compareHuggingFace(a, b) {
  const da = typeof a.downloads === 'number' ? a.downloads : 0;
  const db = typeof b.downloads === 'number' ? b.downloads : 0;
  if (da !== db) return db - da;
  const la = typeof a.likes === 'number' ? a.likes : 0;
  const lb = typeof b.likes === 'number' ? b.likes : 0;
  if (la !== lb) return lb - la;
  return String(a.id).localeCompare(String(b.id));
}

function catalogAgeDays(fetchedAt, today) {
  if (typeof fetchedAt !== 'string') return null;
  const ms = Date.parse(fetchedAt);
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor((today.getTime() - ms) / 86_400_000));
}

export function buildCandidateReport({
  models,
  weightClasses,
  diffPresets = [],
  catalog = null,
  today = new Date(),
  topN = 3,
  catalogPath = 'public/live-catalog.json',
} = {}) {
  const openrouterModels =
    catalog && Array.isArray(catalog.openrouterModels) ? catalog.openrouterModels : [];
  const huggingfaceModels =
    catalog && Array.isArray(catalog.huggingfaceModels) ? catalog.huggingfaceModels : [];
  const fetchedAt = catalog && typeof catalog.fetchedAt === 'string' ? catalog.fetchedAt : null;
  const ageDays = fetchedAt ? catalogAgeDays(fetchedAt, today) : null;

  const report = {
    advisoryOnly: true,
    generatedAt: today.toISOString(),
    catalogPath,
    catalog: {
      path: catalog ? catalogPath : null,
      present: Boolean(catalog),
      fetchedAt,
      ageDays,
      stale: ageDays !== null && ageDays > 14,
      openrouterCount: openrouterModels.length,
      huggingfaceCount: huggingfaceModels.length,
    },
    archetypes: [],
  };

  for (const wc of weightClasses) {
    const featuredIds = Array.isArray(wc.featuredPair) ? wc.featuredPair : [];
    const featuredModels = featuredIds
      .map((id) => models.find((m) => m.id === id))
      .filter(Boolean);
    const presets = diffPresets.filter((p) => p.archetype === wc.id);

    const mainline = models
      .filter((m) => m.weightClass === wc.id && !featuredIds.includes(m.id))
      .slice()
      .sort((a, b) => {
        if (Boolean(a.localFit) !== Boolean(b.localFit)) return a.localFit ? -1 : 1;
        if (a.totalB !== b.totalB) return a.totalB - b.totalB;
        return String(a.id).localeCompare(String(b.id));
      })
      .slice(0, topN)
      .map((m) => ({
        id: m.id,
        name: m.name,
        org: m.org,
        totalB: m.totalB,
        activeB: m.activeB,
        localFit: m.localFit,
      }));

    const openrouter = openrouterModels
      .map((m) => {
        const paramsB = getLiveModelParamsB(m);
        return {
          id: m.id,
          name: m.name,
          family: m.family ?? m.provider ?? null,
          paramsB,
          activeB: typeof m.inferredActiveB === 'number' ? m.inferredActiveB : null,
          blendedPricePerM: typeof m.blendedPricePerM === 'number' ? m.blendedPricePerM : null,
          isFree: Boolean(m.isFree),
          isMoEHint: Boolean(m.isMoEHint),
          archetype: classifyCandidateArchetype(paramsB, weightClasses, models),
        };
      })
      .filter(
        (m) =>
          m.archetype === wc.id &&
          !isAlreadyCurated(m.id, m.name, models) &&
          !featuredIds.includes(m.id)
      )
      .sort(compareOpenRouter)
      .slice(0, topN)
      .map(({ archetype, ...rest }) => rest);

    const huggingface = huggingfaceModels
      .map((m) => {
        const paramsB = getLiveModelParamsB(m);
        return {
          id: m.id,
          name: m.name,
          family: m.family ?? m.author ?? null,
          paramsB,
          activeB: typeof m.inferredActiveB === 'number' ? m.inferredActiveB : null,
          downloads: typeof m.downloads === 'number' ? m.downloads : null,
          likes: typeof m.likes === 'number' ? m.likes : null,
          isMoEHint: Boolean(m.isMoEHint),
          archetype: classifyCandidateArchetype(paramsB, weightClasses, models),
        };
      })
      .filter(
        (m) =>
          m.archetype === wc.id &&
          !isAlreadyCurated(m.id, m.name, models) &&
          !featuredIds.includes(m.id)
      )
      .sort(compareHuggingFace)
      .slice(0, topN)
      .map(({ archetype, ...rest }) => rest);

    report.archetypes.push({
      id: wc.id,
      label: wc.label,
      range: wc.range,
      reviewedAt: wc.reviewedAt ?? null,
      reviewCadenceDays: wc.reviewCadenceDays ?? 90,
      featuredPair: {
        ids: featuredIds,
        models: featuredModels.map((m) => ({
          id: m.id,
          name: m.name,
          totalB: m.totalB,
          activeB: m.activeB,
        })),
      },
      presets: presets.map((p) => ({
        id: p.id,
        label: p.label,
        pair: p.pair,
        reviewedAt: p.reviewedAt ?? null,
      })),
      candidates: {
        openrouter,
        huggingface,
        mainline,
      },
    });
  }

  return report;
}

function formatNumber(value, digits = 1) {
  if (typeof value !== 'number' || !Number.isFinite(value)) return '?';
  return Number.isInteger(value) ? String(value) : value.toFixed(digits);
}

export function formatCandidateReport(report) {
  const lines = [];
  lines.push('LLM-Atlas preset candidate swap report (advisory only — no auto-apply)');
  const cat = report.catalog;
  if (cat.present) {
    const age = cat.ageDays === null ? 'unknown age' : `${cat.ageDays}d old`;
    lines.push(
      `Live catalog: ${cat.path} · fetchedAt=${cat.fetchedAt ?? 'unknown'} (${age}) · openrouter=${cat.openrouterCount} huggingface=${cat.huggingfaceCount}${cat.stale ? ' · STALE (>14d)' : ''}`
    );
  } else {
    lines.push(
      `Live catalog: not found at ${report.catalogPath ?? 'public/live-catalog.json'} — printing curated/mainline candidates only (run npm run fetch:live to refresh).`
    );
  }
  lines.push('');

  for (const arch of report.archetypes) {
    lines.push(`=== ${arch.label} [archetype: ${arch.id}] ===`);
    lines.push(`Range: ${arch.range}`);
    lines.push(
      `Current featured pair (reviewed ${arch.reviewedAt ?? 'unknown'}, ${arch.reviewCadenceDays}d cadence): ${arch.featuredPair.models
        .map((m) => `${m.name} [${m.id}]`)
        .join(' vs ')}`
    );
    if (arch.presets.length > 0) {
      lines.push(
        `Curated presets: ${arch.presets.map((p) => `${p.id} (reviewed ${p.reviewedAt ?? 'unknown'})`).join(', ')}`
      );
    }

    lines.push('  Proposed OpenRouter candidates:');
    if (arch.candidates.openrouter.length === 0) {
      lines.push('    - (none matched in snapshot)');
    } else {
      arch.candidates.openrouter.forEach((m, i) => {
        const price =
          typeof m.blendedPricePerM === 'number' ? `$${formatNumber(m.blendedPricePerM, 2)}/M blended` : 'price n/a';
        const active = m.activeB !== null ? `, ~${formatNumber(m.activeB)}B active` : '';
        lines.push(
          `    ${i + 1}. ${m.name} [${m.id}] — ~${formatNumber(m.paramsB)}B${active} · ${price}${m.isFree ? ' · free' : ''}`
        );
      });
    }

    lines.push('  Proposed Hugging Face candidates:');
    if (arch.candidates.huggingface.length === 0) {
      lines.push('    - (none matched in snapshot)');
    } else {
      arch.candidates.huggingface.forEach((m, i) => {
        const downloads = m.downloads !== null ? `${m.downloads.toLocaleString('en-US')} downloads` : 'downloads n/a';
        const likes = m.likes !== null ? `, ${m.likes} likes` : '';
        const active = m.activeB !== null ? `, ~${formatNumber(m.activeB)}B active` : '';
        lines.push(`    ${i + 1}. ${m.name} [${m.id}] — ~${formatNumber(m.paramsB)}B${active} · ${downloads}${likes}`);
      });
    }

    lines.push('  Mainline curated alternates:');
    if (arch.candidates.mainline.length === 0) {
      lines.push('    - (no other curated models in this archetype)');
    } else {
      arch.candidates.mainline.forEach((m, i) => {
        lines.push(
          `    ${i + 1}. ${m.name} [${m.id}] — ${m.totalB}B total / ${m.activeB}B active${m.localFit ? ' · local-fit' : ''}`
        );
      });
    }
    lines.push('');
  }

  lines.push('Review proposals manually, then update DIFF_PRESETS/WEIGHT_CLASSES and reviewedAt in src/data/moeAtlas.ts.');
  lines.push('Validate with: npm run check:presets');
  return lines.join('\n');
}
