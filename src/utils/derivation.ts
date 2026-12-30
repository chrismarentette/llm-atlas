import type { CuratedModel, ModelDerivation, ModelOriginKind } from '../types/atlas';

export const ORIGIN_ORDER: ModelOriginKind[] = [
  'original',
  'joint-collab',
  'same-maker-derived',
  'cross-maker-derivative',
  'quant-repack',
  'unknown',
];

export const ORIGIN_LABELS: Record<ModelOriginKind, string> = {
  original: 'Original / First-Party',
  'joint-collab': 'Joint / Co-Pretrained',
  'same-maker-derived': 'Same-Maker Derivative',
  'cross-maker-derivative': 'Cross-Maker Derivative',
  'quant-repack': 'Quant / Format Repack',
  unknown: 'Undisclosed / Verify',
};

export const ORIGIN_SHORT_LABELS: Record<ModelOriginKind, string> = {
  original: 'First-Party',
  'joint-collab': 'Joint Build',
  'same-maker-derived': 'Same-Maker Derived',
  'cross-maker-derivative': 'Derived (Other Maker)',
  'quant-repack': 'Quant Repack',
  unknown: 'Verify Origin',
};

export const ORIGIN_DESCRIPTIONS: Record<ModelOriginKind, string> = {
  original: 'Architecture and base weights published as an original first-party model from the listed maker.',
  'joint-collab': 'Co-pretrained or jointly developed across multiple organizations rather than solely by one maker.',
  'same-maker-derived': 'Continued training, looped adaptation, distillation, or post-train iteration built on an earlier model from the same maker.',
  'cross-maker-derivative': 'Fine-tune, distillation, merge, or abliterated/uncensored build derived from another maker’s base weights.',
  'quant-repack': 'Third-party quantization or format conversion (GGUF/MLX/EXL2/AWQ/FP8) repackaging someone else’s weights.',
  unknown: 'Base ancestry is not publicly disclosed or could not be reliably inferred from catalog metadata.',
};

export const ORIGIN_BADGE_STYLES: Record<ModelOriginKind, string> = {
  original: 'bg-good-bg text-good-ink border-good-border',
  'joint-collab': 'bg-warn-bg text-warn-ink-strong border-warn-border',
  'same-maker-derived': 'bg-info-bg text-info-ink border-info-border',
  'cross-maker-derivative': 'bg-warn-bg text-warn-ink-strong border-warn-border',
  'quant-repack': 'bg-surface-muted text-ink-secondary border-border-strong',
  unknown: 'bg-surface-muted text-ink-muted border-border-hairline',
};

export function getModelDerivation(model: CuratedModel): ModelDerivation {
  if (model.derivation) return model.derivation;
  if (model.openness === 'closed-api' || model.totalB <= 0) {
    return {
      kind: 'unknown',
      note: 'Closed API model; underlying base ancestry is undisclosed by the vendor.',
    };
  }
  return {
    kind: 'unknown',
    inferred: true,
    note: 'No verified derivation metadata recorded yet.',
  };
}

/** True when a row needs explicit visual delineation so it is not misread as a brand-new standalone base model. */
export function needsOriginCallout(derivation: ModelDerivation): boolean {
  return (
    derivation.kind === 'joint-collab' ||
    derivation.kind === 'same-maker-derived' ||
    derivation.kind === 'cross-maker-derivative' ||
    derivation.kind === 'quant-repack' ||
    Boolean(derivation.multiModelBundle)
  );
}

/** Crisp one-line summary for tables, cards, and CSV exports. */
export function formatDerivationLine(derivation: ModelDerivation): string | null {
  if (derivation.kind === 'original' && !derivation.multiModelBundle && !derivation.baseModel) {
    return null;
  }
  const parts: string[] = [];
  if (derivation.baseModel) {
    parts.push(
      derivation.baseMaker
        ? `Base: ${derivation.baseModel} (${derivation.baseMaker})`
        : `Base: ${derivation.baseModel}`
    );
  } else if (derivation.baseMaker) {
    parts.push(`Upstream maker: ${derivation.baseMaker}`);
  }
  if (derivation.multiModelBundle) {
    parts.push('Bundles multiple separate makers');
  }
  if (derivation.inferred && parts.length > 0) {
    parts.push('inferred from ID');
  }
  return parts.length > 0 ? parts.join(' · ') : null;
}

