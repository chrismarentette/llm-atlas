import { ACTIVE_ENGINES, ENGINE_CATALOG, getEngineById } from '../data/enginesAndHardware';
import type { BackendTag, HardwareTarget, InferenceEngine } from '../types/atlas';

export type CompatibilityStatus = 'compatible' | 'cpu-only' | 'incompatible' | 'unknown';

export interface CompatibilityResult {
  status: CompatibilityStatus;
  label: string;
  reason: string;
  matchedBackends: BackendTag[];
}

const NON_ACCELERATOR_TAGS = new Set<BackendTag>(['cpu', 'nvme']);

/**
 * Expand family-equivalent backend tags so custom rigs created with just
 * `strix-halo`, `ada`, or `blackwell` match engines declaring the parent API.
 */
function expandBackends(backends: BackendTag[]): Set<BackendTag> {
  const out = new Set<BackendTag>(backends);
  if (out.has('strix-halo')) {
    out.add('rocm');
    out.add('vulkan');
  }
  if (out.has('ada') || out.has('blackwell')) {
    out.add('cuda');
  }
  return out;
}

/**
 * Lightweight backend-overlap compatibility check between an inference engine
 * and a hardware profile. Returns 'unknown' rather than guessing when either
 * record lacks backend declarations.
 */
export function getEngineCompatibility(
  engine: Pick<InferenceEngine, 'backends' | 'name' | 'category'>,
  hw: Pick<HardwareTarget, 'backends' | 'shortLabel' | 'label'>
): CompatibilityResult {
  if (
    !Array.isArray(engine.backends) ||
    engine.backends.length === 0 ||
    !Array.isArray(hw.backends) ||
    hw.backends.length === 0
  ) {
    return {
      status: 'unknown',
      label: 'Unknown',
      reason: 'Compatibility unknown — backend tags are incomplete.',
      matchedBackends: [],
    };
  }

  const hwSet = expandBackends(hw.backends);
  const engAccel = engine.backends.filter((b) => !NON_ACCELERATOR_TAGS.has(b));
  const hwAccel = Array.from(hwSet).filter((b) => !NON_ACCELERATOR_TAGS.has(b));

  const matchedAccel = engAccel.filter((b) => hwSet.has(b));
  if (matchedAccel.length > 0) {
    return {
      status: 'compatible',
      label: 'Compatible',
      reason: `Runs on ${hw.shortLabel} via ${matchedAccel.join(', ')}.`,
      matchedBackends: matchedAccel,
    };
  }

  if (engine.backends.includes('cpu') && hwSet.has('cpu')) {
    return {
      status: 'cpu-only',
      label: 'CPU fallback',
      reason: `No GPU backend match for ${hw.shortLabel} — CPU-only fallback expected.`,
      matchedBackends: ['cpu'],
    };
  }

  return {
    status: 'incompatible',
    label: 'Incompatible',
    reason: `Needs ${engAccel.join(' / ') || engine.backends.join(' / ')} — ${hw.shortLabel} provides ${
      hwAccel.join(' / ') || hw.backends.join(' / ')
    }.`,
    matchedBackends: [],
  };
}

export function getCompatibleEnginesForHardware(
  hw: Pick<HardwareTarget, 'backends' | 'shortLabel' | 'label'>,
  engines: InferenceEngine[] = ACTIVE_ENGINES
): InferenceEngine[] {
  return engines.filter((e) => getEngineCompatibility(e, hw).status === 'compatible');
}

export function pickBestCompatibleEngine(
  hw: HardwareTarget,
  preferredIds: string[] = hw.recommendedEngineIds
): InferenceEngine {
  for (const id of preferredIds) {
    const eng = ENGINE_CATALOG.find((e) => e.id === id && e.category !== 'legacy');
    if (eng && getEngineCompatibility(eng, hw).status === 'compatible') return eng;
  }
  const compat = getCompatibleEnginesForHardware(hw);
  return compat[0] ?? getEngineById('llama-cpp');
}

export function filterCompatibleEngineNames(
  names: string[],
  hw: HardwareTarget
): string[] {
  const byName = new Map(ENGINE_CATALOG.map((e) => [e.name.toLowerCase(), e]));
  const compatible: string[] = [];
  for (const name of names) {
    const eng = byName.get(name.toLowerCase());
    if (!eng) {
      compatible.push(name);
      continue;
    }
    const check = getEngineCompatibility(eng, hw);
    if (check.status === 'compatible') {
      compatible.push(name);
    }
  }
  return compatible;
}
