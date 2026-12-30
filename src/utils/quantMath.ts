import { classifyModelDrafter } from '../data/drafters';
import { ENGINE_CATALOG, getEngineById, HARDWARE_INDEX } from '../data/enginesAndHardware';
import { filterCompatibleEngineNames, pickBestCompatibleEngine } from './compatibility';
import { KV_QUANT_PRESETS, QUANT_PRESETS, TECHNIQUES } from '../data/moeAtlas';
import { getModelAccess, getModelModality, getModelProvenance } from './access';
import { getModelDerivation, inferLiveModelDerivation, ORIGIN_LABELS } from './derivation';
import type {
  CuratedModel,
  FormulaBreakdown,
  HardwareId,
  HardwareTarget,
  KvQuantId,
  KvTier,
  LiveCatalogPayload,
  ModelAccess,
  ModelModality,
  QuantEstimate,
  QuantId,
  UnifiedModelRow,
} from '../types/atlas';

export function getQuantPreset(id: QuantId) {
  return QUANT_PRESETS.find((q) => q.id === id) ?? QUANT_PRESETS[3]; // default mxfp4
}

export function getKvQuantPreset(id: KvQuantId) {
  return KV_QUANT_PRESETS.find((q) => q.id === id) ?? KV_QUANT_PRESETS[2]; // default q8_0
}

export function getHardwareTarget(id: HardwareId, extraProfiles: HardwareTarget[] = []): HardwareTarget {
  return (
    extraProfiles.find((h) => h.id === id) ??
    HARDWARE_INDEX.find((h) => h.id === id) ??
    HARDWARE_INDEX[0] // universal 24 GB local baseline
  );
}

export interface EngineEstimateOptions {
  engineId?: string;
  kvQuantId?: KvQuantId;
  hasDrafter?: boolean;
  drafterTypeText?: string;
  drafterMultiplierOverride?: number;
  enableSpeculative?: boolean;
  customEngineMultipliers?: Record<string, number>;
  customHwUtil?: Record<string, number>;
  customHardwareProfiles?: HardwareTarget[];
  modelNameHint?: string;
}

/**
 * Maps a model's memory requirements and available formats to a realistic
 * community local use-case tier and matching audited engines.
 */
export function suggestLocalEngines(
  hwId: HardwareId,
  backboneVramGb: number,
  engramRamGb: number,
  fit: QuantEstimate['fit'],
  modelNameHint = '',
  extraProfiles: HardwareTarget[] = []
): { tier: QuantEstimate['localUseCaseTier']; engines: string[] } {
  const hw = getHardwareTarget(hwId, extraProfiles);
  const lowerHint = modelNameHint.toLowerCase();

  const totalSystemGb = backboneVramGb + engramRamGb;
  let tier: QuantEstimate['localUseCaseTier'] = 'Datacenter / Multi-Node';
  if (backboneVramGb <= 28 && engramRamGb === 0) {
    tier = 'Home Desktop / Unified';
  } else if (totalSystemGb <= 125) {
    tier = 'Single-GPU / Unified Local';
  } else if (totalSystemGb <= 260) {
    tier = 'Local (Single GPU + RAM Offload)';
  } else if (totalSystemGb <= 490) {
    tier = 'Local High-RAM / Multi-GPU';
  }

  // Pick realistic community engines based on hardware + model family + offload need
  const picks: string[] = [];
  if (hw.backends.includes('strix-halo')) {
    if (lowerHint.includes('qwen')) picks.push('llama.cpp', 'Radiance', 'UnbiasedHalo');
    else picks.push('llama.cpp', 'strix-llama.cpp', 'UnbiasedHalo');
  } else if (hw.backends.includes('metal')) {
    picks.push('MLX / mlx-lm', 'ik_llama.cpp', 'llama.cpp');
  } else if (hw.id === 'rtx24') {
    if (fit !== 'Fits GPU' || engramRamGb > 0) {
      picks.push('Basalt-Ada', 'llamAmpere', 'atomic-engine');
    } else if (lowerHint.includes('inkling')) {
      picks.push('ExLlamaV3', 'llama.cpp');
    } else {
      picks.push('ExLlamaV3', 'Basalt-Ada', 'ik_llama.cpp');
    }
  } else if (hw.id === 'rtx5090' || hw.id === 'rtxpro6000' || hw.id === 'spark128') {
    if (fit !== 'Fits GPU' || engramRamGb > 0) {
      picks.push('Basalt', 'BrackWhale', 'KTransformers');
    } else {
      picks.push('Basalt', 'ExLlamaV3', 'vLLM');
    }
  } else if (hw.tier === 'datacenter') {
    picks.push('vLLM', 'SGLang', 'TensorRT-LLM');
  } else {
    picks.push(...hw.recommendedEngineIds.map((id) => getEngineById(id).name));
  }

  // Ensure tiered offload fallback is visible when weights spill
  if (fit === 'Multi-GPU' && !hw.tier.includes('datacenter') && !picks.includes('KTransformers')) {
    picks.push('KTransformers', 'colibri');
  }

  // Filter picks strictly to hardware-compatible engines so we never suggest an unusable runtime
  const compatiblePicks = filterCompatibleEngineNames(Array.from(new Set(picks)), hw);
  if (compatiblePicks.length === 0) {
    compatiblePicks.push(pickBestCompatibleEngine(hw).name);
  }
  return { tier, engines: compatiblePicks.slice(0, 3) };
}

