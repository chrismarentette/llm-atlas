export type GlossaryKey =
  | 'moe'
  | 'active-params'
  | 'quants'
  | 'kv-cache'
  | 'drafter'
  | 'engram'
  | 'mtp'
  | 'looped-depth'
  | 'openness'
  | 'sparsity'
  | 'context-window'
  | 'local-fit'
  | 'tok-s'
  | 'latency'
  | 'peer-parity'
  | 'weight-class'
  | 'origin-derivation'
  | 'provenance'
  | 'blended-price'
  | 'index-mult'
  | 'hardware-presets'
  | 'memory-bandwidth'
  | 'base-utilization';

export interface GlossaryEntry {
  key: GlossaryKey;
  term: string;
  short: string;
  what: string;
  why: string;
  tradeoff: string;
}

export const GLOSSARY: Record<GlossaryKey, GlossaryEntry> = {
  moe: {
    key: 'moe',
    term: 'Mixture of Experts (MoE)',
    short: 'Many small specialists, only a few run per token',
    what: 'A transformer layer with many parallel expert sub-networks and a lightweight router that picks a few experts for each token.',
    why: 'Lets a model hold far more total knowledge without paying the compute cost of running every parameter on every token.',
    tradeoff: 'All experts still have to fit in memory, and routing quality depends on balanced training.',
  },
  'active-params': {
    key: 'active-params',
    term: 'Active Parameters',
    short: 'How many parameters actually run per token',
    what: 'The parameter count that participates in computing one token. In a dense model it equals the total; in an MoE it is only the routed experts plus shared parts.',
    why: 'Active parameters mostly drive decode speed and compute, while total parameters drive memory footprint.',
    tradeoff: 'A low active count runs fast but can still need huge VRAM because all experts remain stored.',
  },
  quants: {
    key: 'quants',
    term: 'Quantization (quants)',
    short: 'Storing weights in fewer bits to save memory',
    what: 'Compressing model weights (and sometimes activations or KV cache) from 16-bit floats to 8-, 4-, or fewer-bit formats such as FP8, MXFP4, Q4_K_M, or IQ2/IQ3.',
    why: 'Smaller weights fit more models on consumer GPUs and raise bandwidth-bound token rates.',
    tradeoff: 'Lower precision can reduce quality, especially on tricky reasoning or long-context tasks; very low-bit quants need calibration and careful kernel support.',
  },
  'kv-cache': {
    key: 'kv-cache',
    term: 'KV Cache',
    short: 'The model’s short-term memory for the current conversation',
    what: 'Saved key/value attention states for every token already seen, kept so the model does not recompute the whole prompt on each new token.',
    why: 'It grows with context length and batch size, often adding several GB on top of the weights.',
    tradeoff: 'Longer context means more memory; compressing the cache (FP8/Q8/Q4, MLA, hybrid attention) saves RAM but may cost a little quality.',
  },
  drafter: {
    key: 'drafter',
    term: 'Speculative Drafter',
    short: 'A small fast model that guesses ahead so the big model can verify several tokens at once',
    what: 'A lightweight companion model or extra prediction head that proposes the next few tokens; the main model checks them in one pass and keeps the ones it agrees with.',
    why: 'Can speed up generation substantially when guesses are accepted, especially on coding and repetitive text.',
    tradeoff: 'Speedup shrinks when the drafter guesses badly or on creative text, and it adds a little memory and complexity.',
  },
  engram: {
    key: 'engram',
    term: 'Engram / PLE (N-gram memory)',
    short: 'A static lookup table of memorized patterns kept in host RAM instead of VRAM',
    what: 'Large embedding-style tables (N-gram / Engram or Per-Layer Embeddings) that store memorized token patterns and can be placed in system DDR memory rather than GPU VRAM.',
    why: 'Adds cheap memory capacity for facts and patterns without spending scarce GPU VRAM or active compute.',
    tradeoff: 'DDR lookups are much slower than VRAM, so offloading helps fit models but can reduce token rate depending on how often the table is accessed.',
  },
  mtp: {
    key: 'mtp',
    term: 'MTP / DFlash / DSpark',
    short: 'Built-in tricks to predict or draft several tokens early',
    what: 'Multi-Token Prediction (MTP) adds extra prediction heads; DFlash/DFlash2 and DSpark are community speculative-decoding methods that propose multiple draft tokens in parallel or in blocks.',
    why: 'These let the main model verify several tokens per forward pass, improving throughput without a separate full drafter model.',
    tradeoff: 'Acceptance rate varies by model and task, and engine support differs across runtimes.',
  },
  'looped-depth': {
    key: 'looped-depth',
    term: 'Looped Depth',
    short: 'Reusing the same physical layers for extra reasoning passes',
    what: 'Instead of building more unique layers, the model runs a block of layers multiple times per token.',
    why: 'Gains effective depth and reasoning capacity with fewer stored parameters and less memory.',
    tradeoff: 'More sequential passes per token can slow decode, and training looped stacks is trickier.',
  },
  openness: {
    key: 'openness',
    term: 'Local / Open / Closed',
    short: 'Who can download, run, and inspect the model',
    what: '“Local-capable” means it can realistically run on personal hardware. “Open-weight” publishes downloadable weights (sometimes under a license); “open-source” also publishes training code/data under an OSI license; “closed API” only exposes a hosted endpoint.',
    why: 'Openness determines whether you can self-host, fine-tune, audit, and keep data private.',
    tradeoff: 'Closed API models are easy to try but cost per token and cannot be inspected; open weights give control but shift hardware and ops costs to you.',
  },
  sparsity: {
    key: 'sparsity',
    term: 'Sparsity',
    short: 'The share of parameters that stay idle for each token',
    what: 'The percentage of total parameters not needed to compute a single token — high in MoE models with few active experts.',
    why: 'High sparsity means more capacity per FLOP, but also a larger memory-to-compute gap.',
    tradeoff: 'Sparse models are memory-hungry relative to their speed; fitting them locally depends on total weights, not active count.',
  },
  'context-window': {
    key: 'context-window',
    term: 'Context Window',
    short: 'How many tokens the model can keep in mind at once',
    what: 'The maximum number of tokens (prompt plus reply) the model can attend to in a single request.',
    why: 'Larger windows support long documents and codebases, but the KV cache grows with it.',
    tradeoff: 'Very long context is memory-heavy and can dilute attention quality; many models degrade past their trained comfort zone.',
  },
  'local-fit': {
    key: 'local-fit',
    term: 'Local Fit Estimate',
    short: 'Whether the model fits on your hardware at the chosen quant and context',
    what: 'An estimate combining quantized weights, KV cache, optional offload tables, and available VRAM/RAM bandwidth.',
    why: 'Quickly shows whether a model is runnable on a laptop, single GPU, or needs a server.',
    tradeoff: 'It is a transparent proxy, not a benchmark — real speed varies with engine kernels, batching, and drivers.',
  },
  'tok-s': {
    key: 'tok-s',
    term: 'Tokens per Second (tok/s)',
    short: 'Rough generation-speed proxy',
    what: 'Estimated decode speed based on memory bandwidth, active parameters, engine efficiency, and optional speculative decoding.',
    why: 'Gives a comparable ballpark for interactive chat vs batch use.',
    tradeoff: 'Bandwidth-bound estimates assume ideal kernels and ignore prompt processing and network latency.',
  },
  latency: {
    key: 'latency',
    term: 'Time to First Token (TTFT)',
    short: 'How long you wait before the reply starts',
    what: 'The time spent processing the prompt before the first output token appears.',
    why: 'Matters most for long prompts and interactive use.',
    tradeoff: 'Prefill is compute-bound, so fast decode tricks like speculative drafting do not shorten it.',
  },
  'peer-parity': {
    key: 'peer-parity',
    term: 'Key Divergences & Peer Parity',
    short: 'How closely two models match in architecture and where they split',
    what: 'A side-by-side summary comparing active compute, VRAM, memory offload, decode speed, and weighted overlap across the 8 core architectural techniques.',
    why: 'Shows whether two models are genuine apples-to-apples peers (matched weight class) or simply solving different size/budget problems.',
    tradeoff: 'High architectural overlap means similar design choices, not identical benchmark quality or training data.',
  },
  'weight-class': {
    key: 'weight-class',
    term: 'Weight Class',
    short: 'Grouping models by total parameter size',
    what: 'Broad parameter-count buckets (such as compact, mid-flash, heavy-engram, or frontier) that cluster models with comparable storage footprints.',
    why: 'Comparing inside one weight class isolates architecture decisions instead of letting a much larger model win just by raw scale.',
    tradeoff: 'A sparse MoE and a dense model in the same weight class can have identical total size but very different active compute and speed.',
  },
  'origin-derivation': {
    key: 'origin-derivation',
    term: 'Origin & Derivative Check',
    short: 'Distinguishes original releases from models built on another maker’s weights',
    what: 'A lineage label separating First-Party Originals from joint collaborations, cross-maker derivatives (fine-tunes, distillations, merges), quantized repacks, and undisclosed entries.',
    why: 'Prevents derivative releases from being mistaken for brand-new foundation models and lets you trace back to the real base weights.',
    tradeoff: 'Some releases do not publicly disclose their base checkpoint, so those are flagged for verification rather than guessed.',
  },
  provenance: {
    key: 'provenance',
    term: 'Field Provenance (W / Ctx / $)',
    short: 'Where each number came from: Weights, Context, and Price',
    what: 'Compact status tags on every Master View row showing whether Weights (W), Context window (Ctx), and Price ($) come from curated specs, a live snapshot, vendor disclosure, an estimate, or are unknown/n/a.',
    why: 'Lets you trust firm numbers and treat rough estimates or unverified API specs with appropriate caution.',
    tradeoff: 'Closed API models rarely publish exact weight counts, so W is often marked undisclosed or n/a.',
  },
  'blended-price': {
    key: 'blended-price',
    term: 'Blended $/1M Price',
    short: 'Typical cost per million tokens using a 3:1 prompt-to-output mix',
    what: 'A single weighted price per 1 million tokens calculated as 75% input (prompt) price plus 25% output (completion) price.',
    why: 'Makes it easier to compare API value at a glance without reading separate input and output columns for every model.',
    tradeoff: 'If your workload writes very long outputs (heavy coding or reasoning), the true bill leans closer to the output price than the blend.',
  },
  'index-mult': {
    key: 'index-mult',
    term: 'Engine Index Multiplier',
    short: 'Rough relative decode-speed adjustment per inference runtime',
    what: 'A calibration factor applied to the bandwidth-bound tok/s estimate to reflect typical kernel efficiency, overhead, and backend behavior for each engine.',
    why: 'Helps you compare runtimes like llama.cpp, vLLM, MLX, or SGLang on the same hardware rig in one consistent view.',
    tradeoff: 'Real speed depends heavily on GPU generation, quant format, batch size, and driver version — treat it as a comparative index, not a guaranteed benchmark.',
  },
  'hardware-presets': {
    key: 'hardware-presets',
    term: 'Hardware Presets',
    short: 'Saved machine profiles that update fit and speed estimates everywhere',
    what: 'Starter and custom rig cards storing your GPU/unified RAM size, memory bandwidth, system DDR speed, preferred engine, quant, and context length.',
    why: 'Clicking a preset updates local-fit badges and estimated tok/s across Engines, Top Lists, Map, and Compare in one click.',
    tradeoff: 'Presets are saved locally in this browser — export a JSON backup if you want to move them to another device.',
  },
  'memory-bandwidth': {
    key: 'memory-bandwidth',
    term: 'Memory Bandwidth (GB/s)',
    short: 'How fast weights stream from VRAM or RAM into the chip each second',
    what: 'The peak rate (in gigabytes per second) that GPU VRAM or system DDR memory can deliver bytes to the processor. For DDR RAM it equals MT/s × 8 bytes × channels ÷ 1000.',
    why: 'For single-user chat, generating one token reads almost all active weights once — so memory bandwidth sets the practical speed limit more than raw TFLOPS.',
    tradeoff: 'Sticker-sheet peak numbers are higher than real-world sustained transfer rates, especially on host DDR offload.',
  },
  'base-utilization': {
    key: 'base-utilization',
    term: 'Base Utilization (0.3–0.9)',
    short: 'Share of sticker-sheet peak memory bandwidth actually reached in practice',
    what: 'A realistic efficiency factor (typically 0.55–0.68 for single GPUs, lower for multi-GPU PCIe setups) accounting for memory controller limits, kernel launches, and overhead.',
    why: 'Prevents overly optimistic tok/s estimates that assume 100% theoretical hardware perfection.',
    tradeoff: 'Raising it matches tuned native kernels on ideal prompts; lowering it gives conservative planning headroom.',
  },
};

export const GLOSSARY_ORDER: GlossaryKey[] = [
  'moe',
  'active-params',
  'quants',
  'kv-cache',
  'drafter',
  'engram',
  'mtp',
  'looped-depth',
  'openness',
  'origin-derivation',
  'weight-class',
  'peer-parity',
  'provenance',
  'blended-price',
  'index-mult',
  'hardware-presets',
  'memory-bandwidth',
  'base-utilization',
];
