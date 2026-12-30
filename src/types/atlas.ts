export type FamilyKey =
  | 'qwen'
  | 'deepseek'
  | 'mistral'
  | 'tencent'
  | 'inkling'
  | 'amber'
  | 'anthropic'
  | 'openai'
  | 'google'
  | 'xai';

export type WeightClassId =
  | 'compact'
  | 'mid-flash'
  | 'heavy-engram'
  | 'frontier';

export type ModelOpenness = 'open-weight' | 'open-source' | 'closed-api';

/**
 * Orthogonal access axis:
 * - local-open: self-hostable open weights (runs locally / on your own hardware)
 * - api-open: open-weight model primarily consumed via hosted APIs (also self-hostable in principle)
 * - closed-api: proprietary cloud API only; weights are not published
 */
export type ModelAccess = 'local-open' | 'api-open' | 'closed-api';

export type ModelModality = 'text' | 'multimodal';

/** Field-level provenance / veracity marker for a curated or unified worksheet row. */
export type ProvenanceKind =
  | 'curated'
  | 'live'
  | 'disclosed'
  | 'estimate'
  | 'unknown'
  | 'n/a';

export interface ModelProvenance {
  /** Parameter/architecture weight facts. */
  weights: ProvenanceKind;
  /** Context-window fact. */
  context: ProvenanceKind;
  /** Pricing fact. */
  pricing: ProvenanceKind;
  /** Optional human-readable caveat about estimates/unknowns. */
  note?: string;
}

/**
 * Authorship / lineage distinction so derived, co-pretrained, or repackaged
 * builds are never mistaken for standalone first-party base architectures.
 */
export type ModelOriginKind =
  | 'original'
  | 'joint-collab'
  | 'same-maker-derived'
  | 'cross-maker-derivative'
  | 'quant-repack'
  | 'unknown';

export interface ModelDerivation {
  kind: ModelOriginKind;
  /** Upstream base model or blueprint name when derived/repackaged/co-pretrained. */
  baseModel?: string;
  /** Upstream maker(s) responsible for the base model or co-pretraining. */
  baseMaker?: string;
  /** Plain-language provenance explanation shown inline in tables/inspectors. */
  note?: string;
  /** True when classified heuristically from live catalog metadata rather than curated verification. */
  inferred?: boolean;
  /** True when a single reference card bundles unrelated models/makers side by side. */
  multiModelBundle?: boolean;
}

export type ArchitectureType =
  | 'moe'
  | 'dense'
  | 'hybrid-ssm'
  | 'looped'
  | 'multimodal'
  | 'other';

export type TechniqueId =
  | 'hybridLinear'
  | 'sparseAttn'
  | 'engram'
  | 'latentMoe'
  | 'looped'
  | 'residual'
  | 'drafter'
  | 'muonFp4';

export type KvTier = 'standard' | 'mla' | 'hybrid-linear' | 'sparse-csa';

export type QuantId =
  | 'bf16'
  | 'fp8'
  | 'q8_0'
  | 'mxfp4'
  | 'q4_k_m'
  | 'iq3_xxs'
  | 'iq2_xs';

export type KvQuantId = 'fp16' | 'fp8' | 'q8_0' | 'q4_0';

export type BuiltinHardwareId =
  | 'rtx24'
  | 'rtx5090'
  | 'mac32'
  | 'strix128'
  | 'spark128'
  | 'm4max128'
  | 'm3ultra512'
  | 'rtxpro6000'
  | 'h100'
  | 'h200'
  | 'cluster';

export type HardwareId = BuiltinHardwareId | (string & {});

export type AtlasTab = 'catalog' | 'map' | 'compare' | 'matrix' | 'qwen' | 'top' | 'engines';

export type EngineCategory =
  | 'datacenter'
  | 'universal'
  | 'llama-fork'
  | 'consumer-quant'
  | 'tiered-moe'
  | 'rust-native'
  | 'bespoke-hw'
  | 'vendor-edge'
  | 'legacy';

export type VerificationStatus =
  | 'VERIFIED'
  | 'UNVERIFIED'
  | 'CLEAN-ROOM ONLY'
  | 'QUIET'
  | 'MAINTENANCE'
  | 'ARCHIVED';

export type BackendTag =
  | 'cuda'
  | 'ada'
  | 'blackwell'
  | 'rocm'
  | 'strix-halo'
  | 'metal'
  | 'vulkan'
  | 'sycl'
  | 'cpu'
  | 'nvme';