/**
 * Estimates GPU VRAM, DDR-offloaded Engram/N-gram RAM, KV cache, realistic local use-case tier,
 * and transparent bandwidth-bound tokens/sec:
 *   tok/s ≈ (BW * hwUtil * engineMult * offloadFactor * specMult) / activeBytesPerToken
 */
export function estimateQuantMemory(
  backboneB: number,
  engramB: number,
  activeB: number | null,
  kvTier: KvTier,
  quantId: QuantId,
  contextLength: number,
  hardwareId: HardwareId,
  options: EngineEstimateOptions = {}
): QuantEstimate {
  const quant = getQuantPreset(quantId);
  const hw = getHardwareTarget(hardwareId, options.customHardwareProfiles);
  const engine = options.engineId
    ? ENGINE_CATALOG.find((e) => e.id === options.engineId) ?? getEngineById('llama-cpp')
    : pickBestCompatibleEngine(hw);

  const bytesPerParam = (quant.bitsPerWeight / 8) * quant.overheadFactor;
  const backboneVramGb = Number((backboneB * bytesPerParam).toFixed(1));

  // Offloaded Engram / N-gram tables typically live in INT8/Q4 in host DDR
  const engramBytesPerParam = quant.bitsPerWeight <= 4.85 ? 0.6 : 1.0;
  const engramRamGb = engramB > 0 ? Number((engramB * engramBytesPerParam).toFixed(1)) : 0;

  // KV cache per 1k tokens scaled conservatively by backbone size & attention architecture
  const sizeScale = Math.min(2.6, Math.max(0.22, Math.sqrt(backboneB / 70)));
  let baseGbPer1kTokens: number;
  switch (kvTier) {
    case 'mla':
      baseGbPer1kTokens = 0.045 * sizeScale;
      break;
    case 'hybrid-linear':
      baseGbPer1kTokens = 0.055 * sizeScale;
      break;
    case 'sparse-csa':
      baseGbPer1kTokens = 0.032 * sizeScale;
      break;
    default:
      baseGbPer1kTokens = 0.16 * sizeScale;
      break;
  }

  const kvPreset = options.kvQuantId ? getKvQuantPreset(options.kvQuantId) : null;
  const kvPrecisionFactor = kvPreset
    ? kvPreset.memoryFactor
    : quant.bitsPerWeight <= 4.85
    ? 0.53
    : quant.bitsPerWeight <= 8.5
    ? 0.5
    : 1.0;
  const kvQuantLabel = kvPreset
    ? kvPreset.label
    : quant.bitsPerWeight <= 4.85
    ? 'Q8_0 KV'
    : quant.bitsPerWeight <= 8.5
    ? 'FP8 KV'
    : 'FP16 KV';
  const kvCacheGb = Number(((contextLength / 1000) * baseGbPer1kTokens * kvPrecisionFactor).toFixed(1));

  const totalVramGb = Number((backboneVramGb + kvCacheGb).toFixed(1));
  const totalSystemGb = Number((totalVramGb + engramRamGb).toFixed(1));

  const usableVram = hw.vramGb * 0.92;
  let fit: QuantEstimate['fit'] = 'Multi-GPU';
  let offloadMode: FormulaBreakdown['offloadMode'] = 'GPU-resident';
  let offloadFactor = 1.0;

  if (totalVramGb <= usableVram && engramRamGb === 0) {
    fit = 'Fits GPU';
    offloadMode = 'GPU-resident';
    offloadFactor = 1.0;
  } else if (totalVramGb <= usableVram && engramRamGb > 0) {
    fit = 'Fits w/ Offload';
    offloadMode = 'DDR Engram Table';
    // Sparse N-gram / Engram table lookups touch tiny slices per token (small latency overhead)
    offloadFactor = hw.isUnified ? 0.96 : 0.88;
  } else if (totalVramGb <= usableVram + hw.hostRamGb * 0.75 && !hw.isUnified) {
    // Tiered MoE expert overflow into host DDR RAM
    fit = engine.supportsOffload ? 'Fits w/ Offload' : 'Multi-GPU';
    offloadMode = 'RAM Expert Overflow';
    const gpuShare = Math.max(0.08, Math.min(0.9, usableVram / Math.max(1, totalVramGb)));
    const bwRatio = Math.min(1, hw.hostBandwidthGbps / Math.max(1, hw.bandwidthGbps));
    // Hybrid engines overlap hot experts on GPU while streaming cold experts from DDR
    const overlapBoost = engine.supportsOffload ? 1.45 : 0.85;
    offloadFactor = Number(
      Math.max(0.08, Math.min(0.75, gpuShare * 0.85 + (1 - gpuShare) * bwRatio * overlapBoost)).toFixed(2)
    );
  } else {
    fit = 'Multi-GPU';
    offloadMode = 'NVMe / Cluster Stream';
    // Either multi-GPU sharding (if datacenter) or brutal NVMe streaming floor (if local)
    offloadFactor = hw.tier === 'datacenter' ? 0.78 : 0.05;
  }

  const hwUtilization =
    options.customHwUtil?.[hw.id] !== undefined ? options.customHwUtil[hw.id] : hw.baseUtilization;
  const engineMultiplier =
    options.customEngineMultipliers?.[engine.id] !== undefined
      ? options.customEngineMultipliers[engine.id]
      : engine.defaultMultiplier;

  const matchedDrafter =
    options.hasDrafter || options.drafterTypeText
      ? classifyModelDrafter(options.drafterTypeText ?? '', Boolean(options.hasDrafter))
      : null;

  const canSpeculate = options.enableSpeculative !== false && Boolean(options.hasDrafter) && engine.supportsSpeculative;
  const speculativeMultiplier = canSpeculate
    ? typeof options.drafterMultiplierOverride === 'number'
      ? options.drafterMultiplierOverride
      : matchedDrafter?.conservativeMult ?? 1.45
    : 1.0;

  const effectiveActiveB = activeB ?? Math.min(backboneB, backboneB > 120 ? backboneB * 0.15 : backboneB);
  const activeBytesGb = Number((effectiveActiveB * bytesPerParam).toFixed(3));

  const rawTps =
    activeBytesGb > 0
      ? (hw.bandwidthGbps * hwUtilization * engineMultiplier * offloadFactor * speculativeMultiplier) /
        activeBytesGb
      : 0;
  const estTokensPerSec =
    activeBytesGb > 0 ? Number(Math.min(600, Math.max(0.6, rawTps)).toFixed(1)) : null;

  // Rough compute-bound prefill estimate (tok/s ≈ effective TFLOPs / (2 * activeB))
  // Scaled conservatively for real-world attention overhead and memory spill penalties.
  const bf16Tflops = hw.bf16Tflops ?? Math.max(20, Math.round(hw.bandwidthGbps * 0.14));
  const prefillComputeEff =
    hw.tier === 'datacenter' ? 0.42 : hw.tier === 'workstation' ? 0.36 : hw.isUnified ? 0.28 : 0.34;
  const quantComputeBoost = quant.bitsPerWeight <= 4.85 ? 1.25 : quant.bitsPerWeight <= 8.5 ? 1.12 : 1.0;
  const attnTax = contextLength >= 262144 ? 0.76 : contextLength >= 131072 ? 0.85 : 1.0;
  const prefillOffloadPenalty = offloadMode === 'GPU-resident' ? 1.0 : offloadMode === 'DDR Engram Table' ? 0.92 : offloadFactor * 0.9;
  const rawPrefillTps =
    effectiveActiveB > 0
      ? ((bf16Tflops * 1000 * prefillComputeEff * quantComputeBoost * attnTax * prefillOffloadPenalty) /
          (2 * effectiveActiveB)) *
        Math.min(1.25, Math.max(0.75, engineMultiplier))
      : 0;
  const estPrefillTokensPerSec =
    effectiveActiveB > 0 ? Math.round(Math.min(50000, Math.max(25, rawPrefillTps))) : null;
  const estTtft4kSec =
    estPrefillTokensPerSec && estPrefillTokensPerSec > 0
      ? Number((4096 / estPrefillTokensPerSec).toFixed(2))
      : null;

  const { tier: localUseCaseTier, engines: suggestedEngines } = suggestLocalEngines(
    hardwareId,
    backboneVramGb,
    engramRamGb,
    fit,
    options.modelNameHint,
    options.customHardwareProfiles
  );

  return {
    backboneVramGb,
    engramRamGb,
    kvCacheGb,
    totalVramGb,
    totalSystemGb,
    fit,
    estTokensPerSec,
    estPrefillTokensPerSec,
    estTtft4kSec,
    qualityRetentionPct: quant.qualityRetentionPct,
    localUseCaseTier,
    suggestedEngines,
    formula: {
      bandwidthGbps: hw.bandwidthGbps,
      activeBytesGb,
      hwUtilization: Number(hwUtilization.toFixed(2)),
      engineMultiplier: Number(engineMultiplier.toFixed(2)),
      offloadFactor: Number(offloadFactor.toFixed(2)),
      speculativeMultiplier: Number(speculativeMultiplier.toFixed(2)),
      drafterLabel: canSpeculate ? matchedDrafter?.name ?? 'Built-in Drafter' : 'None',
      engineLabel: engine.name,
      offloadMode,
      kvQuantLabel,
      bf16Tflops,
    },
  };
}

