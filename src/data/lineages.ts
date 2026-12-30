import { QWEN_STAGES } from './moeAtlas';

export interface LineageStage {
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

export interface FamilyLineage {
  id: 'qwen' | 'deepseek' | 'mistral' | 'glm' | 'kimi';
  tabLabel: string;
  heading: string;
  kicker: string;
  description: string;
  featuredCompareId: string;
  featuredCompareLabel: string;
  stages: LineageStage[];
  tableHeaders: string[];
  tableRows: Array<{
    subsystem: string;
    cells: string[];
  }>;
}

export const FAMILY_LINEAGES: FamilyLineage[] = [
  {
    id: 'qwen',
    tabLabel: 'Qwen',
    heading: 'Qwen3 to Qwen4 Evolution',
    kicker: '4-Stage Architectural Monograph',
    description:
      "How Alibaba's sparse lineup progressed from uniform softmax GQA MoEs to a production 3:1 Gated DeltaNet and Qwen Sparse Attention (QSA) stack with Gated Residuals, DDR-offloaded N-gram memory, and Muon training.",
    featuredCompareId: 'qwen38-flash-next',
    featuredCompareLabel: 'Compare Qwen3.8-Flash-Next vs Mistral 5 Nano',
    stages: QWEN_STAGES,
    tableHeaders: [
      'Stage 01 · Qwen3',
      'Stage 02 · Qwen3.5 / 3.8-Max',
      'Stage 03 · Qwen3.8-Flash-Next',
      'Stage 04 · Qwen4',
    ],
    tableRows: [
      {
        subsystem: 'Attention Mix',
        cells: [
          '100% Pure Softmax GQA',
          '3:1 Gated DeltaNet + Gated Attn',
          '3:1 Gated DeltaNet + QSA (MQA Indexer)',
          'Production 3:1 GDN + QSA',
        ],
      },
      {
        subsystem: 'MoE Routing',
        cells: [
          '128E (top-8, no shared)',
          '256–512E (top-8/10 + 1 shared)',
          'Ultra-sparse 125B-A6B (+ shared)',
          'Ultra-sparse 35B-A3B (+ shared)',
        ],
      },
      {
        subsystem: 'Residual & Pos.',
        cells: [
          'Standard Residual, Full RoPE',
          'Standard Residual, 25% Partial RoPE',
          'Gated Residual, Partial RoPE',
          'Gated Residual, Partial RoPE',
        ],
      },
      {
        subsystem: 'Memory & Drafting',
        cells: [
          'None',
          'Multi-Token Prediction (MTP)',
          '51B N-gram (DDR offload) + 4B MTP',
          '20B N-gram PLE (DDR offload) + MTP',
        ],
      },
      {
        subsystem: 'Optimizer',
        cells: ['AdamW', 'AdamW', 'Muon + AdamW Hybrid', 'Muon + AdamW Hybrid'],
      },
    ],
  },
  {
    id: 'deepseek',
    tabLabel: 'DeepSeek',
    heading: 'DeepSeek V2 to V4.1-Flash Lineage',
    kicker: '3-Stage Efficiency & Offload Monograph',
    description:
      'Tracing Multi-Head Latent Attention (MLA), auxiliary-loss-free load balancing, host-RAM Engram offload tables, and parallel block speculative drafting (DSpark).',
    featuredCompareId: 'deepseek-v41-flash',
    featuredCompareLabel: 'Compare DeepSeek-V4.1-Flash vs Hy4 Flash',
    stages: [
      {
        stage: 'Stage 01',
        title: 'DeepSeek-V2',
        models: '236B-A21B',
        badge: 'MLA Breakthrough',
        delta: 'Low-rank KV compression',
        plain: "Introduces compressed attention memory (MLA), making long contexts much cheaper in VRAM.",
        bullets: [
          'Introduced Multi-Head Latent Attention (MLA)',
          'Dramatically cut KV-cache memory vs GQA',
          'Fine-grained experts + shared expert always on',
        ],
        accent: '#047857',
        targetModelId: 'deepseek-v3',
        blocks: [
          { label: 'MLA', color: '#047857', flex: 1 },
          { label: 'MLA', color: '#047857', flex: 1 },
          { label: 'MLA', color: '#047857', flex: 1 },
          { label: 'MLA', color: '#047857', flex: 1 },
        ],
      },
      {
        stage: 'Stage 02',
        title: 'DeepSeek-V3 / R1',
        models: '671B-A37B',
        badge: 'FP8 & MTP Frontier',
        delta: '+ Aux-loss-free routing, FP8, MTP',
        plain: "Adds smoother expert routing without extra loss, 8-bit training/storage, and mini draft heads for faster generation.",
        bullets: [
          'Native FP8 mixed-precision training end to end',
          '256 routed experts (top-8) + 1 shared expert',
          'Multi-Token Prediction (MTP) auxiliary heads',
          'DeepSeek-R1 is a same-maker RL derivative of V3-Base (not a separate base)',
        ],
        accent: '#059669',
        targetModelId: 'deepseek-v3',
        blocks: [
          { label: 'MLA', color: '#059669', flex: 1 },
          { label: 'MLA', color: '#059669', flex: 1 },
          { label: 'MLA', color: '#059669', flex: 1 },
          { label: 'MTP', color: '#065F46', flex: 0.7 },
        ],
      },
      {
        stage: 'Stage 03',
        title: 'DeepSeek-V4.1-Flash',
        models: '309B-A16B + 63.5B Engram',
        badge: 'Sparse + Engram + DSpark',
        delta: '+ 63.5B DDR Engram, mHC, DSpark',
        plain: "Offloads a large N-gram memory to host RAM and uses block-style speculative drafting so a small active model can still run efficiently.",
        bullets: [
          'CSA2 / DSA indexer atop MLA for long-context speed',
          '63.5B Engram lookup table offloaded to host DDR',
          'Manifold-constrained hyper-connections (mHC)',
          'Parallel block drafter (DSpark) for low-latency decode',
        ],
        accent: '#064E3B',
        targetModelId: 'deepseek-v41-flash',
        blocks: [
          { label: 'MLA+DSA', color: '#064E3B', flex: 2 },
          { label: 'Engram', color: '#0D9488', flex: 1 },
          { label: 'DSpark', color: '#0F766E', flex: 0.9 },
        ],
      },
    ],
    tableHeaders: ['Stage 01 · V2', 'Stage 02 · V3 / R1', 'Stage 03 · V4.1-Flash'],
    tableRows: [
      {
        subsystem: 'Attention',
        cells: ['MLA (Full)', 'MLA + Aux-loss-free MoE', 'MLA + CSA2 / DSA Indexer'],
      },
      {
        subsystem: 'Active / Total',
        cells: ['21B / 236B', '37B / 671B', '16B / 245B backbone (+63.5B Engram)'],
      },
      {
        subsystem: 'Memory Offload',
        cells: ['None', 'None', '63.5B Engram table (host DDR)'],
      },
      {
        subsystem: 'Speculative Drafting',
        cells: ['None', 'Built-in MTP head', 'DSpark parallel block drafter'],
      },
      {
        subsystem: 'Native Precision',
        cells: ['BF16', 'Native FP8', 'FP8 / MXFP4-friendly'],
      },
    ],
  },
  {
    id: 'mistral',
    tabLabel: 'Mistral',
    heading: 'Mixtral to Mistral 5 Nano Lineage',
    kicker: '3-Stage European Sparse Monograph',
    description:
      'Moving from coarse 8-expert Mixtral blocks to ultra-sparse hybrid linear/attention MoEs built for single-workstation H200 / Blackwell efficiency.',
    featuredCompareId: 'mistral-5-nano',
    featuredCompareLabel: 'Compare Mistral 5 Nano vs Qwen3.8-Flash-Next',
    stages: [
      {
        stage: 'Stage 01',
        title: 'Mixtral 8x7B / 8x22B',
        models: '47B-A13B · 141B-A39B',
        badge: 'Coarse Sparse Era',
        delta: '8-expert top-2 GQA MoE',
        plain: "Early open sparse MoE: eight experts per layer with only two active per token — fast for its size, but memory-heavy.",
        bullets: [
          'Pioneered popular open-weight sparse MoE serving',
          'Full softmax GQA across every layer',
          'High active fraction (~28%) vs 2026 standards',
        ],
        accent: '#EA580C',
        targetModelId: 'mistral-5-nano',
        blocks: [
          { label: 'GQA', color: '#EA580C', flex: 1 },
          { label: 'GQA', color: '#EA580C', flex: 1 },
          { label: 'GQA', color: '#EA580C', flex: 1 },
          { label: 'GQA', color: '#EA580C', flex: 1 },
        ],
      },
      {
        stage: 'Stage 02',
        title: 'Mistral Small / Large 2–3',
        models: '24B–123B Dense & Hybrid',
        badge: 'Efficiency & FP8/NVFP4',
        delta: '+ Better tokenizers & native quants',
        plain: "Refines the dense/MoE lineup with stronger tokenizers and native quantized formats rather than major architecture changes.",
        bullets: [
          'Focused on dense high-density coding/tool quality',
          'Added Tekken tokenizer & long-context RoPE tuning',
          'Early adoption of FP8 / FP4 deployment packs',
        ],
        accent: '#C2410C',
        targetModelId: 'mistral-5-nano',
        blocks: [
          { label: 'GQA', color: '#C2410C', flex: 1 },
          { label: 'SWA', color: '#D97706', flex: 1 },
          { label: 'GQA', color: '#C2410C', flex: 1 },
          { label: 'SWA', color: '#D97706', flex: 1 },
        ],
      },
      {
        stage: 'Stage 03',
        title: 'Mistral 5 Nano',
        models: '98B–172B class · ~6.7B active',
        badge: 'Mid-Weight Flash Peer',
        delta: '+ Joint Mistral × NVIDIA pretrain + GDP',
        plain: "Co-pretrained jointly with NVIDIA (Nemotron Coalition) and post-trained by Mistral AI — combines linear attention with a light drafter for fast local inference.",
        bullets: [
          'Joint / co-pretrained build: Mistral AI + NVIDIA (Nemotron Coalition)',
          'Direct peer to Qwen3.8-Flash-Next weight class',
          'Compact active footprint (~6.7B) with native FP4 support',
        ],
        accent: '#9A3412',
        targetModelId: 'mistral-5-nano',
        blocks: [
          { label: 'Lin', color: '#9A3412', flex: 3 },
          { label: 'Attn', color: '#EA580C', flex: 1 },
        ],
      },
    ],
    tableHeaders: ['Stage 01 · Mixtral', 'Stage 02 · Dense/Hybrid', 'Stage 03 · Mistral 5 Nano'],
    tableRows: [
      {
        subsystem: 'Architecture',
        cells: ['Coarse 8E top-2 MoE', 'Dense / SWA Transformer', 'Ultra-sparse Hybrid MoE'],
      },
      {
        subsystem: 'Active Ratio',
        cells: ['~28% active', '100% dense', '~4–7% active'],
      },
      {
        subsystem: 'Local Target',
        cells: ['32–96 GB (Q4)', '16–80 GB (Q4/FP8)', 'Single 96–141 GB GPU / Halo'],
      },
      {
        subsystem: 'Format Focus',
        cells: ['BF16 / GGUF', 'FP8 / GGUF', 'NVFP4 / MXFP4 / GGUF'],
      },
    ],
  },
  {
    id: 'glm',
    tabLabel: 'GLM',
    heading: 'GLM-4 to GLM-5.4 Looped Lineage',
    kicker: '3-Stage Recurrent Depth Monograph',
    description:
      'From dense tool-calling models to frontier MoEs exploring looped/recurrent layer depth to multiply reasoning steps without inflating VRAM footprint.',
    featuredCompareId: 'glm-54',
    featuredCompareLabel: 'Compare GLM-5.4 vs Inkling 2 Mini (Looped)',
    stages: [
      {
        stage: 'Stage 01',
        title: 'GLM-4 Dense',
        models: '9B–32B Dense',
        badge: 'Agent & Tool Baseline',
        delta: 'Standard GQA dense stack',
        plain: "Standard dense transformer — every parameter runs per token, simple but memory-hungry.",
        bullets: [
          'Clean open-weight baseline with strong bilingual coding',
          'Full dense computation every token',
          'Wide GGUF / vLLM / SGLang community adoption',
        ],
        accent: '#B45309',
        targetModelId: 'glm-54',
        blocks: [
          { label: 'GQA', color: '#B45309', flex: 1 },
          { label: 'GQA', color: '#B45309', flex: 1 },
          { label: 'GQA', color: '#B45309', flex: 1 },
          { label: 'GQA', color: '#B45309', flex: 1 },
        ],
      },
      {
        stage: 'Stage 02',
        title: 'GLM-4.5 / 5 MoE',
        models: '106B–355B+ MoE',
        badge: 'Sparse Coding Scale',
        delta: '+ Fine-grained MoE + MTP',
        plain: "Moves to fine-grained sparse experts plus multi-token prediction to get more capacity per unit of compute.",
        bullets: [
          'Adopted sparse routing with always-active shared experts',
          'Strong agentic SWE and long-context coding throughput',
          'Added Multi-Token Prediction heads for faster decode',
        ],
        accent: '#92400E',
        targetModelId: 'glm-54',
        blocks: [
          { label: 'MoE', color: '#92400E', flex: 3 },
          { label: 'MTP', color: '#D97706', flex: 1 },
        ],
      },
      {
        stage: 'Stage 03',
        title: 'GLM-5.4 (Looped)',
        models: 'Looped frontier weights',
        badge: 'Recurrent Depth',
        delta: '+ Looped adaptation of GLM-5 base',
        plain: "Same-maker continued-training adaptation of GLM-5 base: reuses 28 physical layers ×2 for extra depth without storing more layers.",
        bullets: [
          'Derived from Z.ai’s own GLM-5 base (28L core looped ×2)',
          'Increases effective FLOPs per token without extra VRAM',
          'Pairs looped depth with sparse routing & speculative heads',
        ],
        accent: '#78350F',
        targetModelId: 'glm-54',
        blocks: [
          { label: 'Pass 1', color: '#78350F', flex: 1 },
          { label: 'Loop ×2', color: '#B45309', flex: 1 },
          { label: 'Out', color: '#D97706', flex: 0.7 },
        ],
      },
    ],
    tableHeaders: ['Stage 01 · GLM-4', 'Stage 02 · GLM-4.5/5', 'Stage 03 · GLM-5.4'],
    tableRows: [
      {
        subsystem: 'Depth Strategy',
        cells: ['Standard feed-forward', 'Deeper sparse MoE', 'Looped / recurrent layer reuse'],
      },
      {
        subsystem: 'VRAM vs Compute',
        cells: ['1:1 coupled', 'Low active / high VRAM', 'Higher compute per stored GB'],
      },
      {
        subsystem: 'Speculative Support',
        cells: ['External draft / N-gram', 'Built-in MTP', 'MTP + engine-dependent'],
      },
    ],
  },
  {
    id: 'kimi',
    tabLabel: 'Kimi',
    heading: 'Kimi K1.5 to K3 Hybrid Lineage',
    kicker: '3-Stage Linear + LatentMoE Monograph',
    description:
      'Evolving from long-context reasoning models into Kimi Delta Attention (KDA) combined with low-rank LatentMoE expert projections.',
    featuredCompareId: 'kimi-k3',
    featuredCompareLabel: 'Compare Kimi K3 vs Nemotron 3 Ultra',
    stages: [
      {
        stage: 'Stage 01',
        title: 'Kimi K1.5',
        models: 'Long-Context Reasoning',
        badge: 'RL & Long Context',
        delta: 'Context scaling foundation',
        plain: "Focuses on extending usable context length first; architecture stays relatively conventional.",
        bullets: [
          'Multimodal RL reasoning with extended context lengths',
          'Highlighted KV-cache bottleneck of pure softmax attention',
        ],
        accent: '#B45309',
        targetModelId: 'kimi-k3',
        blocks: [
          { label: 'Softmax', color: '#B45309', flex: 1 },
          { label: 'Softmax', color: '#B45309', flex: 1 },
        ],
      },
      {
        stage: 'Stage 02',
        title: 'Kimi K2',
        models: '1T-A32B MoE · Muon',
        badge: 'Muon Optimizer at Scale',
        delta: '+ MuonClip + ultra-sparse MoE',
        plain: "Scales to a very sparse mixture-of-experts and uses a clipped optimizer for stable training at large size.",
        bullets: [
          'Validated Muon optimizer stability at trillion-param scale',
          '384 experts with ultra-low active ratio (~3.2%)',
          'Strong agentic tool-use and open-weight distribution',
        ],
        accent: '#D97706',
        targetModelId: 'kimi-k3',
        blocks: [
          { label: 'MLA', color: '#D97706', flex: 3 },
          { label: '384E', color: '#92400E', flex: 1 },
        ],
      },
      {
        stage: 'Stage 03',
        title: 'Kimi K3',
        models: 'Frontier Linear + LatentMoE',
        badge: 'KDA + LatentMoE + AttnRes',
        delta: '+ Kimi Delta Attn & LatentMoE',
        plain: "Adds its own delta-attention variant and latent experts to push sparsity and context efficiency further.",
        bullets: [
          'Combines Kimi Delta Attention (KDA) for O(N) recurrence',
          'Projects tokens into low-rank LatentMoE expert space',
          'Upgrades residual stream with Attention Residuals',
        ],
        accent: '#92400E',
        targetModelId: 'kimi-k3',
        blocks: [
          { label: 'KDA', color: '#92400E', flex: 3 },
          { label: 'Latent', color: '#B45309', flex: 1 },
        ],
      },
    ],
    tableHeaders: ['Stage 01 · K1.5', 'Stage 02 · K2', 'Stage 03 · K3'],
    tableRows: [
      {
        subsystem: 'Attention',
        cells: ['Long-context Softmax', 'MLA (Sparse)', 'KDA Linear + Sparse Attn'],
      },
      {
        subsystem: 'Expert Space',
        cells: ['Standard', '384E Ultra-sparse', 'LatentMoE (low-rank)'],
      },
      {
        subsystem: 'Optimizer / Stability',
        cells: ['AdamW + RL', 'MuonClip', 'Muon + Attention Residuals'],
      },
    ],
  },
];
