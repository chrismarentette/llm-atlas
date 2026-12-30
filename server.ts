import dotenv from 'dotenv';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createServer as createViteServer } from 'vite';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const CACHE_TTL_MS = 10 * 60 * 1000;
const UPSTREAM_TIMEOUT_MS = 12_000;

// Fixed allowlisted public API endpoints (no user-supplied URLs ever fetched)
const OPENROUTER_MODELS_URL = 'https://openrouter.ai/api/v1/models';
const HF_TOP_DOWNLOADS_URL =
  'https://huggingface.co/api/models?pipeline_tag=text-generation&sort=downloads&direction=-1&limit=80&full=true';
const HF_TRENDING_URL =
  'https://huggingface.co/api/models?pipeline_tag=text-generation&sort=trendingScore&direction=-1&limit=60&full=true';
const HF_GGUF_URL =
  'https://huggingface.co/api/models?pipeline_tag=text-generation&filter=gguf&sort=downloads&direction=-1&limit=40&full=true';

const RUNTIME_RELEASE_REPOS: Array<{ id: string; name: string; repo: string }> = [
  { id: 'llama-cpp', name: 'llama.cpp', repo: 'ggml-org/llama.cpp' },
  { id: 'vllm', name: 'vLLM', repo: 'vllm-project/vllm' },
  { id: 'sglang', name: 'SGLang', repo: 'sgl-project/sglang' },
  { id: 'mlx-lm', name: 'MLX / mlx-lm', repo: 'ml-explore/mlx-lm' },
  { id: 'exllamav3', name: 'ExLlamaV3', repo: 'turboderp-org/exllamav3' },
];

const HF_REPO_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}\/[a-zA-Z0-9][a-zA-Z0-9._-]{0,95}$/;
const OR_MODEL_RE = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}\/[a-zA-Z0-9][a-zA-Z0-9._:-]{0,95}$/;
const DETAIL_CACHE_TTL_MS = 30 * 60 * 1000;
const DETAIL_CACHE_MAX = 80;

interface NormalizedOpenRouterModel {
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
  baseModelHint?: string | null;
  url: string;
}

interface NormalizedHFModel {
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
  baseModelId?: string | null;
  baseModelRelation?: string | null;
  lastModified: string | null;
  url: string;
}

interface LiveCatalogPayload {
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

const CATALOG_REFRESH_COOLDOWN_MS = 60 * 1000;
const GITHUB_REFRESH_COOLDOWN_MS = 5 * 60 * 1000;
const DEFAULT_RATE_LIMIT_COOLDOWN_MS = 15 * 60 * 1000;
const MAX_COOLDOWN_MS = 60 * 60 * 1000;

interface RateLimitState {
  cooldownUntil: number;
  remaining: number | null;
}

const githubCoreRateLimit: RateLimitState = { cooldownUntil: 0, remaining: null };
const githubSearchRateLimit: RateLimitState = { cooldownUntil: 0, remaining: null };

let cachedCatalog: { timestamp: number; payload: LiveCatalogPayload } | null = null;
let inflightSync: Promise<LiveCatalogPayload> | null = null;

class UpstreamHttpError extends Error {
  status: number;
  retryAfterMs: number | null;
  rateLimitRemaining: number | null;
  rateLimitResetMs: number | null;

  constructor(
    status: number,
    retryAfterMs: number | null,
    rateLimitRemaining: number | null,
    rateLimitResetMs: number | null
  ) {
    super(`HTTP ${status}`);
    this.status = status;
    this.retryAfterMs = retryAfterMs;
    this.rateLimitRemaining = rateLimitRemaining;
    this.rateLimitResetMs = rateLimitResetMs;
  }
}

function parseRetryAfterMs(headerVal: string | null): number | null {
  if (!headerVal) return null;
  const trimmed = headerVal.trim();
  const seconds = Number(trimmed);
  if (Number.isFinite(seconds) && seconds >= 0) {
    return Math.min(seconds * 1000, MAX_COOLDOWN_MS);
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    const delta = dateMs - Date.now();
    return delta > 0 ? Math.min(delta, MAX_COOLDOWN_MS) : 0;
  }
  return null;
}

function recordGitHubHeaders(headers: Headers, bucket: RateLimitState, status: number): void {
  const remainingRaw = headers.get('x-ratelimit-remaining');
  const resetRaw = headers.get('x-ratelimit-reset');
  const retryAfterMs = parseRetryAfterMs(headers.get('retry-after'));

  const remaining = remainingRaw !== null ? Number(remainingRaw) : null;
  if (remaining !== null && Number.isFinite(remaining)) {
    bucket.remaining = remaining;
  }

  const resetSec = resetRaw !== null ? Number(resetRaw) : null;
  const resetMs = resetSec !== null && Number.isFinite(resetSec) ? resetSec * 1000 : null;

  if (status === 429 || (status === 403 && remaining === 0)) {
    const target =
      retryAfterMs !== null
        ? Date.now() + retryAfterMs
        : resetMs !== null && resetMs > Date.now()
        ? Math.min(resetMs + 5_000, Date.now() + MAX_COOLDOWN_MS)
        : Date.now() + DEFAULT_RATE_LIMIT_COOLDOWN_MS;
    bucket.cooldownUntil = Math.max(bucket.cooldownUntil, target);
  } else if (remaining === 0 && resetMs !== null && resetMs > Date.now()) {
    // Proactively pause before triggering a 403 on the next request
    bucket.cooldownUntil = Math.max(
      bucket.cooldownUntil,
      Math.min(resetMs + 5_000, Date.now() + MAX_COOLDOWN_MS)
    );
  }
}

function formatCooldownIso(cooldownUntil: number): string | null {
  return cooldownUntil > Date.now() ? new Date(cooldownUntil).toISOString() : null;
}

function inferFamilyFromText(raw: string): string {
  const s = raw.toLowerCase();
  if (s.includes('qwen') || s.includes('qwq')) return 'Qwen';
  if (s.includes('deepseek')) return 'DeepSeek';
  if (s.includes('mistral') || s.includes('mixtral') || s.includes('codestral') || s.includes('devstral')) return 'Mistral';
  if (s.includes('hunyuan') || s.includes('hy4') || s.includes('tencent')) return 'Tencent';
  if (s.includes('kimi') || s.includes('moonshot')) return 'Kimi';
  if (s.includes('glm') || s.includes('zhipu') || s.includes('z.ai') || s.includes('zai-') || s.includes('chatglm')) return 'GLM';
  if (s.includes('nemotron') || s.includes('nvidia')) return 'Nemotron';
  if (s.includes('minimax')) return 'MiniMax';
  if (s.includes('inkling') || s.includes('thinking-machines')) return 'Inkling';
  if (s.includes('llama') || s.includes('meta-llama')) return 'Llama';
  if (s.includes('gemma') || s.includes('gemini') || s.includes('google/')) return 'Google';
  if (s.includes('claude') || s.includes('anthropic')) return 'Anthropic';
  if (s.includes('gpt-') || s.includes('o1') || s.includes('o3') || s.includes('o4') || s.includes('openai/')) return 'OpenAI';
  if (s.includes('phi-') || s.includes('microsoft/')) return 'Phi';
  if (s.includes('command') || s.includes('cohere')) return 'Cohere';
  if (s.includes('grok') || s.includes('x-ai/')) return 'xAI';
  if (s.includes('granite') || s.includes('ibm')) return 'Granite';
  return 'Other';
}

function parseParamsFromText(raw: string): { totalB: number | null; activeB: number | null } {
  // Match MoE patterns like "235B-A22B", "30b-a3b", "671B A37B"
  const moeMatch = raw.match(/(\d+(?:\.\d+)?)\s*([tTbB])\s*[-_ ]?\s*[aA]\s*(\d+(?:\.\d+)?)\s*[bB]/);
  if (moeMatch) {
    const val = Number.parseFloat(moeMatch[1]);
    const unit = moeMatch[2].toLowerCase();
    const totalB = unit === 't' ? val * 1000 : val;
    const activeB = Number.parseFloat(moeMatch[3]);
    if (Number.isFinite(totalB) && Number.isFinite(activeB) && totalB > 0 && activeB > 0) {
      return { totalB, activeB };
    }
  }

  // Match Mixtral-style "8x7B" / "8x22B"
  const expertMultMatch = raw.match(/(\d+)x(\d+(?:\.\d+)?)\s*[bB]/);
  if (expertMultMatch) {
    const experts = Number.parseInt(expertMultMatch[1], 10);
    const size = Number.parseFloat(expertMultMatch[2]);
    if (experts > 1 && size > 0) {
      // Rough effective total ~ 0.65 * experts * size for shared non-FFN layers, active ~ 2 * size
      return {
        totalB: Number((experts * size * 0.83).toFixed(1)),
        activeB: Number((size * 1.9).toFixed(1)),
      };
    }
  }

  // Match standalone "120B", "70B", "1.5T", "8B", "32B", "0.6B"
  const sizeMatch = raw.match(/(?:^|[^a-zA-Z0-9])(\d+(?:\.\d+)?)\s*([tTbB])(?:[^a-zA-Z0-9]|$)/);
  if (sizeMatch) {
    const val = Number.parseFloat(sizeMatch[1]);
    const unit = sizeMatch[2].toLowerCase();
    const totalB = unit === 't' ? val * 1000 : val;
    if (Number.isFinite(totalB) && totalB >= 0.1 && totalB <= 5000) {
      return { totalB, activeB: null };
    }
  }

  return { totalB: null, activeB: null };
}

function isMoERepository(raw: string, tags: string[] = []): boolean {
  const s = raw.toLowerCase();
  const joinedTags = tags.join(' ').toLowerCase();
  return (
    s.includes('moe') ||
    s.includes('mixtral') ||
    /\d+b[-_ ]?a\d+(\.\d+)?b/.test(s) ||
    /\d+x\d+b/.test(s) ||
    s.includes('deepseek-v3') ||
    s.includes('deepseek-r1') ||
    s.includes('deepseek-v4') ||
    s.includes('qwen3') ||
    s.includes('qwen4') ||
    s.includes('kimi-k') ||
    s.includes('glm-4.5') ||
    s.includes('glm-5') ||
    s.includes('hy4') ||
    s.includes('minimax-m') ||
    s.includes('nemotron-3') ||
    joinedTags.includes('moe')
  );
}

function safeHttpsUrl(raw: string): string {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol === 'https:') {
      return parsed.toString();
    }
  } catch {
    // ignore invalid URL
  }
  return 'https://openrouter.ai/models';
}