/**
 * Computes weighted architectural similarity (0..100%) between two curated MoE models.
 */
export function computeArchitectureSimilarity(a: CuratedModel, b: CuratedModel): number {
  let score = 0;
  let maxScore = 0;
  for (const t of TECHNIQUES) {
    const va = a.tech[t.id];
    const vb = b.tech[t.id];
    maxScore += 2;
    score += 2 - Math.abs(va - vb);
  }
  return Math.round((score / maxScore) * 100);
}

export function findClosestPeers(target: CuratedModel, allModels: CuratedModel[], limit = 3) {
  return allModels
    .filter((m) => m.id !== target.id)
    .map((m) => ({
      model: m,
      similarity: computeArchitectureSimilarity(target, m),
      sameWeightClass: m.weightClass === target.weightClass,
    }))
    .sort((a, b) => {
      if (b.similarity !== a.similarity) return b.similarity - a.similarity;
      return Number(b.sameWeightClass) - Number(a.sameWeightClass);
    })
    .slice(0, limit);
}

function normalizeMatchKey(raw: string): string {
  return raw.toLowerCase().replace(/[^a-z0-9]/g, '');
}

/**
 * Merges curated atlas models with live OpenRouter and Hugging Face catalog payloads.
 */
export function buildUnifiedCatalog(
  curatedModels: CuratedModel[],
  live: LiveCatalogPayload | null,
  quantId: QuantId,
  contextLength: number,
  hardwareId: HardwareId,
  options: EngineEstimateOptions = {}
): UnifiedModelRow[] {
  const rows: UnifiedModelRow[] = [];
  const usedOrIds = new Set<string>();
  const usedHfIds = new Set<string>();

  const orList = live?.openrouterModels ?? [];
  const hfList = live?.huggingfaceModels ?? [];

  // 1. Curated models enriched with live matches
  for (const cm of curatedModels) {
    const matchOr = orList.find((o) => {
      const hay = `${o.id} ${o.name}`.toLowerCase();
      return cm.matchKeywords.some((kw) => hay.includes(kw.toLowerCase()));
    });
    const matchHf = hfList.find((h) => {
      const hay = `${h.id} ${h.name}`.toLowerCase();
      return cm.matchKeywords.some((kw) => hay.includes(kw.toLowerCase()));
    });

    if (matchOr) usedOrIds.add(matchOr.id);
    if (matchHf) usedHfIds.add(matchHf.id);

    const access = getModelAccess(cm);
    const modality = getModelModality(cm);
    const baseProvenance = getModelProvenance(cm);
    const effectiveCtx = matchOr?.contextLength || cm.contextLength || contextLength;
    const hasWeights = access !== 'closed-api' && cm.backboneB > 0;
    const est = hasWeights
      ? estimateQuantMemory(
          cm.backboneB,
          cm.engramB,
          cm.activeB,
          cm.kvTier,
          quantId,
          contextLength,
          hardwareId,
          {
            ...options,
            hasDrafter: cm.hasDrafter,
            drafterTypeText: cm.extras.drafter,
            modelNameHint: cm.name,
          }
        )
      : null;

    const formats = new Set<string>([cm.nativeFormat]);
    matchHf?.formats.forEach((f) => formats.add(f));

    rows.push({
      key: `curated:${cm.id}`,
      displayName: cm.name,
      family: cm.familyLabel,
      originType: matchOr || matchHf ? 'curated+live' : 'curated',
      isMoE: cm.architectureType ? cm.architectureType === 'moe' || cm.architectureType === 'looped' : true,
      weightClass: cm.weightClass,
      totalB: hasWeights ? cm.totalB : null,
      backboneB: hasWeights ? cm.backboneB : null,
      activeB: hasWeights ? cm.activeB : null,
      engramB: cm.engramB,
      kvTier: cm.kvTier,
      contextLength: effectiveCtx,
      promptPricePerM: matchOr?.promptPricePerM ?? null,
      completionPricePerM: matchOr?.completionPricePerM ?? null,
      blendedPricePerM: matchOr?.blendedPricePerM ?? null,
      downloads: matchHf?.downloads ?? null,
      likes: matchHf?.likes ?? null,
      trendingScore: matchHf?.trendingScore ?? null,
      formats: Array.from(formats),
      license: matchHf?.license ?? null,
      licenseNote: matchHf?.license ?? cm.license ?? null,
      provider: cm.provider ?? cm.org,
      hosting: cm.hosting ?? null,
      access,
      modality,
      provenance: {
        weights: baseProvenance.weights,
        context: matchOr?.contextLength ? 'live' : baseProvenance.context,
        pricing:
          matchOr?.blendedPricePerM != null || matchOr?.promptPricePerM != null
            ? 'live'
            : baseProvenance.pricing,
        note: baseProvenance.note,
      },
      derivation: getModelDerivation(cm),
      curatedId: cm.id,
      openrouterUrl: matchOr?.url ?? null,
      huggingfaceUrl: matchHf?.url ?? null,
      openrouterId: matchOr?.id ?? null,
      huggingfaceId: matchHf?.id ?? null,
      quantEstimate: est,
      costPerMillionTokEfficiency:
        matchOr?.blendedPricePerM && matchOr.contextLength
          ? Number((matchOr.contextLength / 1000 / Math.max(0.01, matchOr.blendedPricePerM)).toFixed(1))
          : null,
    });
  }

  // 2. Append remaining OpenRouter live models, matching HF records by normalized slug
  const hfBySlug = new Map<string, typeof hfList[number]>();
  for (const h of hfList) {
    if (!usedHfIds.has(h.id)) {
      hfBySlug.set(normalizeMatchKey(h.name), h);
    }
  }

  for (const o of orList) {
    if (usedOrIds.has(o.id)) continue;
    const slug = normalizeMatchKey(o.id.split('/').pop() ?? o.name);
    const matchingHf = hfBySlug.get(slug);
    if (matchingHf) usedHfIds.add(matchingHf.id);

    const totalB = o.inferredParamsB ?? matchingHf?.inferredParamsB ?? null;
    const activeB = o.inferredActiveB ?? matchingHf?.inferredActiveB ?? null;
    const isMoE = Boolean(o.isMoEHint || matchingHf?.isMoEHint || activeB !== null);
    const kvTier: KvTier = o.family === 'DeepSeek' ? 'mla' : isMoE && o.family === 'Qwen' ? 'hybrid-linear' : 'standard';

    const quantEstimate =
      totalB !== null
        ? estimateQuantMemory(totalB, 0, activeB, kvTier, quantId, contextLength, hardwareId, {
            ...options,
            modelNameHint: o.name,
          })
        : null;
    const hasOpenWeights = Boolean(matchingHf || o.inferredParamsB !== null || o.inferredActiveB !== null);
    const access: ModelAccess = hasOpenWeights ? 'api-open' : 'closed-api';
    const modality: ModelModality = /image|audio|video|multimodal/i.test(o.modality) ? 'multimodal' : 'text';

    rows.push({
      key: `or:${o.id}`,
      displayName: o.name,
      family: o.family,
      originType: 'openrouter',
      isMoE,
      weightClass:
        totalB === null
          ? null
          : totalB <= 60
          ? 'compact'
          : totalB <= 190
          ? 'mid-flash'
          : totalB <= 560
          ? 'heavy-engram'
          : 'frontier',
      totalB,
      backboneB: totalB,
      activeB,
      engramB: 0,
      kvTier,
      contextLength: o.contextLength || null,
      promptPricePerM: o.promptPricePerM,
      completionPricePerM: o.completionPricePerM,
      blendedPricePerM: o.blendedPricePerM,
      downloads: matchingHf?.downloads ?? null,
      likes: matchingHf?.likes ?? null,
      trendingScore: matchingHf?.trendingScore ?? null,
      formats: matchingHf?.formats ?? [],
      license: matchingHf?.license ?? null,
      licenseNote: matchingHf?.license ?? null,
      provider: o.provider || null,
      hosting: o.provider ? `${o.provider} via OpenRouter` : 'OpenRouter hosted API',
      access,
      modality,
      provenance: {
        weights: totalB !== null ? 'estimate' : 'unknown',
        context: 'live',
        pricing: 'live',
        note: 'Live OpenRouter catalog snapshot; parameter counts inferred when available, otherwise undisclosed.',
      },
      derivation: inferLiveModelDerivation(o.id, o.name, o.family, o.provider, {
        hfBaseModel: matchingHf?.baseModelId,
        hfBaseRelation: matchingHf?.baseModelRelation,
        openRouterBaseHint: o.baseModelHint,
      }),
      curatedId: null,
      openrouterUrl: o.url,
      huggingfaceUrl: matchingHf?.url ?? null,
      openrouterId: o.id,
      huggingfaceId: matchingHf?.id ?? null,
      quantEstimate,
      costPerMillionTokEfficiency:
        o.blendedPricePerM && o.contextLength
          ? Number((o.contextLength / 1000 / Math.max(0.01, o.blendedPricePerM)).toFixed(1))
          : null,
    });
  }

  // 3. Append remaining Hugging Face live models
  for (const h of hfList) {
    if (usedHfIds.has(h.id)) continue;
    const totalB = h.inferredParamsB;
    const activeB = h.inferredActiveB;
    const isMoE = Boolean(h.isMoEHint || activeB !== null);
    const kvTier: KvTier = h.family === 'DeepSeek' ? 'mla' : isMoE && h.family === 'Qwen' ? 'hybrid-linear' : 'standard';

    const quantEstimate =
      totalB !== null
        ? estimateQuantMemory(totalB, 0, activeB, kvTier, quantId, contextLength, hardwareId, {
            ...options,
            modelNameHint: h.id,
          })
        : null;

    rows.push({
      key: `hf:${h.id}`,
      displayName: h.id,
      family: h.family,
      originType: 'huggingface',
      isMoE,
      weightClass:
        totalB === null
          ? null
          : totalB <= 60
          ? 'compact'
          : totalB <= 190
          ? 'mid-flash'
          : totalB <= 560
          ? 'heavy-engram'
          : 'frontier',
      totalB,
      backboneB: totalB,
      activeB,
      engramB: 0,
      kvTier,
      contextLength: null,
      promptPricePerM: null,
      completionPricePerM: null,
      blendedPricePerM: null,
      downloads: h.downloads,
      likes: h.likes,
      trendingScore: h.trendingScore,
      formats: h.formats,
      license: h.license,
      licenseNote: h.license,
      provider: h.author || null,
      hosting: 'Hugging Face / self-host open weights',
      access: 'local-open',
      modality: 'text',
      provenance: {
        weights: totalB !== null ? 'estimate' : 'unknown',
        context: 'unknown',
        pricing: 'n/a',
        note: 'Live Hugging Face catalog snapshot; parameter counts inferred from model metadata when available.',
      },
      derivation: inferLiveModelDerivation(h.id, h.name, h.family, h.author, {
        hfBaseModel: h.baseModelId,
        hfBaseRelation: h.baseModelRelation,
      }),
      curatedId: null,
      openrouterUrl: null,
      huggingfaceUrl: h.url,
      openrouterId: null,
      huggingfaceId: h.id,
      quantEstimate,
      costPerMillionTokEfficiency: null,
    });
  }

  return rows;
}

