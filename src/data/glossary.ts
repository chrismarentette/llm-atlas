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
  | 'latency';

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
];
