import type { CuratedModel } from '../types/atlas';

export type DrafterParadigmId =
  | 'dflash'
  | 'dspark'
  | 'dfly2'
  | 'mtp-multi'
  | 'mtp-native'
  | 'eagle3'
  | 'medusa'
  | 'draft-model'
  | 'ngram';

export interface DrafterParadigm {
  id: DrafterParadigmId;
  name: string;
  family: 'Block Diffusion' | 'Native MTP' | 'Feature Head' | 'External Model' | 'Heuristic';
  proposalStyle: string;
  extraVram: string;
  kvOverhead: string;
  acceptanceRange: string;
  /** Conservative single-stream mixed-chat multiplier used in estimator */
  conservativeMult: number;
  /** Published / community speedup range at batch=1 */
  singleStreamRange: string;
  /** Expected multiplier on repetitive code / JSON / edits */
  codingMult: number;
  /** Expected multiplier at high concurrency (batch 32+) */
  highBatchRange: string;
  llamaCppSupport: 'Native' | 'Partial / PR' | 'Planned' | 'No';
  vllmSupport: 'Native' | 'Partial / PR' | 'No';
  sglangSupport: 'Native' | 'Partial / PR' | 'No';
  bestFor: string;
  lossless: string;
  statusNote: string;
}

export const DRAFTER_PARADIGMS: DrafterParadigm[] = [
  {
    id: 'dflash',
    name: 'DFlash / DFlash2',
    family: 'Block Diffusion',
    proposalStyle: 'Non-causal parallel block pass (DFlash2 adds path selector)',
    extraVram: 'Low (~0.5–4 GB)',
    kvOverhead: 'Moderate (block verify)',
    acceptanceRange: '70–90% (greedy / code)',
    conservativeMult: 2.2,
    singleStreamRange: '2.4× – 4.9×',
    codingMult: 3.4,
    highBatchRange: '0.9× – 1.3×',
    llamaCppSupport: 'Partial / PR',
    vllmSupport: 'Native',
    sglangSupport: 'Native',
    bestFor: 'Low-concurrency coding, Qwen / Gemma block drafting',
    lossless: 'Yes (exact verify)',
    statusNote: 'Fastest evolving paradigm; SGLang leads native support',
  },
  {
    id: 'dspark',
    name: 'DSpark',
    family: 'Block Diffusion',
    proposalStyle: 'DFlash-backbone intra-block relation drafter',
    extraVram: 'Low (~1–4 GB)',
    kvOverhead: 'Low–Moderate',
    acceptanceRange: '68–88%',
    conservativeMult: 2.1,
    singleStreamRange: '2.2× – 3.8×',
    codingMult: 3.0,
    highBatchRange: '0.9× – 1.2×',
    llamaCppSupport: 'Partial / PR',
    vllmSupport: 'Partial / PR',
    sglangSupport: 'Native',
    bestFor: 'DeepSeek-V4.1-Flash, agentic & coding loops',
    lossless: 'Yes (exact verify)',
    statusNote: 'Rapidly changing; verify engine branch compatibility',
  },
  {
    id: 'dfly2',
    name: 'DFly2 (5-Layer)',
    family: 'Block Diffusion',
    proposalStyle: 'Shared-KV speculative stack reading target sparsity notes',
    extraVram: 'Low (co-trained)',
    kvOverhead: 'Very low (shares target KV)',
    acceptanceRange: '65–85%',
    conservativeMult: 2.05,
    singleStreamRange: '2.0× – 3.2×',
    codingMult: 2.7,
    highBatchRange: '0.95× – 1.3×',
    llamaCppSupport: 'Planned',
    vllmSupport: 'Partial / PR',
    sglangSupport: 'Partial / PR',
    bestFor: 'Tencent Hy4 / Hy4.1 Flash long-context sessions',
    lossless: 'Yes (exact verify)',
    statusNote: 'Avoids separate drafter KV history at 128K–1M+ ctx',
  },
  {
    id: 'eagle3',
    name: 'EAGLE-3',
    family: 'Feature Head',
    proposalStyle: 'Multi-layer feature fusion + autoregressive draft tree',
    extraVram: 'Low–Mod (~0.4–2 GB)',
    kvOverhead: 'Moderate (tree branches)',
    acceptanceRange: '60–75%',
    conservativeMult: 2.0,
    singleStreamRange: '2.2× – 4.0×',
    codingMult: 2.8,
    highBatchRange: '0.85× – 1.2×',
    llamaCppSupport: 'Partial / PR',
    vllmSupport: 'Native',
    sglangSupport: 'Native',
    bestFor: 'General chat, reasoning & Llama/Qwen dense or MoE',
    lossless: 'Yes (exact verify)',
    statusNote: 'Mature datacenter head; watch tree KV budget on tight VRAM',
  },
  {
    id: 'mtp-multi',
    name: 'Multi-Head / Stacked MTP',
    family: 'Native MTP',
    proposalStyle: '2 to 7 co-trained sequential prediction heads',
    extraVram: 'Built into checkpoint',
    kvOverhead: 'Minimal (shared states)',
    acceptanceRange: '70–88% (head 1–2)',
    conservativeMult: 1.75,
    singleStreamRange: '1.8× – 2.5×',
    codingMult: 2.15,
    highBatchRange: '0.9× – 1.25×',
    llamaCppSupport: 'Partial / PR',
    vllmSupport: 'Native',
    sglangSupport: 'Native',
    bestFor: 'Nemotron 3 Ultra, MiniMax M3/M4, Qwen3.8 4B-MTP',
    lossless: 'Yes (exact verify)',
    statusNote: 'Later heads accept fewer tokens than head 1',
  },
  {
    id: 'mtp-native',
    name: 'MTP (Single / Native)',
    family: 'Native MTP',
    proposalStyle: 'Co-trained auxiliary next-token head inside target weights',
    extraVram: 'Built into checkpoint',
    kvOverhead: 'Minimal',
    acceptanceRange: '80–90% (2nd token)',
    conservativeMult: 1.55,
    singleStreamRange: '1.5× – 2.0×',
    codingMult: 1.85,
    highBatchRange: '0.9× – 1.15×',
    llamaCppSupport: 'Partial / PR',
    vllmSupport: 'Native',
    sglangSupport: 'Native',
    bestFor: 'DeepSeek-V3, Qwen4, Mistral 5 Nano, GLM-5.4',
    lossless: 'Yes (exact verify)',
    statusNote: 'Zero extra file to manage when included in weights',
  },
  {
    id: 'medusa',
    name: 'Medusa',
    family: 'Feature Head',
    proposalStyle: 'Parallel shallow MLP heads off final hidden state',
    extraVram: 'Low (~0.2–1 GB)',
    kvOverhead: 'Low',
    acceptanceRange: '40–60%',
    conservativeMult: 1.45,
    singleStreamRange: '1.4× – 2.0×',
    codingMult: 1.75,
    highBatchRange: '0.85× – 1.05×',
    llamaCppSupport: 'No',
    vllmSupport: 'Native',
    sglangSupport: 'Native',
    bestFor: 'Drop-in multi-head tuning when EAGLE-3 head unavailable',
    lossless: 'Yes (exact verify)',
    statusNote: 'Largely superseded by EAGLE-3 and native MTP on new models',
  },
  {
    id: 'draft-model',
    name: 'External Draft Model',
    family: 'External Model',
    proposalStyle: 'Separate small autoregressive LLM (0.5B–3B) drafts k tokens',
    extraVram: 'Moderate (+0.5–4 GB)',
    kvOverhead: 'Separate KV cache',
    acceptanceRange: '50–75% (tokenizer match)',
    conservativeMult: 1.45,
    singleStreamRange: '1.3× – 1.9×',
    codingMult: 1.75,
    highBatchRange: '0.8× – 1.0×',
    llamaCppSupport: 'Native',
    vllmSupport: 'Native',
    sglangSupport: 'Native',
    bestFor: 'Local llama.cpp pairing (e.g., 0.5B–1.5B + 32B/70B family)',
    lossless: 'Yes (exact verify)',
    statusNote: 'Most reliable cross-engine option on home GPUs today',
  },
  {
    id: 'ngram',
    name: 'N-gram / Prompt Lookup',
    family: 'Heuristic',
    proposalStyle: 'Training-free copy of matching spans from prompt / history',
    extraVram: '0 GB',
    kvOverhead: '0 GB',
    acceptanceRange: '0–20% chat · 60–80% code',
    conservativeMult: 1.0,
    singleStreamRange: '1.0× chat · 1.8–3.0× edits',
    codingMult: 1.9,
    highBatchRange: '0.95× – 1.15×',
    llamaCppSupport: 'Native',
    vllmSupport: 'Native',
    sglangSupport: 'Native',
    bestFor: 'Code refactoring, RAG quoting, strict JSON/SQL templates',
    lossless: 'Yes (exact verify)',
    statusNote: 'Free zero-VRAM baseline to try first on repetitive workloads',
  },
];