export function formatCompactNumber(num: number | null): string {
  if (num === null || !Number.isFinite(num)) return '—';
  if (num >= 1_000_000_000) return `${(num / 1_000_000_000).toFixed(2)}B`;
  if (num >= 1_000_000) return `${(num / 1_000_000).toFixed(2)}M`;
  if (num >= 1_000) return `${(num / 1_000).toFixed(1)}K`;
  return num.toString();
}

export function formatParams(b: number | null): string {
  if (b === null || !Number.isFinite(b)) return '—';
  if (b >= 1000) return `${(b / 1000).toFixed(2).replace(/\.00$/, '')}T`;
  if (b < 10) return `${b.toFixed(1)}B`;
  return `${Math.round(b)}B`;
}

export function formatPrice(val: number | null): string {
  if (val === null || !Number.isFinite(val)) return '—';
  if (val === 0) return 'Free';
  if (val < 0.01) return `$${val.toFixed(4)}`;
  if (val < 1) return `$${val.toFixed(3)}`;
  return `$${val.toFixed(2)}`;
}

export function formatContext(ctx: number | null): string {
  if (!ctx || !Number.isFinite(ctx)) return '—';
  if (ctx >= 1_000_000) return `${(ctx / 1_000_000).toFixed(ctx % 1_000_000 === 0 ? 0 : 1)}M`;
  return `${Math.round(ctx / 1000)}k`;
}