const QUANT_REPACK_AUTHORS = new Set([
  'bartowski',
  'unsloth',
  'lmstudio-community',
  'mlx-community',
  'quantfactory',
  'mradermacher',
  'thebloke',
  'turboderp',
  'lone-striker',
  'lonestriker',
  'maziyarpanahi',
  'neuralmagic',
  'solidrust',
  'tensorblock',
  'bullerwins',
  'devquake',
  'exl2',
  'aesir-labs',
]);

const COMMUNITY_DERIVATIVE_AUTHORS = new Set([
  'nousresearch',
  'cognitivecomputations',
  'huihui-ai',
  'teknium',
  'failspy',
  'arcee-ai',
  'mlabonne',
  'jondurbin',
  'sauerkrautlm',
  'grimjim',
  'anthracite-org',
  'thedrummer',
  'sao10k',
  'open-orca',
  'ehartford',
  'winglian',
  'allenai',
  'tatsu-lab',
  'vicgalle',
  'dphn',
  'trohrbaugh',
  'conceptcountry',
  'teriminal-rsi',
  'agentionai',
]);

const OFFICIAL_MAKER_AUTHORS: Array<{ author: string; maker: string }> = [
  { author: 'qwen', maker: 'Alibaba Qwen' },
  { author: 'alibaba', maker: 'Alibaba Qwen' },
  { author: 'deepseek-ai', maker: 'DeepSeek' },
  { author: 'deepseek', maker: 'DeepSeek' },
  { author: 'mistralai', maker: 'Mistral AI' },
  { author: 'meta-llama', maker: 'Meta' },
  { author: 'meta', maker: 'Meta' },
  { author: 'google', maker: 'Google' },
  { author: 'nvidia', maker: 'NVIDIA' },
  { author: 'moonshotai', maker: 'Moonshot AI' },
  { author: 'z-ai', maker: 'Z.ai (Zhipu)' },
  { author: 'zai-org', maker: 'Z.ai (Zhipu)' },
  { author: 'thudm', maker: 'Z.ai (Zhipu)' },
  { author: 'tencent', maker: 'Tencent' },
  { author: 'minimaxai', maker: 'MiniMax' },
  { author: 'minimax', maker: 'MiniMax' },
  { author: 'openai', maker: 'OpenAI' },
  { author: 'anthropic', maker: 'Anthropic' },
  { author: 'x-ai', maker: 'xAI' },
  { author: 'xai', maker: 'xAI' },
  { author: 'microsoft', maker: 'Microsoft' },
  { author: 'cohereforai', maker: 'Cohere' },
  { author: 'cohere', maker: 'Cohere' },
  { author: 'ibm-granite', maker: 'IBM' },
  { author: 'ibm', maker: 'IBM' },
];

/**
 * Verified rebranded derivatives whose public brand names do not necessarily
 * include the upstream base family (e.g. Qwen/Gemma) in the model ID.
 * Only verified public lineages belong here — never guesses.
 */