function detectFormats(id: string, tags: string[], siblings?: Array<{ rfilename?: string }>): string[] {
  const set = new Set<string>();
  const lowerId = id.toLowerCase();
  const lowerTags = tags.map((t) => t.toLowerCase());
  const files = (siblings ?? []).map((s) => (s.rfilename ?? '').toLowerCase());

  if (lowerTags.includes('safetensors') || files.some((f) => f.endsWith('.safetensors'))) {
    set.add('safetensors');
  }
  if (lowerTags.includes('gguf') || lowerId.includes('gguf') || files.some((f) => f.endsWith('.gguf'))) {
    set.add('GGUF');
  }
  if (lowerTags.includes('fp8') || lowerId.includes('fp8') || lowerId.includes('mxfp8')) {
    set.add('FP8');
  }
  if (
    lowerTags.includes('fp4') ||
    lowerTags.includes('nvfp4') ||
    lowerTags.includes('mxfp4') ||
    lowerId.includes('fp4') ||
    lowerId.includes('mxfp4') ||
    lowerId.includes('nvfp4')
  ) {
    set.add('FP4');
  }
  if (lowerTags.includes('awq') || lowerId.includes('awq')) {
    set.add('AWQ');
  }
  if (lowerTags.includes('gptq') || lowerId.includes('gptq')) {
    set.add('GPTQ');
  }
  if (lowerTags.includes('exl2') || lowerId.includes('exl2') || lowerId.includes('exl3')) {
    set.add('EXL2/3');
  }
  if (lowerTags.includes('mlx') || lowerId.includes('-mlx') || lowerId.includes('mlx-')) {
    set.add('MLX');
  }

  return Array.from(set);
}

const HF_BASE_RELATIONS = new Set(['finetune', 'quantized', 'merge', 'adapter']);

function extractHfBaseModel(
  item: Record<string, unknown>,
  tags: string[],
  selfId: string
): { baseModelId: string | null; baseModelRelation: string | null } {
  const selfLower = selfId.toLowerCase();
  const candidates: Array<{ id: string; rel: string | null }> = [];

  // 1. Prefer explicit relation tags like base_model:finetune:Qwen/Qwen3.8-27B
  for (const tag of tags) {
    if (!tag.toLowerCase().startsWith('base_model:')) continue;
    const rest = tag.slice('base_model:'.length).trim();
    if (!rest) continue;
    const colonIdx = rest.indexOf(':');
    if (colonIdx > 0) {
      const maybeRel = rest.slice(0, colonIdx).toLowerCase();
      const target = rest.slice(colonIdx + 1).trim();
      if (HF_BASE_RELATIONS.has(maybeRel) && target) {
        candidates.push({ id: target, rel: maybeRel });
        continue;
      }
    }
    candidates.push({ id: rest, rel: null });
  }

  // 2. Fallback to cardData.base_model (string or string[])
  const cardData = item.cardData && typeof item.cardData === 'object' ? (item.cardData as Record<string, unknown>) : null;
  const rawBase = cardData?.base_model;
  const rawList = Array.isArray(rawBase) ? rawBase : typeof rawBase === 'string' ? [rawBase] : [];
  for (const entry of rawList) {
    if (typeof entry === 'string' && entry.trim()) {
      candidates.push({ id: entry.trim(), rel: null });
    }
  }

  // Pick first valid non-self upstream repo, preferring entries that carry an explicit relation
  const filtered = candidates.filter((c) => c.id.length >= 3 && c.id.length <= 120 && c.id.toLowerCase() !== selfLower);
  const withRel = filtered.find((c) => c.rel !== null);
  const chosen = withRel ?? filtered[0];
  if (!chosen) return { baseModelId: null, baseModelRelation: null };
  return { baseModelId: chosen.id, baseModelRelation: chosen.rel };
}