export function safeExternalHref(url: string | null): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

export function exportRowsToCsv(rows: UnifiedModelRow[], quantLabel: string): void {
  const headers = [
    'Model',
    'Family',
    'Source',
    'Origin / Lineage',
    'Base Model',
    'Base Maker',
    'Type',
    'Total Params (B)',
    'Active Params (B)',
    'Engram Offload (B)',
    'Context Window',
    'Prompt $/1M',
    'Output $/1M',
    'Blended $/1M',
    'HF Downloads',
    'HF Likes',
    'Formats',
    `Est VRAM (${quantLabel}) GB`,
    'Est DDR Offload GB',
    'Est KV Cache GB',
    'KV Precision',
    'Est Decode Tok/s',
    'Est Prefill Tok/s',
    'Est TTFT 4K (s)',
    'Est Quality %',
    'Hardware Fit',
  ];

  const escape = (val: unknown) => {
    const str = val === null || val === undefined ? '' : String(val);
    if (/[",\n]/.test(str)) {
      return `"${str.replace(/"/g, '""')}"`;
    }
    return str;
  };

  const lines = [headers.join(',')];
  for (const r of rows) {
    lines.push(
      [
        r.displayName,
        r.family,
        r.originType,
        `${ORIGIN_LABELS[r.derivation.kind]}${r.derivation.inferred ? ' (inferred)' : ''}`,
        r.derivation.baseModel ?? '',
        r.derivation.baseMaker ?? '',
        r.isMoE ? 'MoE' : 'Dense/Other',
        r.totalB ?? '',
        r.activeB ?? '',
        r.engramB || '',
        r.contextLength ?? '',
        r.promptPricePerM ?? '',
        r.completionPricePerM ?? '',
        r.blendedPricePerM ?? '',
        r.downloads ?? '',
        r.likes ?? '',
        r.formats.join(' | '),
        r.quantEstimate?.totalVramGb ?? '',
        r.quantEstimate?.engramRamGb ?? '',
        r.quantEstimate?.kvCacheGb ?? '',
        r.quantEstimate?.formula.kvQuantLabel ?? '',
        r.quantEstimate?.estTokensPerSec ?? '',
        r.quantEstimate?.estPrefillTokensPerSec ?? '',
        r.quantEstimate?.estTtft4kSec ?? '',
        r.quantEstimate?.qualityRetentionPct ?? '',
        r.quantEstimate?.fit ?? '',
      ]
        .map(escape)
        .join(',')
    );
  }

  const blob = new Blob([lines.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const link = document.createElement('a');
  const url = URL.createObjectURL(blob);
  link.href = url;
  link.download = `inference-model-atlas-top-list-${quantLabel.toLowerCase().replace(/[^a-z0-9]/g, '-')}.csv`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  URL.revokeObjectURL(url);
}