export function getDrafterParadigm(id: DrafterParadigmId): DrafterParadigm {
  return DRAFTER_PARADIGMS.find((d) => d.id === id) ?? DRAFTER_PARADIGMS[5];
}

export function classifyModelDrafter(
  drafterText = '',
  hasDrafter = false
): DrafterParadigm | null {
  const s = drafterText.toLowerCase();
  if (s.includes('dfly')) return getDrafterParadigm('dfly2');
  if (s.includes('dspark')) return getDrafterParadigm('dspark');
  if (s.includes('dflash')) return getDrafterParadigm('dflash');
  if (s.includes('eagle')) return getDrafterParadigm('eagle3');
  if (s.includes('medusa')) return getDrafterParadigm('medusa');
  if (s.includes('7 mtp') || s.includes('2-head') || s.includes('4b') || s.includes('multi-head')) {
    return getDrafterParadigm('mtp-multi');
  }
  if (s.includes('mtp')) return getDrafterParadigm('mtp-native');
  if (s.includes('n-gram') || s.includes('prompt lookup')) return getDrafterParadigm('ngram');
  if (hasDrafter) return getDrafterParadigm('mtp-native');
  return null;
}

export function getModelDrafterMultiplier(model?: Pick<CuratedModel, 'extras' | 'hasDrafter'>): {
  multiplier: number;
  label: string;
} {
  if (!model || !model.hasDrafter) {
    return { multiplier: 1.0, label: 'None' };
  }
  const p = classifyModelDrafter(model.extras?.drafter, model.hasDrafter);
  if (!p) return { multiplier: 1.45, label: 'Generic Drafter' };
  return { multiplier: p.conservativeMult, label: p.name };
}