function extractOpenRouterBaseModelHint(rawDesc: unknown): string | null {
  if (typeof rawDesc !== 'string' || !rawDesc.trim()) return null;
  const desc = rawDesc.replace(/\s+/g, ' ').trim().slice(0, 1200);
  const m = desc.match(
    /\b(?:fine[-\s]?tuned?|finetuned?|derived|distilled|built|adapted|merged|post[-\s]?trained|continued[-\s]?trained|quantized|abliterated|based)\s+(?:from|on(?:\s+top\s+of)?|off(?:\s+of)?|upon)\s+([A-Za-z0-9][A-Za-z0-9._/\-\s]{1,56}?)(?:[.,;:!?()]|\s+(?:using|with|for|to|by|and|that|which|in|as|via|from|at|into|delivering|designed|optimized|featuring|offering)\b|$)/i
  );
  if (!m) return null;
  const phrase = m[1].trim().replace(/\s+/g, ' ');
  // Guard against generic filler like "based on a transformer" or "based on user feedback"
  if (
    phrase.length < 3 ||
    /^(?:a|an|the|our|their|its|this|these|open|public|feedback|user|human|synthetic|reinforcement|rl|sft|moe|transformer|hybrid)\b/i.test(
      phrase
    )
  ) {
    return null;
  }
  if (!/(?:\d|qwen|llama|deepseek|gemma|mistral|mixtral|glm|kimi|phi|nemotron|minimax|hunyuan|hy4|granite|command|jamba|mamba|yi)/i.test(phrase)) {
    return null;
  }
  return phrase.slice(0, 80);
}

function parsePricePerM(raw: unknown): number | null {
  if (typeof raw !== 'string' && typeof raw !== 'number') return null;
  const num = Number(raw);
  if (!Number.isFinite(num) || num < 0) return null;
  return Number((num * 1_000_000).toFixed(4));
}

async function fetchJsonWithTimeout(
  url: string,
  rateLimitBucket?: RateLimitState
): Promise<unknown> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'User-Agent': 'Inference-and-Model-Atlas/1.0',
  };
  // Optional server-side read-only GitHub token to raise rate limits (never exposed to clients)
  if (url.startsWith('https://api.github.com/') && process.env.GITHUB_TOKEN?.trim()) {
    headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN.trim()}`;
  }
  const res = await fetch(url, {
    headers,
    signal: AbortSignal.timeout(UPSTREAM_TIMEOUT_MS),
  });
  if (rateLimitBucket) {
    recordGitHubHeaders(res.headers, rateLimitBucket, res.status);
  }
  if (!res.ok) {
    const remainingRaw = res.headers.get('x-ratelimit-remaining');
    const resetRaw = res.headers.get('x-ratelimit-reset');
    const remaining = remainingRaw !== null && Number.isFinite(Number(remainingRaw)) ? Number(remainingRaw) : null;
    const resetMs = resetRaw !== null && Number.isFinite(Number(resetRaw)) ? Number(resetRaw) * 1000 : null;
    throw new UpstreamHttpError(res.status, parseRetryAfterMs(res.headers.get('retry-after')), remaining, resetMs);
  }
  return res.json();
}

async function fetchOpenRouterModels(): Promise<NormalizedOpenRouterModel[]> {
  const raw = (await fetchJsonWithTimeout(OPENROUTER_MODELS_URL)) as {
    data?: Array<Record<string, unknown>>;
  };
  const list = Array.isArray(raw?.data) ? raw.data : [];

  const normalized: NormalizedOpenRouterModel[] = [];
  for (const item of list) {
    const id = typeof item.id === 'string' ? item.id.trim() : '';
    if (!id) continue;
    const name = typeof item.name === 'string' && item.name.trim() ? item.name.trim() : id;
    const provider = id.includes('/') ? id.split('/')[0] : 'openrouter';
    const pricing = (item.pricing ?? {}) as Record<string, unknown>;
    const arch = (item.architecture ?? {}) as Record<string, unknown>;

    const promptPricePerM = parsePricePerM(pricing.prompt);
    const completionPricePerM = parsePricePerM(pricing.completion);
    const inputCacheReadPerM = parsePricePerM(pricing.input_cache_read);

    // Standard 3:1 prompt:completion blended rate per 1M tokens
    const blendedPricePerM =
      promptPricePerM !== null && completionPricePerM !== null
        ? Number(((promptPricePerM * 3 + completionPricePerM) / 4).toFixed(4))
        : null;

    const contextLength = typeof item.context_length === 'number' && Number.isFinite(item.context_length)
      ? item.context_length
      : 0;

    const { totalB, activeB } = parseParamsFromText(`${id} ${name}`);
    const isFree = promptPricePerM === 0 && completionPricePerM === 0;

    normalized.push({
      id,
      name,
      family: inferFamilyFromText(`${id} ${name}`),
      provider,
      contextLength,
      promptPricePerM,
      completionPricePerM,
      blendedPricePerM,
      inputCacheReadPerM,
      modality: typeof arch.modality === 'string' ? arch.modality : 'text->text',
      tokenizer: typeof arch.tokenizer === 'string' ? arch.tokenizer : 'Other',
      instructType: typeof arch.instruct_type === 'string' ? arch.instruct_type : null,
      createdAt: typeof item.created === 'number' ? item.created : null,
      isFree,
      isMoEHint: isMoERepository(`${id} ${name}`),
      inferredParamsB: totalB,
      inferredActiveB: activeB,
      baseModelHint: extractOpenRouterBaseModelHint(item.description),
      url: safeHttpsUrl(`https://openrouter.ai/${encodeURIComponent(id).replace(/%2F/g, '/')}`),
    });
  }

  return normalized;
}