const VERIFIED_REBRANDED_DERIVATIVES: Array<{
  re: RegExp;
  baseModel: string;
  baseMaker: string;
  kind?: ModelOriginKind;
  note: string;
}> = [
  {
    re: /\bornith(?:[-_\s]?\d|\b)/i,
    baseModel: 'Qwen 3.5 / 3.6 (Gemma for select dense variants)',
    baseMaker: 'Alibaba Qwen',
    note: 'Ornith applies RL and self-scaffolding post-training on top of Qwen base models (and Gemma on select dense variants) — not an independent base architecture.',
  },
  {
    re: /\bedge[\s_-]?0\b|\bedge[\s_-]?zero\b|\bedgezero\b/i,
    baseModel: 'Qwen3.5-MoE / Qwen3.8-Flash-Next',
    baseMaker: 'Alibaba Qwen',
    note: 'Edge0 (Edge Zero) adapts Qwen MoE foundations into SSD/disk-streamed latent MoE builds with pre-routers — derived from Alibaba Qwen, not a separate base.',
  },
  {
    re: /\barete[-_\s]?27b\b/i,
    baseModel: 'Qwen3.8-27B',
    baseMaker: 'Alibaba Qwen',
    note: 'Nous Research Arete-27B is an alignment fine-tune built on Alibaba Qwen’s Qwen3.8-27B.',
  },
  {
    re: /\bterminal[-_\s]?rsi[-_\s]?27b\b/i,
    baseModel: 'Qwen3.8-27B',
    baseMaker: 'Alibaba Qwen',
    note: 'Terminal-RSI-27B is an agentic/terminal-focused fine-tune built on Alibaba Qwen’s Qwen3.8-27B.',
  },
  {
    re: /\bsignal[-_\s]?3\.8[-_\s]?27b\b/i,
    baseModel: 'Qwen3.8-27B',
    baseMaker: 'Alibaba Qwen',
    note: 'Signal-3.8-27B is a coding LoRA/merge derivative built on Alibaba Qwen’s Qwen3.8-27B.',
  },
  {
    re: /\bqwen[-_\s]?concept[-_\s]?27b\b/i,
    baseModel: 'Qwen3.8-27B',
    baseMaker: 'Alibaba Qwen',
    note: 'Qwen Concept 27B is a weight-space edited derivative of Alibaba Qwen’s Qwen3.8-27B.',
  },
  {
    re: /\b(?:thinking[-_\s]?cap|swift[-_\s]?1\.5)[^\n]{0,20}27b\b|\b27b[^\n]{0,20}(?:thinking[-_\s]?cap|swift[-_\s]?1\.5)\b/i,
    baseModel: 'Qwen3.8-27B',
    baseMaker: 'Alibaba Qwen',
    note: 'Reasoning-budget derivative fine-tuned from Alibaba Qwen’s Qwen3.8-27B.',
  },
  {
    re: /\bqwen3\.8[-_\s]?27b[-_\s]?pi\b|\bqwenpi\b/i,
    baseModel: 'Qwen3.8-27B',
    baseMaker: 'Alibaba Qwen',
    note: 'Agentic/tool-calling derivative built on Alibaba Qwen’s Qwen3.8-27B.',
  },
];

const UPSTREAM_FAMILY_PATTERNS: Array<{
  re: RegExp;
  specificRe: RegExp;
  baseModel: string;
  baseMaker: string;
  officialAuthors: string[];
}> = [
  {
    re: /\bqwen[\s_-]?(?:\d+(?:\.\d+)?)?/i,
    specificRe: /(qwen[\s_-]?\d+(?:\.\d+)?(?:[-_\s]?(?:flash[-_\s]?next|next|max|vl|coder|omni|instruct|base|moe))?(?:[-_\s]?\d+(?:\.\d+)?[bB](?:[-_\s]?a\d+(?:\.\d+)?[bB])?)?)/i,
    baseModel: 'Qwen family',
    baseMaker: 'Alibaba Qwen',
    officialAuthors: ['qwen', 'alibaba'],
  },
  {
    re: /\bllama[\s_-]?(?:\d+(?:\.\d+)?)?/i,
    specificRe: /(llama[\s_-]?\d+(?:\.\d+)?(?:[-_\s]?\d+(?:\.\d+)?[bB])?)/i,
    baseModel: 'Llama family',
    baseMaker: 'Meta',
    officialAuthors: ['meta-llama', 'meta'],
  },
  {
    re: /\bdeepseek[\s_-]?(?:r1|v\d+(?:\.\d+)?)?/i,
    specificRe: /(deepseek[\s_-]?(?:r1|v\d+(?:\.\d+)?)(?:[-_\s]?(?:flash|lite|zero|pro))?)/i,
    baseModel: 'DeepSeek family',
    baseMaker: 'DeepSeek',
    officialAuthors: ['deepseek-ai', 'deepseek'],
  },
  {
    re: /\bgemma[\s_-]?(?:\d+(?:\.\d+)?)?/i,
    specificRe: /(gemma[\s_-]?\d+(?:\.\d+)?(?:[-_\s]?\d+(?:\.\d+)?[bB])?)/i,
    baseModel: 'Gemma family',
    baseMaker: 'Google',
    officialAuthors: ['google'],
  },
  {
    re: /\bmixtral|\bmistral\b|\bmistral-?small|\bmistral-?large|\bministral/i,
    specificRe: /((?:mixtral|ministral|mistral(?:[-_\s]?(?:small|large|nemo|nano))?)(?:[-_\s]?\d+(?:\.\d+)?(?:[-_\s]?\d+[bB])?)?)/i,
    baseModel: 'Mistral family',
    baseMaker: 'Mistral AI',
    officialAuthors: ['mistralai'],
  },
  {
    re: /\bglm[\s_-]?(?:\d+(?:\.\d+)?)?/i,
    specificRe: /(glm[\s_-]?\d+(?:\.\d+)?(?:[-_\s]?(?:flash|air))?)/i,
    baseModel: 'GLM family',
    baseMaker: 'Z.ai (Zhipu)',
    officialAuthors: ['z-ai', 'zai-org', 'thudm'],
  },
  {
    re: /\bkimi[\s_-]?k?\d/i,
    specificRe: /(kimi[\s_-]?k?\d+(?:\.\d+)?)/i,
    baseModel: 'Kimi family',
    baseMaker: 'Moonshot AI',
    officialAuthors: ['moonshotai'],
  },
  {
    re: /\bphi[\s_-]?(?:\d+(?:\.\d+)?)?/i,
    specificRe: /(phi[\s_-]?\d+(?:\.\d+)?(?:[-_\s]?(?:mini|medium|plus))?)/i,
    baseModel: 'Phi family',
    baseMaker: 'Microsoft',
    officialAuthors: ['microsoft'],
  },
];