export interface SpotCheckNote {
  area: string;
  status: 'ALIGNED' | 'ADJUSTED' | 'VOLATILE';
  bullets: string[];
}

export const SPOT_CHECK_NOTES: SpotCheckNote[] = [
  {
    area: 'Hardware Memory Bandwidth Index',
    status: 'ALIGNED',
    bullets: [
      'RTX 5090 (1,792 GB/s GDDR7, 32 GB), AMD Strix Halo (256 GB/s LPDDR5X-8000, up to 128 GB), DGX Spark (273 GB/s class), Apple M4 Max (546 GB/s), H100 SXM (3,350 GB/s), and H200 SXM (4,800 GB/s) align with published vendor and community specs.',
      'Apple M3 Ultra adjusted from 800 GB/s to 819 GB/s to reflect Apple’s published bandwidth figure (real-world llama.cpp / MLX Q4 reads land in the ~15–25 tok/s range on 70B dense).',
      'Sanity check on Strix Halo: 256 GB/s × 0.60 util ÷ 38.6 GB (70B Q4_K_M) ≈ 4.0 tok/s, matching reported 4–6 tok/s local llama.cpp runs.',
    ],
  },
  {
    area: 'Speculative Decoding Speedups',
    status: 'ADJUSTED',
    bullets: [
      'Replaced our earlier flat 1.45× multiplier with paradigm-specific conservative priors (MTP 1.55×, Stacked MTP 1.75×, EAGLE-3 2.0×, DFly2 2.05×, DSpark 2.1×, DFlash/DFlash2 2.2×).',
      'Published benchmarks go significantly higher on greedy coding tasks (e.g., 2.4×–4.9× for DFlash/DFlash2 and 2.2×–4.0× for EAGLE-3 at batch=1); our estimator intentionally uses conservative mixed-chat values so local estimates stay realistic.',
      'N-gram / Prompt Lookup yields ~1.0× on creative prose but jumps to ~1.8×–3.0× when copying code, SQL, JSON, or RAG excerpts with zero extra VRAM.',
    ],
  },
  {
    area: 'Fast-Moving Caveats & Engine Gaps',
    status: 'VOLATILE',
    bullets: [
      'Concurrency tipping point: speculative decoding shines at batch 1–4 (memory-bandwidth bound). At 32+ concurrent users, verification overhead can push throughput below 1.0× unless dynamically disabled.',
      'Engine parity lags announcements: SGLang and vLLM ship native MTP, EAGLE-3, and block-diffusion drafters fastest; llama.cpp remains most reliable for external draft models and N-gram lookup while MTP/DFlash GGUF support evolves across forks and PRs.',
      'Curated model specs marked as 2026 architecture references (e.g., DSpark, DFly2, 4B MTP) evolve quickly as checkpoints update—treat community tok/s numbers as directional bands rather than fixed leaderboard ranks.',
    ],
  },
];