function normalizeHFList(rawItems: unknown): NormalizedHFModel[] {
  if (!Array.isArray(rawItems)) return [];
  const results: NormalizedHFModel[] = [];

  for (const entry of rawItems) {
    if (!entry || typeof entry !== 'object') continue;
    const item = entry as Record<string, unknown>;
    const id = typeof item.id === 'string' ? item.id.trim() : typeof item.modelId === 'string' ? item.modelId.trim() : '';
    if (!id) continue;

    const tags = Array.isArray(item.tags) ? item.tags.filter((t): t is string => typeof t === 'string') : [];
    const author =
      typeof item.author === 'string' && item.author
        ? item.author
        : id.includes('/')
        ? id.split('/')[0]
        : 'community';
    const name = id.includes('/') ? id.split('/').slice(1).join('/') : id;
    const licenseTag = tags.find((t) => t.startsWith('license:'));
    const license = licenseTag ? licenseTag.slice('license:'.length) : null;
    const siblings = Array.isArray(item.siblings)
      ? (item.siblings as Array<{ rfilename?: string }>)
      : undefined;

    let inferredParamsB: number | null = null;
    let inferredActiveB: number | null = null;
    const rawParams = typeof item.parameters === 'number' ? item.parameters : null;
    if (rawParams && rawParams > 1e8) {
      inferredParamsB = Number((rawParams / 1e9).toFixed(1));
    }
    const parsedFromText = parseParamsFromText(id);
    if (inferredParamsB === null) inferredParamsB = parsedFromText.totalB;
    inferredActiveB = parsedFromText.activeB;

    const downloads = typeof item.downloads === 'number' && Number.isFinite(item.downloads) ? item.downloads : 0;
    const downloadsAllTime =
      typeof item.downloadsAllTime === 'number' && Number.isFinite(item.downloadsAllTime)
        ? item.downloadsAllTime
        : null;
    const likes = typeof item.likes === 'number' && Number.isFinite(item.likes) ? item.likes : 0;
    const trendingScore =
      typeof item.trendingScore === 'number' && Number.isFinite(item.trendingScore) ? item.trendingScore : 0;

    const { baseModelId, baseModelRelation } = extractHfBaseModel(item, tags, id);

    results.push({
      id,
      author,
      family: inferFamilyFromText(id),
      name,
      downloads,
      downloadsAllTime,
      likes,
      trendingScore,
      pipelineTag: typeof item.pipeline_tag === 'string' ? item.pipeline_tag : 'text-generation',
      library: typeof item.library_name === 'string' ? item.library_name : 'transformers',
      formats: detectFormats(id, tags, siblings),
      license,
      gated: Boolean(item.gated),
      isMoEHint: isMoERepository(id, tags),
      inferredParamsB,
      inferredActiveB,
      baseModelId,
      baseModelRelation,
      lastModified: typeof item.lastModified === 'string' ? item.lastModified : null,
      url: safeHttpsUrl(`https://huggingface.co/${id.split('/').map(encodeURIComponent).join('/')}`),
    });
  }

  return results;
}

async function fetchHuggingFaceModels(): Promise<NormalizedHFModel[]> {
  const [topRaw, trendingRaw, ggufRaw] = await Promise.allSettled([
    fetchJsonWithTimeout(HF_TOP_DOWNLOADS_URL),
    fetchJsonWithTimeout(HF_TRENDING_URL),
    fetchJsonWithTimeout(HF_GGUF_URL),
  ]);

  const byId = new Map<string, NormalizedHFModel>();
  const lists = [topRaw, trendingRaw, ggufRaw];
  let succeeded = 0;

  for (const res of lists) {
    if (res.status === 'fulfilled') {
      succeeded += 1;
      for (const model of normalizeHFList(res.value)) {
        const existing = byId.get(model.id);
        if (!existing) {
          byId.set(model.id, model);
        } else {
          // Merge format tags and keep highest reported counts
          const mergedFormats = Array.from(new Set([...existing.formats, ...model.formats]));
          byId.set(model.id, {
            ...existing,
            downloads: Math.max(existing.downloads, model.downloads),
            likes: Math.max(existing.likes, model.likes),
            trendingScore: Math.max(existing.trendingScore, model.trendingScore),
            formats: mergedFormats,
            inferredParamsB: existing.inferredParamsB ?? model.inferredParamsB,
            inferredActiveB: existing.inferredActiveB ?? model.inferredActiveB,
            baseModelId: existing.baseModelId ?? model.baseModelId ?? null,
            baseModelRelation: existing.baseModelRelation ?? model.baseModelRelation ?? null,
          });
        }
      }
    }
  }

  if (succeeded === 0) {
    throw new Error('Hugging Face catalog unavailable');
  }

  return Array.from(byId.values()).sort((a, b) => b.downloads - a.downloads);
}

function computeAggregates(
  openrouterModels: NormalizedOpenRouterModel[],
  huggingfaceModels: NormalizedHFModel[]
) {
  const familyMap = new Map<
    string,
    { openrouterCount: number; huggingfaceCount: number; totalDownloads: number; prices: number[] }
  >();

  const ensureFamily = (family: string) => {
    let entry = familyMap.get(family);
    if (!entry) {
      entry = { openrouterCount: 0, huggingfaceCount: 0, totalDownloads: 0, prices: [] };
      familyMap.set(family, entry);
    }
    return entry;
  };

  for (const m of openrouterModels) {
    const entry = ensureFamily(m.family);
    entry.openrouterCount += 1;
    if (m.blendedPricePerM !== null && m.blendedPricePerM > 0) {
      entry.prices.push(m.blendedPricePerM);
    }
  }

  const formatMap = new Map<string, { count: number; totalDownloads: number }>();

  for (const m of huggingfaceModels) {
    const entry = ensureFamily(m.family);
    entry.huggingfaceCount += 1;
    entry.totalDownloads += m.downloads;

    for (const fmt of m.formats) {
      const fEntry = formatMap.get(fmt) ?? { count: 0, totalDownloads: 0 };
      fEntry.count += 1;
      fEntry.totalDownloads += m.downloads;
      formatMap.set(fmt, fEntry);
    }
  }

  const familyStats = Array.from(familyMap.entries())
    .map(([family, stats]) => ({
      family,
      openrouterCount: stats.openrouterCount,
      huggingfaceCount: stats.huggingfaceCount,
      totalDownloads: stats.totalDownloads,
      avgBlendedPricePerM:
        stats.prices.length > 0
          ? Number((stats.prices.reduce((a, b) => a + b, 0) / stats.prices.length).toFixed(3))
          : null,
    }))
    .sort((a, b) => b.totalDownloads + b.openrouterCount * 250000 - (a.totalDownloads + a.openrouterCount * 250000));

  const formatStats = Array.from(formatMap.entries())
    .map(([format, stats]) => ({ format, ...stats }))
    .sort((a, b) => b.count - a.count);

  return { familyStats, formatStats };
}