function extractAuthor(id: string, fallback?: string | null): string {
  const slashIdx = id.indexOf('/');
  if (slashIdx > 0) return id.slice(0, slashIdx).toLowerCase().trim();
  return (fallback ?? '').toLowerCase().trim();
}

function cleanBaseLabel(raw: string): string {
  return raw.replace(/[_]+/g, '-').replace(/\s+/g, ' ').replace(/[- ]+$/, '').trim();
}

function matchBaseFromText(text: string): { baseModel: string; baseMaker: string; officialAuthors: string[] } | null {
  for (const pat of UPSTREAM_FAMILY_PATTERNS) {
    if (pat.re.test(text)) {
      const specific = text.match(pat.specificRe)?.[1];
      const cleaned = specific ? cleanBaseLabel(specific) : '';
      const baseModel = cleaned && cleaned.length >= 4 && cleaned.length <= 42 ? cleaned : pat.baseModel;
      return { baseModel, baseMaker: pat.baseMaker, officialAuthors: pat.officialAuthors };
    }
  }
  return null;
}

function makerForAuthor(author: string): string | null {
  const lower = author.toLowerCase();
  return OFFICIAL_MAKER_AUTHORS.find((m) => m.author === lower)?.maker ?? null;
}

export interface LiveDerivationHints {
  /** Authoritative upstream repo from HF base_model:* tags / cardData.base_model. */
  hfBaseModel?: string | null;
  /** HF relationship tag (finetune, quantized, merge, adapter). */
  hfBaseRelation?: string | null;
  /** Upstream base model phrase extracted from OpenRouter model description. */
  openRouterBaseHint?: string | null;
}

/**
 * Classifies live OpenRouter / Hugging Face catalog rows in priority order:
 *   1. Authoritative Hugging Face `base_model:` card metadata (inferred: false)
 *   2. Verified rebranded-derivative registry (Ornith, Edge0, Arete-27B, etc.) (inferred: false)
 *   3. OpenRouter description ancestry hint (inferred: true)
 *   4. Conservative ID/author regex heuristics (inferred: true)
 */
