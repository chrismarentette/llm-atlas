import type {
  CuratedModel,
  ModelAccess,
  ModelModality,
  ModelProvenance,
  ProvenanceKind,
} from '../types/atlas';

export const ACCESS_LABELS: Record<ModelAccess, string> = {
  'local-open': 'Local-open',
  'api-open': 'API-open',
  'closed-api': 'Closed API',
};

export const ACCESS_SHORT_LABELS: Record<ModelAccess, string> = {
  'local-open': 'Local',
  'api-open': 'Open API',
  'closed-api': 'Closed',
};

export const ACCESS_DESCRIPTIONS: Record<ModelAccess, string> = {
  'local-open': 'Self-hostable open weights that fit locally or on your own hardware.',
  'api-open': 'Open-weight models primarily consumed through hosted APIs (still downloadable).',
  'closed-api': 'Proprietary cloud APIs with undisclosed or unreleased weights.',
};

export const ACCESS_ORDER: ModelAccess[] = ['local-open', 'api-open', 'closed-api'];

export const MODALITY_LABELS: Record<ModelModality, string> = {
  text: 'Text',
  multimodal: 'Multimodal',
};

export const PROVENANCE_LABELS: Record<ProvenanceKind, string> = {
  curated: 'Curated',
  live: 'Live',
  disclosed: 'Disclosed',
  estimate: 'Estimate',
  unknown: 'Unknown',
  'n/a': 'N/A',
};

export const PROVENANCE_STYLES: Record<ProvenanceKind, string> = {
  curated: 'bg-lapis-soft text-lapis border-lapis/30',
  live: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  disclosed: 'bg-sky-50 text-sky-800 border-sky-200',
  estimate: 'bg-amber-50 text-amber-800 border-amber-200',
  unknown: 'bg-stone-100 text-ink-secondary border-border-hairline',
  'n/a': 'bg-stone-100 text-ink-muted border-border-hairline',
};

export function getModelAccess(m: CuratedModel): ModelAccess {
  if (m.access) return m.access;
  if (m.openness === 'closed-api' || m.totalB <= 0) return 'closed-api';
  return m.localFit ? 'local-open' : 'api-open';
}

export function getModelModality(m: CuratedModel): ModelModality {
  if (m.modality) return m.modality;
  return m.architectureType === 'multimodal' ? 'multimodal' : 'text';
}

export function getModelProvenance(m: CuratedModel): ModelProvenance {
  if (m.provenance) return m.provenance;
  return {
    weights: m.totalB > 0 ? 'curated' : 'unknown',
    context: m.contextLength ? 'curated' : 'unknown',
    pricing: 'n/a',
  };
}