async function syncLiveCatalog(forceRefresh: boolean): Promise<LiveCatalogPayload> {
  const now = Date.now();
  const ageMs = cachedCatalog ? now - cachedCatalog.timestamp : Infinity;
  const withinCacheTtl = cachedCatalog && ageMs < CACHE_TTL_MS;
  const withinRefreshCooldown = cachedCatalog && ageMs < CATALOG_REFRESH_COOLDOWN_MS;
  if (cachedCatalog && ((!forceRefresh && withinCacheTtl) || (forceRefresh && withinRefreshCooldown))) {
    return {
      ...cachedCatalog.payload,
      cached: true,
      cacheAgeSeconds: Math.round(ageMs / 1000),
      nextRefreshAt:
        ageMs < CATALOG_REFRESH_COOLDOWN_MS
          ? new Date(cachedCatalog.timestamp + CATALOG_REFRESH_COOLDOWN_MS).toISOString()
          : null,
    };
  }

  if (inflightSync) {
    return inflightSync;
  }

  inflightSync = (async () => {
    const [orResult, hfResult] = await Promise.allSettled([
      fetchOpenRouterModels(),
      fetchHuggingFaceModels(),
    ]);

    const prev = cachedCatalog?.payload;
    const openrouterModels =
      orResult.status === 'fulfilled'
        ? orResult.value
        : prev?.openrouterModels ?? [];
    const huggingfaceModels =
      hfResult.status === 'fulfilled'
        ? hfResult.value
        : prev?.huggingfaceModels ?? [];

    const { familyStats, formatStats } = computeAggregates(openrouterModels, huggingfaceModels);

    const payload: LiveCatalogPayload = {
      fetchedAt: new Date().toISOString(),
      cacheAgeSeconds: 0,
      sources: {
        openrouter: {
          ok: orResult.status === 'fulfilled',
          count: openrouterModels.length,
          error: orResult.status === 'rejected' ? 'OpenRouter temporarily unreachable' : null,
        },
        huggingface: {
          ok: hfResult.status === 'fulfilled',
          count: huggingfaceModels.length,
          error: hfResult.status === 'rejected' ? 'Hugging Face temporarily unreachable' : null,
        },
      },
      openrouterModels,
      huggingfaceModels,
      familyStats,
      formatStats,
    };

    if (orResult.status === 'fulfilled' || hfResult.status === 'fulfilled') {
      cachedCatalog = { timestamp: Date.now(), payload };
    }

    return payload;
  })();

  try {
    return await inflightSync;
  } finally {
    inflightSync = null;
  }
}