export interface InferenceEngine {
  id: string;
  name: string;
  repo: string;
  repoUrl?: string;
  category: EngineCategory;
  status: VerificationStatus[];
  license: string;
  summary: string;
  backends: BackendTag[];
  formats: string[];
  /** Relative kernel/decode efficiency multiplier vs standard baseline (1.0). Editable by user. */
  defaultMultiplier: number;
  /** Whether engine natively supports built-in speculative drafters (MTP / DFlash2 / DSpark / DFly2). */
  supportsSpeculative: boolean;
  /** Whether engine supports tiered VRAM -> Host RAM / NVMe MoE offloading cleanly. */
  supportsOffload: boolean;
  /** Practical model or architecture affinity notes (e.g., Qwen4, DeepSeek-V4.1, Inkling-2-Mini). */
  modelAffinity: string[];
  /** Optional caution note (license, quiet status, installer audit). */
  note?: string;
}

export interface FamilyStyle {
  name: string;
  ink: string;
  softBg: string;
  border: string;
}

export interface TechniqueDefinition {
  id: TechniqueId;
  short: string;
  full: string;
  desc: string;
}

export interface LayerBlock {
  label: string;
  color: string;
  count: number;
  note: string;
}

export interface CuratedModel {
  id: string;
  name: string;
  shortName: string;
  org: string;
  family: FamilyKey;
  familyLabel: string;
  weightClass: WeightClassId;
  totalB: number;
  backboneB: number;
  activeB: number;
  baseActiveB?: number;
  totalDisplay: string;
  activeDisplay: string;
  sparsityPct: number;
  engramB: number;
  looped: boolean;
  loopDesc?: string;
  localFit: boolean;
  kvTier: KvTier;
  hasDrafter: boolean;
  matchKeywords: string[];
  summary: string;
  experts: {
    total: number;
    activeRouted: number;
    shared: number;
    latent: boolean;
  };
  layerPatternTitle: string;
  layerBlocks: LayerBlock[];
  extras: {
    memory: string;
    kv: string;
    drafter: string;
    quantOpt: string;
  };
  tags: string[];
  tech: Record<TechniqueId, 0 | 1 | 2>;
  techNotes: Partial<Record<TechniqueId, string>>;
  nativeFormat: string;
  /** Legacy weights-openness axis; kept for backwards compatibility with existing tabs. */
  openness?: ModelOpenness;
  /** Orthogonal access axis (local-open / api-open / closed-api). */
  access?: ModelAccess;
  /** License note for the weights or API terms. */
  license?: string;
  /** Organization that publishes/serves the model (defaults to org). */
  provider?: string;
  /** Where it can be hosted/run (self-host, vendor API, clouds). */
  hosting?: string;
  /** Primary interaction modality (text vs multimodal). */
  modality?: ModelModality;
  /** Optional reference context window for curated entries not matched live. */
  contextLength?: number;
  /** Field-level veracity/provenance markers. */
  provenance?: ModelProvenance;
  /** Verified origin/authorship classification (original vs joint vs derived). */
  derivation?: ModelDerivation;
  architectureType?: ArchitectureType;
  isUserAdded?: boolean;
}

/** Editorial pairing intent: both entries should be peer models in the same role and weight class. */
export type PresetPairingIntent = 'same-role-weight-class';

/**
 * Evergreen preset metadata. Curated defaults carry all fields; user-saved
 * browser presets may omit them (treated as custom, not editorial).
 */
export interface PresetFreshnessMeta {
  /** Weight-class archetype slug this pairing represents (must match WeightClassId). */
  archetype: WeightClassId;
  /** ISO date (YYYY-MM-DD) when the pairing/featured pair was last editorially reviewed. */
  reviewedAt: string;
  /** Expected review cadence in days; UI warns once elapsed days exceed this. */
  reviewCadenceDays: number;
  /** Documents that both models are paired as same-role peers within one weight class. */
  pairingIntent: PresetPairingIntent;
}

export interface WeightClassMeta extends PresetFreshnessMeta {
  id: WeightClassId;
  label: string;
  range: string;
  description: string;
  featuredPair: [string, string];
  tint: string;
  border: string;
}

