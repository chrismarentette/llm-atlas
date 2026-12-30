import type { PresetFreshnessMeta } from '../types/atlas';

export const DEFAULT_REVIEW_CADENCE_DAYS = 90;

export interface ReviewFreshness {
  reviewedAt: string | null;
  cadenceDays: number;
  daysSinceReview: number | null;
  isStale: boolean;
  staleByDays: number;
}

function parseReviewDate(reviewedAt: string | undefined): Date | null {
  if (typeof reviewedAt !== 'string' || !reviewedAt.trim()) return null;
  const parsed = Date.parse(reviewedAt);
  return Number.isFinite(parsed) ? new Date(parsed) : null;
}

function daysBetween(fromMs: number, toMs: number): number {
  return Math.floor((toMs - fromMs) / 86_400_000);
}

export function getReviewFreshness(
  meta: Pick<PresetFreshnessMeta, 'reviewedAt' | 'reviewCadenceDays'> | {
    reviewedAt?: string;
    reviewCadenceDays?: number;
  },
  now: Date = new Date()
): ReviewFreshness {
  const reviewed = parseReviewDate(meta.reviewedAt);
  const cadenceDays =
    typeof meta.reviewCadenceDays === 'number' && meta.reviewCadenceDays > 0
      ? meta.reviewCadenceDays
      : DEFAULT_REVIEW_CADENCE_DAYS;
  if (!reviewed) {
    return {
      reviewedAt: null,
      cadenceDays,
      daysSinceReview: null,
      isStale: false,
      staleByDays: 0,
    };
  }
  const daysSinceReview = Math.max(0, daysBetween(reviewed.getTime(), now.getTime()));
  const isStale = daysSinceReview > cadenceDays;
  return {
    reviewedAt: reviewed.toISOString().slice(0, 10),
    cadenceDays,
    daysSinceReview,
    isStale,
    staleByDays: isStale ? daysSinceReview - cadenceDays : 0,
  };
}

export function formatReviewedDate(reviewedAt: string | undefined): string | null {
  const reviewed = parseReviewDate(reviewedAt);
  return reviewed ? reviewed.toISOString().slice(0, 10) : null;
}