export async function buildLiveCatalogSnapshot(): Promise<LiveCatalogPayload> {
  return syncLiveCatalog(true);
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.use(express.json());

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true, timestamp: new Date().toISOString() });
  });

  app.get('/api/catalog/live', async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1' || req.query.refresh === 'true';
    try {
      const payload = await syncLiveCatalog(forceRefresh);
      res.setHeader('Cache-Control', 'no-store');
      res.json(payload);
    } catch {
      res.status(502).json({
        error: 'Unable to reach public model catalogs right now. Showing curated baseline.',
      });
    }
  });

  app.get('/api/openrouter/models', async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1';
    try {
      const payload = await syncLiveCatalog(forceRefresh);
      res.json({
        fetchedAt: payload.fetchedAt,
        source: payload.sources.openrouter,
        models: payload.openrouterModels,
      });
    } catch {
      res.status(502).json({ error: 'OpenRouter catalog unavailable.' });
    }
  });

  app.get('/api/huggingface/models', async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1';
    try {
      const payload = await syncLiveCatalog(forceRefresh);
      res.json({
        fetchedAt: payload.fetchedAt,
        source: payload.sources.huggingface,
        models: payload.huggingfaceModels,
      });
    } catch {
      res.status(502).json({ error: 'Hugging Face catalog unavailable.' });
    }
  });

  // Bounded caches for exact repo config.json, OpenRouter per-endpoint data, and runtime releases
  const hfConfigCache = new Map<string, { timestamp: number; data: Record<string, unknown> }>();
  const orEndpointsCache = new Map<string, { timestamp: number; data: Record<string, unknown> }>();
  let runtimeReleasesCache: { timestamp: number; data: Record<string, unknown> } | null = null;

  const setBoundedCache = (
    cache: Map<string, { timestamp: number; data: Record<string, unknown> }>,
    key: string,
    data: Record<string, unknown>
  ) => {
    if (cache.size >= DETAIL_CACHE_MAX) {
      const oldestKey = cache.keys().next().value;
      if (typeof oldestKey === 'string') cache.delete(oldestKey);
    }
    cache.set(key, { timestamp: Date.now(), data });
  };

  app.get('/api/hf/config', async (req: Request, res: Response) => {
    const repo = typeof req.query.repo === 'string' ? req.query.repo.trim() : '';
    if (!HF_REPO_RE.test(repo) || repo.includes('..')) {
      res.status(400).json({ error: 'Invalid Hugging Face repository id.' });
      return;
    }

    const cached = hfConfigCache.get(repo);
    if (cached && Date.now() - cached.timestamp < DETAIL_CACHE_TTL_MS) {
      res.json(cached.data);
      return;
    }

    const [owner, name] = repo.split('/');
    const configUrl = `https://huggingface.co/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/raw/main/config.json`;

    try {
      const raw = (await fetchJsonWithTimeout(configUrl)) as Record<string, unknown>;
      if (!raw || typeof raw !== 'object') {
        res.status(502).json({ error: 'Unexpected config.json format.' });
        return;
      }

      const quantCfg =
        raw.quantization_config && typeof raw.quantization_config === 'object'
          ? (raw.quantization_config as Record<string, unknown>)
          : null;
      const textCfg =
        raw.text_config && typeof raw.text_config === 'object'
          ? (raw.text_config as Record<string, unknown>)
          : raw;

      const pickNum = (obj: Record<string, unknown>, ...keys: string[]): number | null => {
        for (const k of keys) {
          const val = obj[k];
          if (typeof val === 'number' && Number.isFinite(val)) return val;
        }
        return null;
      };

      const data = {
        repo,
        architectures: Array.isArray(raw.architectures)
          ? raw.architectures.filter((a): a is string => typeof a === 'string').slice(0, 3)
          : [],
        modelType:
          typeof raw.model_type === 'string'
            ? raw.model_type
            : typeof textCfg.model_type === 'string'
            ? textCfg.model_type
            : null,
        hiddenSize: pickNum(textCfg, 'hidden_size', 'd_model'),
        numLayers: pickNum(textCfg, 'num_hidden_layers', 'n_layer', 'num_layers'),
        numAttentionHeads: pickNum(textCfg, 'num_attention_heads', 'n_head'),
        numKvHeads: pickNum(textCfg, 'num_key_value_heads', 'num_kv_heads'),
        numExperts: pickNum(textCfg, 'num_local_experts', 'n_routed_experts', 'num_experts'),
        numExpertsPerToken: pickNum(textCfg, 'num_experts_per_tok', 'num_selected_experts'),
        maxPositionEmbeddings: pickNum(
          textCfg,
          'max_position_embeddings',
          'n_positions',
          'seq_length'
        ),
        vocabSize: pickNum(textCfg, 'vocab_size'),
        torchDtype: typeof textCfg.torch_dtype === 'string' ? textCfg.torch_dtype : null,
        quantMethod:
          quantCfg && typeof quantCfg.quant_method === 'string' ? quantCfg.quant_method : null,
        fetchedAt: new Date().toISOString(),
        sourceUrl: safeHttpsUrl(
          `https://huggingface.co/${encodeURIComponent(owner)}/${encodeURIComponent(name)}/blob/main/config.json`
        ),
      };

      setBoundedCache(hfConfigCache, repo, data);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch {
      res.status(404).json({
        error: 'config.json is unavailable (repo may be gated, GGUF-only, or unreachable).',
      });
    }
  });

  app.get('/api/openrouter/endpoints', async (req: Request, res: Response) => {
    const id = typeof req.query.id === 'string' ? req.query.id.trim() : '';
    if (!OR_MODEL_RE.test(id) || id.includes('..')) {
      res.status(400).json({ error: 'Invalid OpenRouter model id.' });
      return;
    }

    const cached = orEndpointsCache.get(id);
    if (cached && Date.now() - cached.timestamp < CACHE_TTL_MS) {
      res.json(cached.data);
      return;
    }

    const [author, slug] = id.split('/');
    const endpointUrl = `https://openrouter.ai/api/v1/models/${encodeURIComponent(author)}/${encodeURIComponent(slug)}/endpoints`;

    try {
      const raw = (await fetchJsonWithTimeout(endpointUrl)) as {
        data?: { endpoints?: Array<Record<string, unknown>> };
      };
      const list = Array.isArray(raw?.data?.endpoints) ? raw.data.endpoints : [];

      const endpoints = list.slice(0, 20).map((ep) => {
        const pricing =
          ep.pricing && typeof ep.pricing === 'object'
            ? (ep.pricing as Record<string, unknown>)
            : {};
        return {
          providerName: typeof ep.provider_name === 'string' ? ep.provider_name : 'Provider',
          name: typeof ep.name === 'string' ? ep.name : '',
          quantization:
            typeof ep.quantization === 'string' && ep.quantization
              ? ep.quantization
              : 'unknown',
          contextLength:
            typeof ep.context_length === 'number' && Number.isFinite(ep.context_length)
              ? ep.context_length
              : null,
          maxCompletionTokens:
            typeof ep.max_completion_tokens === 'number' &&
            Number.isFinite(ep.max_completion_tokens)
              ? ep.max_completion_tokens
              : null,
          promptPricePerM: parsePricePerM(pricing.prompt),
          completionPricePerM: parsePricePerM(pricing.completion),
          inputCacheReadPerM: parsePricePerM(pricing.input_cache_read),
          uptimeLast30m:
            typeof ep.uptime_last_30m === 'number' && Number.isFinite(ep.uptime_last_30m)
              ? Number(ep.uptime_last_30m.toFixed(1))
              : null,
          status: typeof ep.status === 'number' ? ep.status : null,
        };
      });

      const data = {
        id,
        endpoints,
        fetchedAt: new Date().toISOString(),
      };
      setBoundedCache(orEndpointsCache, id, data);
      res.setHeader('Cache-Control', 'no-store');
      res.json(data);
    } catch {
      res.status(502).json({ error: 'OpenRouter endpoint details temporarily unavailable.' });
    }
  });

  let inflightReleases: Promise<Record<string, unknown>> | null = null;

  app.get('/api/runtimes/releases', async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1';
    const now = Date.now();
    const ageMs = runtimeReleasesCache ? now - runtimeReleasesCache.timestamp : Infinity;
    const usingToken = Boolean(process.env.GITHUB_TOKEN?.trim());

    // Serve cached releases inside TTL (or inside minimum manual refresh cooldown)
    if (
      runtimeReleasesCache &&
      ((!forceRefresh && ageMs < DETAIL_CACHE_TTL_MS) ||
        (forceRefresh && ageMs < GITHUB_REFRESH_COOLDOWN_MS))
    ) {
      res.json({
        ...runtimeReleasesCache.data,
        cached: true,
        usingToken,
        rateLimited: githubCoreRateLimit.cooldownUntil > now,
        cooldownUntil: formatCooldownIso(githubCoreRateLimit.cooldownUntil),
        nextRefreshAt:
          ageMs < GITHUB_REFRESH_COOLDOWN_MS
            ? new Date(runtimeReleasesCache.timestamp + GITHUB_REFRESH_COOLDOWN_MS).toISOString()
            : null,
      });
      return;
    }

    // Active GitHub core rate-limit cooldown: refuse to hit upstream until window resets
    if (githubCoreRateLimit.cooldownUntil > now) {
      const cooldownUntil = formatCooldownIso(githubCoreRateLimit.cooldownUntil);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ...(runtimeReleasesCache?.data ?? {
          fetchedAt: new Date().toISOString(),
          ok: false,
          releases: [],
        }),
        cached: Boolean(runtimeReleasesCache),
        usingToken,
        rateLimited: true,
        cooldownUntil,
        nextRefreshAt: cooldownUntil,
      });
      return;
    }

    if (!inflightReleases) {
      inflightReleases = (async () => {
        const results = await Promise.allSettled(
          RUNTIME_RELEASE_REPOS.map(async (item) => {
            const apiUrl = `https://api.github.com/repos/${item.repo}/releases/latest`;
            const raw = (await fetchJsonWithTimeout(apiUrl, githubCoreRateLimit)) as Record<string, unknown>;
            const tag = typeof raw.tag_name === 'string' ? raw.tag_name : 'latest';
            const title = typeof raw.name === 'string' && raw.name.trim() ? raw.name.trim() : tag;
            const body = typeof raw.body === 'string' ? raw.body : '';
            const highlights = body
              .split('\n')
              .map((line) => line.replace(/^[-*#\s]+/, '').trim())
              .filter((line) => line.length > 8 && !line.startsWith('http') && !line.startsWith('|'))
              .slice(0, 2)
              .map((line) => (line.length > 130 ? `${line.slice(0, 127)}…` : line));
            return {
              id: item.id,
              name: item.name,
              repo: item.repo,
              tag,
              title,
              publishedAt: typeof raw.published_at === 'string' ? raw.published_at : null,
              url: safeHttpsUrl(
                typeof raw.html_url === 'string'
                  ? raw.html_url
                  : `https://github.com/${item.repo}/releases`
              ),
              highlights,
            };
          })
        );

        const releases = results
          .filter(
            (
              r
            ): r is PromiseFulfilledResult<{
              id: string;
              name: string;
              repo: string;
              tag: string;
              title: string;
              publishedAt: string | null;
              url: string;
              highlights: string[];
            }> => r.status === 'fulfilled'
          )
          .map((r) => r.value);

        const hitRateLimit =
          githubCoreRateLimit.cooldownUntil > Date.now() ||
          results.some(
            (r) =>
              r.status === 'rejected' &&
              r.reason instanceof UpstreamHttpError &&
              (r.reason.status === 429 || (r.reason.status === 403 && r.reason.rateLimitRemaining === 0))
          );

        const data: Record<string, unknown> = {
          fetchedAt: new Date().toISOString(),
          ok: releases.length > 0,
          cached: false,
          usingToken: Boolean(process.env.GITHUB_TOKEN?.trim()),
          rateLimited: hitRateLimit,
          cooldownUntil: formatCooldownIso(githubCoreRateLimit.cooldownUntil),
          nextRefreshAt: new Date(Date.now() + GITHUB_REFRESH_COOLDOWN_MS).toISOString(),
          releases: releases.length > 0 ? releases : (runtimeReleasesCache?.data?.releases ?? []),
        };

        if (releases.length > 0) {
          runtimeReleasesCache = { timestamp: Date.now(), data };
        } else if (hitRateLimit && githubCoreRateLimit.cooldownUntil <= Date.now()) {
          githubCoreRateLimit.cooldownUntil = Date.now() + DEFAULT_RATE_LIMIT_COOLDOWN_MS;
          data.cooldownUntil = formatCooldownIso(githubCoreRateLimit.cooldownUntil);
          data.nextRefreshAt = data.cooldownUntil;
        }
        return data;
      })().finally(() => {
        inflightReleases = null;
      });
    }

    const data = await inflightReleases;
    res.setHeader('Cache-Control', 'no-store');
    res.json(data);
  });

  // Strictly opt-in Engine Radar: queries targeted public GitHub & Codeberg endpoints ONLY when called.
  // Never runs automatically on page load, never executes third-party code, never modifies data/engines.json.
  let engineRadarCache: { timestamp: number; data: Record<string, unknown> } | null = null;
  const RADAR_CACHE_TTL_MS = 30 * 60 * 1000;

  function loadKnownRegistryRepos(): Set<string> {
    const known = new Set<string>();
    try {
      const regPath = path.resolve(__dirname, 'data/engines.json');
      if (fs.existsSync(regPath)) {
        const parsed = JSON.parse(fs.readFileSync(regPath, 'utf8')) as {
          engines?: Array<{ repo?: string; repoUrl?: string }>;
        };
        for (const e of parsed.engines ?? []) {
          if (typeof e.repo === 'string') known.add(e.repo.trim().toLowerCase());
          if (typeof e.repoUrl === 'string') {
            const cleaned = e.repoUrl.replace(/^https?:\/\/[^/]+\//, '').replace(/\/$/, '').toLowerCase();
            if (cleaned) known.add(cleaned);
          }
        }
      }
    } catch {
      // ignore read errors
    }
    return known;
  }

  function classifyLiveness(pushedAt: string | null, archived: boolean): 'ACTIVE' | 'QUIET' | 'ARCHIVED' {
    if (archived) return 'ARCHIVED';
    if (!pushedAt) return 'QUIET';
    const ageDays = (Date.now() - Date.parse(pushedAt)) / (1000 * 60 * 60 * 24);
    return Number.isFinite(ageDays) && ageDays > 90 ? 'QUIET' : 'ACTIVE';
  }

  let inflightRadar: Promise<Record<string, unknown>> | null = null;

  app.get('/api/engines/radar', async (req: Request, res: Response) => {
    const forceRefresh = req.query.refresh === '1';
    const now = Date.now();
    const ageMs = engineRadarCache ? now - engineRadarCache.timestamp : Infinity;
    const usingToken = Boolean(process.env.GITHUB_TOKEN?.trim());

    // Serve cached candidates inside TTL, or during minimum manual refresh cooldown
    if (
      engineRadarCache &&
      ((!forceRefresh && ageMs < RADAR_CACHE_TTL_MS) ||
        (forceRefresh && ageMs < GITHUB_REFRESH_COOLDOWN_MS))
    ) {
      res.json({
        ...engineRadarCache.data,
        cached: true,
        usingToken,
        rateLimited: githubSearchRateLimit.cooldownUntil > now,
        cooldownUntil: formatCooldownIso(githubSearchRateLimit.cooldownUntil),
        nextRefreshAt:
          ageMs < GITHUB_REFRESH_COOLDOWN_MS
            ? new Date(engineRadarCache.timestamp + GITHUB_REFRESH_COOLDOWN_MS).toISOString()
            : null,
      });
      return;
    }

    // Active GitHub search rate-limit cooldown: do not spam upstream
    if (githubSearchRateLimit.cooldownUntil > now) {
      const cooldownUntil = formatCooldownIso(githubSearchRateLimit.cooldownUntil);
      res.setHeader('Cache-Control', 'no-store');
      res.json({
        ...(engineRadarCache?.data ?? {
          fetchedAt: new Date().toISOString(),
          ok: false,
          sourcesChecked: [],
          candidates: [],
        }),
        cached: Boolean(engineRadarCache),
        usingToken,
        rateLimited: true,
        cooldownUntil,
        nextRefreshAt: cooldownUntil,
        error: 'GitHub Search rate limit reached — queries paused automatically until the cooldown window resets.',
      });
      return;
    }

    if (!inflightRadar) {
      inflightRadar = (async () => {
        const knownRepos = loadKnownRegistryRepos();
        const cutoffDate = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);

        // Narrow high-signal public search queries (avoid generic wrapper spam)
        const githubQueries: Array<{ tag: string; q: string }> = [
          { tag: 'strix-halo / gfx1151', q: `(gfx1151 OR "strix halo") (inference OR gguf OR hip) pushed:>${cutoffDate} archived:false` },
          { tag: 'MoE offload / NVFP4', q: `("moe" OR nvfp4 OR mxfp4) ("inference engine" OR "offload") pushed:>${cutoffDate} archived:false` },
          { tag: 'Speculative / DFlash2', q: `(dflash2 OR dflash OR "dspark" OR "eagle-3") (inference OR speculative) pushed:>${cutoffDate} archived:false` },
        ];

        const candidatesMap = new Map<string, {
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
        }>();

        const sourcesChecked: string[] = [];
        let anySuccess = false;
        let hitRateLimit = false;

        // Run sequentially so we stop immediately on a 403/429 instead of sending extra queries
        for (const item of githubQueries) {
          if (githubSearchRateLimit.cooldownUntil > Date.now()) {
            hitRateLimit = true;
            break;
          }
          try {
            const url = `https://api.github.com/search/repositories?q=${encodeURIComponent(item.q)}&sort=updated&order=desc&per_page=8`;
            const raw = (await fetchJsonWithTimeout(url, githubSearchRateLimit)) as { items?: Array<Record<string, unknown>> };
            const items = Array.isArray(raw?.items) ? raw.items : [];
            anySuccess = true;
            sourcesChecked.push(`GitHub: ${item.tag}`);
            for (const repoObj of items) {
              const fullName = typeof repoObj.full_name === 'string' ? repoObj.full_name.trim() : '';
              if (!fullName) continue;
              const key = `gh:${fullName.toLowerCase()}`;
              if (candidatesMap.has(key)) continue;
              const lic = repoObj.license && typeof repoObj.license === 'object'
                ? (repoObj.license as Record<string, unknown>)
                : null;
              const pushedAt = typeof repoObj.pushed_at === 'string' ? repoObj.pushed_at : null;
              const archived = Boolean(repoObj.archived);
              candidatesMap.set(key, {
                source: 'github',
                repo: fullName,
                name: typeof repoObj.name === 'string' ? repoObj.name : fullName,
                url: safeHttpsUrl(typeof repoObj.html_url === 'string' ? repoObj.html_url : `https://github.com/${fullName}`),
                description: typeof repoObj.description === 'string' ? repoObj.description.slice(0, 180) : '',
                stars: typeof repoObj.stargazers_count === 'number' ? repoObj.stargazers_count : 0,
                pushedAt,
                license: lic && typeof lic.spdx_id === 'string' && lic.spdx_id !== 'NOASSERTION' ? lic.spdx_id : null,
                language: typeof repoObj.language === 'string' ? repoObj.language : null,
                topics: Array.isArray(repoObj.topics)
                  ? repoObj.topics.filter((t): t is string => typeof t === 'string').slice(0, 5)
                  : [],
                queryTag: item.tag,
                liveness: classifyLiveness(pushedAt, archived),
                alreadyInRegistry: knownRepos.has(fullName.toLowerCase()),
              });
            }
          } catch (err) {
            if (
              err instanceof UpstreamHttpError &&
              (err.status === 429 || (err.status === 403 && err.rateLimitRemaining === 0))
            ) {
              hitRateLimit = true;
              break;
            }
          }
        }

        // Also check public Codeberg / Forgejo API for non-GitHub engines
        try {
          const cbUrl = 'https://codeberg.org/api/v1/repos/search?q=gguf+inference&sort=updated&order=desc&limit=6';
          const cbRaw = (await fetchJsonWithTimeout(cbUrl)) as { data?: Array<Record<string, unknown>> };
          const cbList = Array.isArray(cbRaw?.data) ? cbRaw.data : [];
          anySuccess = true;
          sourcesChecked.push('Codeberg: gguf inference');
          for (const repoObj of cbList) {
            const fullName = typeof repoObj.full_name === 'string' ? repoObj.full_name.trim() : '';
            if (!fullName) continue;
            const key = `cb:${fullName.toLowerCase()}`;
            if (candidatesMap.has(key)) continue;
            const pushedAt = typeof repoObj.updated_at === 'string' ? repoObj.updated_at : null;
            const archived = Boolean(repoObj.archived);
            candidatesMap.set(key, {
              source: 'codeberg',
              repo: fullName,
              name: typeof repoObj.name === 'string' ? repoObj.name : fullName,
              url: safeHttpsUrl(typeof repoObj.html_url === 'string' ? repoObj.html_url : `https://codeberg.org/${fullName}`),
              description: typeof repoObj.description === 'string' ? repoObj.description.slice(0, 180) : '',
              stars: typeof repoObj.stars_count === 'number' ? repoObj.stars_count : 0,
              pushedAt,
              license: null,
              language: typeof repoObj.language === 'string' && repoObj.language ? repoObj.language : null,
              topics: [],
              queryTag: 'Codeberg public',
              liveness: classifyLiveness(pushedAt, archived),
              alreadyInRegistry: knownRepos.has(fullName.toLowerCase()),
            });
          }
        } catch {
          // Codeberg optional
        }

        const candidates = Array.from(candidatesMap.values())
          .sort((a, b) => {
            if (a.alreadyInRegistry !== b.alreadyInRegistry) return Number(a.alreadyInRegistry) - Number(b.alreadyInRegistry);
            return b.stars - a.stars;
          })
          .slice(0, 24);

        const cooldownActive = githubSearchRateLimit.cooldownUntil > Date.now();
        if (hitRateLimit && !cooldownActive) {
          githubSearchRateLimit.cooldownUntil = Date.now() + 60 * 1000;
        }
        const cooldownUntil = formatCooldownIso(githubSearchRateLimit.cooldownUntil);

        const data: Record<string, unknown> = {
          fetchedAt: new Date().toISOString(),
          ok: anySuccess,
          cached: false,
          usingToken: Boolean(process.env.GITHUB_TOKEN?.trim()),
          rateLimited: hitRateLimit || cooldownActive,
          cooldownUntil,
          nextRefreshAt: cooldownUntil ?? new Date(Date.now() + GITHUB_REFRESH_COOLDOWN_MS).toISOString(),
          sourcesChecked,
          candidates,
          error:
            !anySuccess
              ? 'Public search APIs temporarily unavailable or rate-limited — queries paused automatically. Add optional server GITHUB_TOKEN only if hosting at scale.'
              : hitRateLimit
              ? 'GitHub Search rate limit reached; showing available results and pausing GitHub queries automatically until reset.'
              : null,
        };

        if (anySuccess) {
          engineRadarCache = { timestamp: Date.now(), data };
        }
        return data;
      })().finally(() => {
        inflightRadar = null;
      });
    }

    const data = await inflightRadar;
    res.setHeader('Cache-Control', 'no-store');
    res.json(data);
  });

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(__dirname, 'dist');

  if (!isProd) {
    // Vite 8 still injects /@vite/client in middleware mode even with hmr/ws disabled,
    // which triggers a failing WebSocket connection to port 24678 behind the proxy.
    // Serve a minimal shim preserving updateStyle/removeStyle/createHotContext with no WebSocket.
    app.get('/@vite/client', (_req: Request, res: Response) => {
      res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
      res.setHeader('Cache-Control', 'no-store');
      res.send(`
const sheetsMap = new Map();

export function updateStyle(id, content) {
  let style = sheetsMap.get(id);
  if (!style) {
    style = document.createElement('style');
    style.setAttribute('type', 'text/css');
    style.setAttribute('data-vite-dev-id', id);
    style.textContent = content;
    document.head.appendChild(style);
    sheetsMap.set(id, style);
  } else {
    style.textContent = content;
  }
}

export function removeStyle(id) {
  const style = sheetsMap.get(id);
  if (style) {
    document.head.removeChild(style);
    sheetsMap.delete(id);
  }
}

export function createHotContext() {
  return {
    data: {},
    accept() {},
    acceptExports() {},
    dispose() {},
    prune() {},
    invalidate() {},
    decline() {},
    on() {},
    off() {},
    send() {},
  };
}

export function injectQuery(url, queryToInject) {
  if (!url || (url[0] !== '.' && url[0] !== '/')) return url;
  const pathname = url.replace(/[?#].*$/, '');
  const hashIdx = url.indexOf('#');
  const hash = hashIdx >= 0 ? url.slice(hashIdx) : '';
  const queryIdx = url.indexOf('?');
  const search = queryIdx >= 0 ? url.slice(queryIdx + 1, hashIdx >= 0 ? hashIdx : undefined) : '';
  return \`\${pathname}?\${queryToInject}\${search ? '&' + search : ''}\${hash}\`;
}

export class ErrorOverlay extends HTMLElement {}
`);
    });

    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: false,
        ws: false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Inference and Model Atlas running on http://0.0.0.0:${PORT}`);
  });
}

const isDirectRun =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isDirectRun) {
  startServer().catch((err) => {
    console.error('Server failed to start:', err);
    process.exit(1);
  });
}