export interface DiffPreset {
  id: string;
  label: string;
  classTag?: string;
  pair: [string, string];
  /** Optional on user-saved presets; present on curated defaults. */
  archetype?: WeightClassId;
  reviewedAt?: string;
  reviewCadenceDays?: number;
  pairingIntent?: PresetPairingIntent;
}

export interface QwenStage {
  stage: string;
  title: string;
  models: string;
  badge: string;
  delta: string;
  plain?: string;
  bullets: string[];
  accent: string;
  targetModelId: string;
  blocks: Array<{ label: string; color: string; flex: number }>;
}

export interface NormalizedOpenRouterModel {
  id: string;
  name: string;
  family: string;
  provider: string;
  contextLength: number;
  promptPricePerM: number | null;
  completionPricePerM: number | null;
  blendedPricePerM: number | null;
  inputCacheReadPerM: number | null;
  modality: string;
  tokenizer: string;
  instructType: string | null;
  createdAt: number | null;
  isFree: boolean;
  isMoEHint: boolean;
  inferredParamsB: number | null;
  inferredActiveB: number | null;
  /** Optional upstream base model phrase extracted from OpenRouter model description. */
  baseModelHint?: string | null;
  url: string;
}

export interface NormalizedHFModel {
  id: string;
  author: string;
  family: string;
  name: string;
  downloads: number;
  downloadsAllTime: number | null;
  likes: number;
  trendingScore: number;
  pipelineTag: string;
  library: string;
  formats: string[];
  license: string | null;
  gated: boolean;
  isMoEHint: boolean;
  inferredParamsB: number | null;
  inferredActiveB: number | null;
  /** Upstream base model repo declared in HF model card / base_model tags. */
  baseModelId?: string | null;
  /** HF base_model relationship when tagged (finetune, quantized, merge, adapter, base). */
  baseModelRelation?: string | null;
  lastModified: string | null;
  url: string;
}

export interface LiveCatalogPayload {
  fetchedAt: string;
  cacheAgeSeconds: number;
  cached?: boolean;
  nextRefreshAt?: string | null;
  sources: {
    openrouter: { ok: boolean; count: number; error: string | null };
    huggingface: { ok: boolean; count: number; error: string | null };
  };
  openrouterModels: NormalizedOpenRouterModel[];
  huggingfaceModels: NormalizedHFModel[];
  familyStats: Array<{
    family: string;
    openrouterCount: number;
    huggingfaceCount: number;
    totalDownloads: number;
    avgBlendedPricePerM: number | null;
  }>;
  formatStats: Array<{
    format: string;
    count: number;
    totalDownloads: number;
  }>;
}

export interface QuantPreset {
  id: QuantId;
  label: string;
  bitsPerWeight: number;
  overheadFactor: number;
  note: string;
  /** Indicative relative quality retention % vs BF16 baseline (conservative community guide). */
  qualityRetentionPct: number;
  pplDeltaNote: string;
  moeRouterNote?: string;
}

export interface KvQuantPreset {
  id: KvQuantId;
  label: string;
  /** Memory multiplier relative to FP16 KV cache. */
  memoryFactor: number;
  note: string;
}

export interface HardwareTarget {
  id: HardwareId;
  label: string;
  shortLabel: string;
  tier: 'consumer-gpu' | 'unified' | 'workstation' | 'datacenter';
  vramGb: number;
  hostRamGb: number;
  isUnified: boolean;
  bandwidthGbps: number;
  hostBandwidthGbps: number;
  /** Nominal dense BF16/FP16 peak compute in TFLOPs for rough prefill/TTFT modeling. */
  bf16Tflops?: number;
  baseUtilization: number;
  backends: BackendTag[];
  typicalUseCase: string;
  recommendedEngineIds: string[];
  isCustom?: boolean;
}

export interface HardwarePreset {
  id: string;
  name: string;
  hardwareId: HardwareId;
  customHardware?: HardwareTarget;
  engineId: string;
  quantId: QuantId;
  kvQuantId?: KvQuantId;
  contextLength: number;
  enableSpeculative: boolean;
  hwUtilOverride?: number;
  engineMultOverride?: number;
}

export interface FormulaBreakdown {
  bandwidthGbps: number;
  activeBytesGb: number;
  hwUtilization: number;
  engineMultiplier: number;
  offloadFactor: number;
  speculativeMultiplier: number;
  drafterLabel?: string;
  engineLabel: string;
  offloadMode: 'GPU-resident' | 'DDR Engram Table' | 'RAM Expert Overflow' | 'NVMe / Cluster Stream';
  kvQuantLabel: string;
  bf16Tflops: number;
}

