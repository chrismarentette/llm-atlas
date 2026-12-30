import type { CuratedModel } from '../types/atlas';
import type { GlossaryKey } from '../data/glossary';
import { getModelDerivation } from './derivation';

export interface PlainBadge {
  label: string;
  tone: 'neutral' | 'lapis' | 'emerald' | 'amber';
  term?: GlossaryKey;
}

export function getModelBadges(model: CuratedModel): PlainBadge[] {
  const badges: PlainBadge[] = [];
  if (model.openness === 'closed-api' || model.totalB <= 0) {
    badges.push({ label: 'Closed API', tone: 'amber', term: 'openness' });
  } else if (model.openness === 'open-source') {
    badges.push({ label: 'Open source', tone: 'emerald', term: 'openness' });
  } else {
    badges.push({ label: 'Open weights', tone: 'emerald', term: 'openness' });
  }

  if (model.architectureType === 'dense') {
    badges.push({ label: 'Dense', tone: 'neutral', term: 'moe' });
  } else if (model.architectureType === 'moe') {
    badges.push({ label: 'MoE sparse', tone: 'lapis', term: 'moe' });
  }

  if (model.engramB > 0) badges.push({ label: `${model.engramB}B DDR offload`, tone: 'neutral', term: 'engram' });
  if (model.looped) badges.push({ label: 'Looped depth', tone: 'neutral', term: 'looped-depth' });
  if (model.hasDrafter) badges.push({ label: 'Speculative drafter', tone: 'neutral', term: 'drafter' });
  if (model.localFit && model.totalB > 0) badges.push({ label: 'Local-capable', tone: 'emerald', term: 'local-fit' });

  const deriv = getModelDerivation(model);
  if (deriv.kind === 'joint-collab') {
    badges.push({ label: 'Joint build', tone: 'amber' });
  } else if (deriv.kind === 'cross-maker-derivative') {
    badges.push({ label: 'Derived (other maker)', tone: 'amber' });
  } else if (deriv.kind === 'same-maker-derived') {
    badges.push({ label: 'Same-maker derived', tone: 'lapis' });
  } else if (deriv.kind === 'quant-repack') {
    badges.push({ label: 'Quant repack', tone: 'neutral' });
  }
  if (deriv.multiModelBundle) {
    badges.push({ label: 'Multi-model card', tone: 'amber' });
  }
  return badges;
}

export function getModelOneLiner(model: CuratedModel): string {
  if (model.openness === 'closed-api' || model.totalB <= 0) {
    return 'Closed API model: you reach it through a provider endpoint; weights and architecture are not published.';
  }
  const active = model.activeB > 0 ? model.activeB : model.totalB;
  if (model.architectureType === 'dense') {
    return `Dense model: all ${model.totalDisplay} parameters run for every token, so memory use is large but behavior is predictable.`;
  }
  const offload = model.engramB > 0 ? `, with ${model.engramB}B of static memory offloaded to host RAM` : '';
  return `Sparse MoE: only ${active}B of ${model.totalDisplay} parameters run per token${offload}.`;
}

export const BADGE_TONES: Record<PlainBadge['tone'], string> = {
  neutral: 'bg-surface-muted text-ink-secondary border-border-hairline',
  lapis: 'bg-lapis-soft text-lapis border-lapis/20',
  emerald: 'bg-good-bg text-good-ink border-good-border',
  amber: 'bg-warn-bg text-warn-ink-strong border-warn-border',
};