export function inferLiveModelDerivation(
  id: string,
  name: string,
  _family: string,
  authorOrProvider?: string | null,
  hints: LiveDerivationHints = {}
): ModelDerivation {
  const lowerId = id.toLowerCase();
  const hay = `${id} ${name}`.toLowerCase();
  const author = extractAuthor(id, authorOrProvider);

  // 1. Authoritative Hugging Face base_model metadata (handles rebranded models that hide their base name!)
  if (hints.hfBaseModel && hints.hfBaseModel.trim()) {
    const baseRepo = hints.hfBaseModel.trim();
    const baseAuthor = extractAuthor(baseRepo);
    const baseInfo = matchBaseFromText(baseRepo);
    const baseMaker = makerForAuthor(baseAuthor) ?? baseInfo?.baseMaker;
    const rel = hints.hfBaseRelation?.toLowerCase() ?? null;
    const sameAuthor = Boolean(author && baseAuthor && author === baseAuthor);
    const sameMaker = Boolean(
      author &&
        baseInfo &&
        baseInfo.officialAuthors.includes(author)
    );

    if (rel === 'quantized' || QUANT_REPACK_AUTHORS.has(author)) {
      return {
        kind: 'quant-repack',
        baseModel: baseRepo,
        baseMaker,
        note: `Declared in Hugging Face model card as a quantized repack of ${baseRepo}.`,
        inferred: false,
      };
    }
    if (sameAuthor || sameMaker) {
      return {
        kind: 'same-maker-derived',
        baseModel: baseRepo,
        baseMaker,
        note: `Declared in Hugging Face model card as derived${rel ? ` (${rel})` : ''} from same-maker base ${baseRepo}.`,
        inferred: false,
      };
    }
    return {
      kind: 'cross-maker-derivative',
      baseModel: baseRepo,
      baseMaker,
      note: `Declared in Hugging Face model card as derived${rel ? ` (${rel})` : ''} from ${baseRepo}${baseMaker ? ` (${baseMaker})` : ''}.`,
      inferred: false,
    };
  }

  // 2. Verified rebranded derivatives (e.g., Ornith, Edge0 / Edge Zero, Arete-27B, Terminal-RSI-27B)
  for (const entry of VERIFIED_REBRANDED_DERIVATIVES) {
    if (entry.re.test(hay)) {
      if (QUANT_REPACK_AUTHORS.has(author)) {
        return {
          kind: 'quant-repack',
          baseModel: entry.baseModel,
          baseMaker: entry.baseMaker,
          note: `Third-party quant repack of a derivative built on ${entry.baseMaker}. ${entry.note}`,
          inferred: false,
        };
      }
      return {
        kind: entry.kind ?? 'cross-maker-derivative',
        baseModel: entry.baseModel,
        baseMaker: entry.baseMaker,
        note: entry.note,
        inferred: false,
      };
    }
  }

  // 3. OpenRouter description ancestry hint (e.g., "fine-tuned from Qwen3.8-27B")
  if (hints.openRouterBaseHint && hints.openRouterBaseHint.trim()) {
    const hintText = hints.openRouterBaseHint.trim();
    const baseInfo = matchBaseFromText(hintText);
    const sameMaker = Boolean(author && baseInfo && baseInfo.officialAuthors.includes(author));
    return {
      kind: sameMaker ? 'same-maker-derived' : 'cross-maker-derivative',
      baseModel: baseInfo?.baseModel ?? hintText,
      baseMaker: baseInfo?.baseMaker,
      note: `Vendor/catalog description notes derivation from "${hintText}" (verify upstream model card).`,
      inferred: true,
    };
  }

  // 4. Explicit cross-maker distillation patterns (e.g., DeepSeek-R1-Distill-Qwen-32B, Llama-3.1-Nemotron)
  const distillMatch = hay.match(/distill[-_\s]*(qwen[\d.]*(?:-\d+b)?|llama[\d.]*(?:-\d+b)?|gemma[\d.]*|mistral[\d.]*)/i);
  if (distillMatch) {
    const target = distillMatch[1];
    const baseInfo = matchBaseFromText(target);
    return {
      kind: 'cross-maker-derivative',
      baseModel: baseInfo?.baseModel ?? target,
      baseMaker: baseInfo?.baseMaker,
      note: 'Distilled checkpoint built onto another maker’s base weights (inferred from model name).',
      inferred: true,
    };
  }

  // NVIDIA Nemotron variants built on Llama / Qwen / DeepSeek
  if (hay.includes('nemotron') && /\b(llama|qwen|deepseek|mistral)\b/i.test(hay)) {
    const baseInfo = matchBaseFromText(hay.replace(/nemotron/gi, ''));
    return {
      kind: 'cross-maker-derivative',
      baseModel: baseInfo?.baseModel ?? 'Third-party base',
      baseMaker: baseInfo?.baseMaker,
      note: 'Nemotron post-trained derivative on another maker’s base weights (inferred from model ID).',
      inferred: true,
    };
  }

  // 5. Third-party quantization / format repacks
  const looksLikeQuantSuffix = /[-_](gguf|mlx|exl2|exl3|awq|gptq|fp8[-_]dynamic|nvfp4[-_]gguf|iq\d|q[2-8]_k)/i.test(lowerId);
  if (QUANT_REPACK_AUTHORS.has(author)) {
    const baseInfo = matchBaseFromText(hay);
    return {
      kind: 'quant-repack',
      baseModel: baseInfo?.baseModel,
      baseMaker: baseInfo?.baseMaker,
      note: `Repackaged / quantized build uploaded by ${author || 'a third party'}, not the original base weights.`,
      inferred: true,
    };
  }
  if (looksLikeQuantSuffix) {
    const baseInfo = matchBaseFromText(hay);
    if (baseInfo && author && !baseInfo.officialAuthors.includes(author)) {
      return {
        kind: 'quant-repack',
        baseModel: baseInfo.baseModel,
        baseMaker: baseInfo.baseMaker,
        note: `Third-party quantized format repack of ${baseInfo.baseMaker} weights (inferred from repo name).`,
        inferred: true,
      };
    }
  }

  // 6. Explicit derivative keywords (abliterated, uncensored, heretic, hermes, dolphin, merge, finetune, SFT/DPO/GRPO)
  const derivativeKw =
    /\b(abliterated|uncensored|heretic|hermes[-_\s]?\d*|dolphin[-_\s]?\d*|loras?|merged?|finetune|sft|dpo|grpo|rp[-_\s]?tune|derestricted|terse[-_\s]?coder)\b/i.test(
      hay
    );
  if (COMMUNITY_DERIVATIVE_AUTHORS.has(author) || derivativeKw) {
    const baseInfo = matchBaseFromText(hay);
    if (baseInfo && author && baseInfo.officialAuthors.includes(author)) {
      return {
        kind: 'same-maker-derived',
        baseModel: baseInfo.baseModel,
        baseMaker: baseInfo.baseMaker,
        note: 'Post-trained / tuned variant from the original maker (inferred from model name).',
        inferred: true,
      };
    }
    return {
      kind: 'cross-maker-derivative',
      baseModel: baseInfo?.baseModel,
      baseMaker: baseInfo?.baseMaker,
      note: 'Community or third-party fine-tune, merge, or abliteration (inferred from repo/model ID).',
      inferred: true,
    };
  }

  // 7. Non-official uploader carrying an upstream maker's model family name
  const baseInfo = matchBaseFromText(hay);
  if (baseInfo && author && !baseInfo.officialAuthors.includes(author)) {
    const isKnownOtherMaker = OFFICIAL_MAKER_AUTHORS.some((m) => m.author === author);
    if (isKnownOtherMaker) {
      return {
        kind: 'cross-maker-derivative',
        baseModel: baseInfo.baseModel,
        baseMaker: baseInfo.baseMaker,
        note: `Published under a different organization (${author}) while naming ${baseInfo.baseModel} (verify license/base card).`,
        inferred: true,
      };
    }
    return {
      kind: 'cross-maker-derivative',
      baseModel: baseInfo.baseModel,
      baseMaker: baseInfo.baseMaker,
      note: `Third-party build referencing ${baseInfo.baseModel} (inferred from repo namespace; verify model card).`,
      inferred: true,
    };
  }

  // 8. Known official maker publishing its own model name (conservatively still marked inferred)
  if (baseInfo && author && baseInfo.officialAuthors.includes(author)) {
    return {
      kind: 'original',
      inferred: true,
      note: `Published under ${baseInfo.baseMaker}'s namespace (verify model card for any distill/post-train notes).`,
    };
  }

  return {
    kind: 'unknown',
    inferred: true,
    note: 'Live catalog entry without enough ID or base_model metadata to confirm whether it is original or derived.',
  };
}