export interface QuantEstimate {
  backboneVramGb: number;
  engramRamGb: number;
  kvCacheGb: number;
  totalVramGb: number;
  totalSystemGb: number;
  fit: 'Fits GPU' | 'Fits w/ Offload' | 'Multi-GPU';
  estTokensPerSec: number | null;
  estPrefillTokensPerSec: number | null;
  estTtft4kSec: number | null;
  qualityRetentionPct: number;
  localUseCaseTier:
    | 'Home Desktop / Unified'
    | 'Single-GPU / Unified Local'
    | 'Local (Single GPU + RAM Offload)'
    | 'Local High-RAM / Multi-GPU'
    | 'Datacenter / Multi-Node';
  suggestedEngines: string[];
  formula: FormulaBreakdown;
}

export interface UnifiedModelRow {
  key: string;
  displayName: string;
  family: string;
  originType: 'curated+live' | 'curated' | 'openrouter' | 'huggingface';
  isMoE: boolean;
  weightClass: WeightClassId | null;
  totalB: number | null;
  backboneB: number | null;
  activeB: number | null;
  engramB: number;
  kvTier: KvTier;
  contextLength: number | null;
  promptPricePerM: number | null;
  completionPricePerM: number | null;
  blendedPricePerM: number | null;
  downloads: number | null;
  likes: number | null;
  trendingScore: number | null;
  formats: string[];
  license: string | null;
  curatedId: string | null;
  /** Orthogonal access axis propagated from curated metadata or inferred from live source. */
  access: ModelAccess;
  licenseNote: string | null;
  provider: string | null;
  hosting: string | null;
  modality: ModelModality;
  provenance: ModelProvenance;
  /** Origin / derivative classification (curated or conservative live heuristic). */
  derivation: ModelDerivation;
  openrouterUrl: string | null;
  huggingfaceUrl: string | null;
  openrouterId: string | null;
  huggingfaceId: string | null;
  quantEstimate: QuantEstimate | null;
  costPerMillionTokEfficiency: number | null;
}

export interface HfConfigPayload {
  repo: string;
  architectures: string[];
  modelType: string | null;
  hiddenSize: number | null;
  numLayers: number | null;
  numAttentionHeads: number | null;
  numKvHeads: number | null;
  numExperts: number | null;
  numExpertsPerToken: number | null;
  maxPositionEmbeddings: number | null;
  vocabSize: number | null;
  torchDtype: string | null;
  quantMethod: string | null;
  fetchedAt: string;
  sourceUrl: string;
}

export interface OpenRouterEndpointItem {
  providerName: string;
  name: string;
  quantization: string;
  contextLength: number | null;
  maxCompletionTokens: number | null;
  promptPricePerM: number | null;
  completionPricePerM: number | null;
  inputCacheReadPerM: number | null;
  uptimeLast30m: number | null;
  status: number | null;
}

export interface OpenRouterEndpointsPayload {
  id: string;
  endpoints: OpenRouterEndpointItem[];
  fetchedAt: string;
}

export interface RuntimeReleaseItem {
  id: string;
  name: string;
  repo: string;
  tag: string;
  title: string;
  publishedAt: string | null;
  url: string;
  highlights: string[];
}

export interface RuntimeReleasesPayload {
  fetchedAt: string;
  ok: boolean;
  cached?: boolean;
  usingToken?: boolean;
  rateLimited?: boolean;
  cooldownUntil?: string | null;
  nextRefreshAt?: string | null;
  releases: RuntimeReleaseItem[];
}

export interface EngineRadarItem {
  source: 'github' | 'codeberg';
  repo: string;
  name: string;
  url: string;
  description: string;
  stars: number;
  pushedAt: string | null;
  license: string | null;
  language: string | null;
  topics: string[];
  queryTag: string;
  liveness: 'ACTIVE' | 'QUIET' | 'ARCHIVED';
  alreadyInRegistry: boolean;
}

export interface EngineRadarPayload {
  fetchedAt: string;
  ok: boolean;
  cached?: boolean;
  usingToken: boolean;
  rateLimited?: boolean;
  cooldownUntil?: string | null;
  nextRefreshAt?: string | null;
  sourcesChecked: string[];
  candidates: EngineRadarItem[];
  error?: string | null;
}
