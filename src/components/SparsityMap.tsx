import React, { useMemo, useState } from 'react';
import { ArrowRight } from 'lucide-react';
import { FAMILIES, MAP_FILTERS, WEIGHT_CLASSES } from '../data/moeAtlas';
import type { CuratedModel, HardwareId, HardwareTarget, QuantId } from '../types/atlas';
import { estimateQuantMemory, getHardwareTarget, getQuantPreset } from '../utils/quantMath';
import { BADGE_TONES, getModelBadges, getModelOneLiner } from '../utils/plainLanguage';
import {
  getModelDerivation,
  needsOriginCallout,
  ORIGIN_BADGE_STYLES,
  ORIGIN_LABELS,
} from '../utils/derivation';
import {
  CollapseButton,
  GlossaryTrigger,
  Hint,
  MoreDetail,
  useSectionOpen,
} from './ProgressiveDisclosure';
import {
  buildAtlasHref,
  extractBaseQueryToken,
  isPlainLeftClick,
  resolveLineageForFamily,
  type AtlasLinkTarget,
} from '../utils/atlasLinks';
import { ModelFlowDiagram } from './ModelFlowDiagram';

interface SparsityMapProps {
  curatedModels: CuratedModel[];
  onOpenCuratedManager: () => void;
  selectedModelId: string;
  onSelectModel: (id: string) => void;
  onCompareModel: (id: string) => void;
  onNavigate?: (target: AtlasLinkTarget) => void;
  quantId: QuantId;
  contextLength: number;
  hardwareId: HardwareId;
  engineId: string;
  enableSpeculative: boolean;
  customEngineMultipliers: Record<string, number>;
  customHwUtil: Record<string, number>;
  customHardwareProfiles: HardwareTarget[];
}

const LABEL_OFFSETS: Record<string, { dx: number; dy: number; anchor: 'start' | 'end' | 'middle' }> = {
  'qwen3-235b': { dx: 0, dy: -15, anchor: 'middle' },
  'qwen38-max': { dx: -12, dy: -12, anchor: 'end' },
  'qwen38-flash-next': { dx: 14, dy: -2, anchor: 'start' },
  'qwen4-35b': { dx: 14, dy: 4, anchor: 'start' },
  'deepseek-v3': { dx: 12, dy: -10, anchor: 'start' },
  'deepseek-v41-flash': { dx: 14, dy: 4, anchor: 'start' },
  'mistral-5-nano': { dx: -12, dy: -12, anchor: 'end' },
  'hy4-flash': { dx: 14, dy: 14, anchor: 'start' },
  'inkling-2-mini': { dx: 14, dy: 4, anchor: 'start' },
  'kimi-k3': { dx: -12, dy: 16, anchor: 'end' },
  'glm-54': { dx: 14, dy: 10, anchor: 'start' },
  'nemotron-3-ultra': { dx: -12, dy: -12, anchor: 'end' },
};

export const SparsityMap: React.FC<SparsityMapProps> = ({
  curatedModels,
  onOpenCuratedManager,
  selectedModelId,
  onSelectModel,
  onCompareModel,
  onNavigate,
  quantId,
  contextLength,
  hardwareId,
  engineId,
  enableSpeculative,
  customEngineMultipliers,
  customHwUtil,
  customHardwareProfiles,
}) => {
  const [filter, setFilter] = useState<string>('all');
  const [scaleMode, setScaleMode] = useState<'total' | 'backbone'>('total');
  const [hovered, setHovered] = useState<{ model: CuratedModel; x: number; y: number } | null>(null);
  const figureOpen = useSectionOpen('map-figure');
  const inspectorOpen = useSectionOpen('map-inspector');

  const plottableModels = useMemo(
    () => curatedModels.filter((m) => m.totalB > 0 && m.activeB > 0),
    [curatedModels]
  );

  const selectedModel = useMemo(
    () => curatedModels.find((m) => m.id === selectedModelId) ?? curatedModels[0] ?? null,
    [curatedModels, selectedModelId]
  );

  const visibleModels = useMemo(
    () => plottableModels.filter((m) => filter === 'all' || m.tags.includes(filter)),
    [plottableModels, filter]
  );

  const undisclosedCount = curatedModels.length - plottableModels.length;

  const quant = getQuantPreset(quantId);
  const hw = getHardwareTarget(hardwareId, customHardwareProfiles);

  const selectedMem = useMemo(
    () =>
      selectedModel && selectedModel.backboneB > 0
        ? estimateQuantMemory(
            selectedModel.backboneB,
            selectedModel.engramB,
            selectedModel.activeB,
            selectedModel.kvTier,
            quantId,
            contextLength,
            hardwareId,
            {
              engineId,
              hasDrafter: selectedModel.hasDrafter,
              drafterTypeText: selectedModel.extras.drafter,
              enableSpeculative,
              customEngineMultipliers,
              customHwUtil,
              customHardwareProfiles,
              modelNameHint: selectedModel.name,
            }
          )
        : null,
    [
      selectedModel,
      quantId,
      contextLength,
      hardwareId,
      engineId,
      enableSpeculative,
      customEngineMultipliers,
      customHwUtil,
      customHardwareProfiles,
    ]
  );

  if (curatedModels.length === 0 || !selectedModel) {
    return (
      <div className="bg-surface border border-border-hairline rounded-xl p-10 text-center space-y-3">
        <h2 className="font-serif text-xl font-medium text-ink">Your curated architecture list is empty</h2>
        <p className="text-sm text-ink-secondary max-w-md mx-auto">
          Add open-weight, open-source, dense, MoE, or closed API models — promote entries from live Top Lists — or restore the default baseline list.
        </p>
        <button
          type="button"
          onClick={onOpenCuratedManager}
          className="px-4 py-2 rounded-lg bg-ink text-ink-contrast text-xs font-medium hover:bg-ink-hover transition-colors cursor-pointer"
        >
          Manage curated list
        </button>
      </div>
    );
  }

  // SVG Geometry (viewBox coordinate system scales cleanly across desktop & mobile)
  const vbW = 780;
  const vbH = 490;
  const pad = { top: 34, right: 36, bottom: 56, left: 66 };
  const plotW = vbW - pad.left - pad.right;
  const plotH = vbH - pad.top - pad.bottom;

  const xMin = 18;
  const xMax = 3800;
  const yMin = 1.8;
  const yMax = 135;

  const logX = (v: number) =>
    pad.left + ((Math.log10(Math.max(xMin, v)) - Math.log10(xMin)) / (Math.log10(xMax) - Math.log10(xMin))) * plotW;
  const logY = (v: number) =>
    pad.top + plotH - ((Math.log10(Math.max(yMin, v)) - Math.log10(yMin)) / (Math.log10(yMax) - Math.log10(yMin))) * plotH;

  const xTicks = [20, 50, 100, 200, 500, 1000, 2000, 3000];
  const yTicks = [2, 5, 10, 20, 50, 100];
  const isoRates = [0.01, 0.02, 0.05, 0.1, 0.2];

  // Subtle weight-class backdrop bands along the horizontal parameter axis
  const bands = [
    { label: 'Compact', min: 18, max: 68, fill: 'var(--atlas-band-compact)' },
    { label: 'Mid-Weight Flash', min: 68, max: 195, fill: 'var(--atlas-band-mid-flash)' },
    { label: 'Heavy Engram', min: 195, max: 600, fill: 'var(--atlas-band-heavy-engram)' },
    { label: 'Frontier', min: 600, max: 3800, fill: 'var(--atlas-band-frontier)' },
  ];

  const getModelXParam = (m: CuratedModel) => (scaleMode === 'backbone' ? m.backboneB : m.totalB);
  const weightClassLabel =
    WEIGHT_CLASSES.find((wc) => wc.id === selectedModel.weightClass)?.label ?? selectedModel.weightClass;

  return (
    <div className="space-y-6">
      {/* Control Ribbon */}
      <div className="bg-surface border border-border-hairline rounded-xl p-4 sm:p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          {/* Interactive Filter Segmented Bar */}
          <div className="flex flex-wrap items-center gap-1.5" role="group" aria-label="Architecture filters">
            {MAP_FILTERS.map((f) => {
              const active = filter === f.id;
              return (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => setFilter(f.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                    active
                      ? 'bg-ink text-ink-contrast'
                      : 'bg-surface-muted/70 text-ink-secondary hover:bg-surface-muted hover:text-ink'
                  }`}
                >
                  {f.label}
                </button>
              );
            })}
          </div>

          {/* Scale Mode Toggle */}
          <div
            className="inline-flex items-center p-1 bg-surface-muted rounded-lg shrink-0"
            role="group"
            aria-label="Parameter scale basis"
          >
            <button
              type="button"
              onClick={() => setScaleMode('total')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                scaleMode === 'total'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              Total Params
            </button>
            <button
              type="button"
              onClick={() => setScaleMode('backbone')}
              className={`px-3 py-1.5 rounded-md text-xs font-medium whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                scaleMode === 'backbone'
                  ? 'bg-surface text-ink shadow-xs'
                  : 'text-ink-secondary hover:text-ink'
              }`}
            >
              GPU Backbone Only
            </button>
          </div>
        </div>

        {/* Quiet Editorial Legend Row */}
        <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-3 border-t border-border-hairline text-xs text-ink-secondary">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            {Object.entries(FAMILIES).map(([key, fam]) => (
              <span key={key} className="inline-flex items-center gap-1.5 whitespace-nowrap">
                <span
                  className="w-2.5 h-2.5 rounded-full shrink-0"
                  style={{ backgroundColor: fam.ink }}
                  aria-hidden="true"
                />
                <span>{fam.name}</span>
              </span>
            ))}
          </div>
          <span className="hidden sm:inline text-border-strong" aria-hidden="true">
            |
          </span>
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="6.5" fill="none" stroke="var(--atlas-family-qwen-ink)" strokeWidth="1.5" strokeDasharray="2.5 2" />
              <circle cx="8" cy="8" r="2.8" fill="var(--atlas-family-qwen-ink)" />
            </svg>
            Dashed ring = DDR-offloaded N-gram / Engram
            <Hint termKey="engram" />
          </span>
          <span className="inline-flex items-center gap-2 whitespace-nowrap">
            <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true">
              <circle cx="8" cy="8" r="6.5" fill="none" stroke="var(--atlas-family-inkling-ink)" strokeWidth="1.25" />
              <circle cx="8" cy="8" r="3.2" fill="var(--atlas-family-inkling-ink)" />
            </svg>
            Double ring = Looped depth
            <Hint termKey="looped-depth" />
          </span>
        </div>
      </div>

      {/* Main Split Grid: Figure Plate + Accession Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Scatter Plot Figure Plate */}
        <figure className="lg:col-span-8 bg-surface border border-border-hairline rounded-xl p-5 flex flex-col justify-start">
          <div className={`flex flex-wrap items-baseline justify-between gap-2 ${figureOpen ? 'mb-3' : ''}`}>
            <div>
              <h2 className="font-serif text-lg sm:text-xl font-medium text-ink tracking-tight">
                {scaleMode === 'total'
                  ? 'Total Parameters vs. Active Compute per Token'
                  : 'GPU-Resident Backbone vs. Active Compute per Token'}
              </h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Log-log scale · {visibleModels.length} of {plottableModels.length} disclosed-weight models plotted
                {undisclosedCount > 0 ? ` · ${undisclosedCount} API-only omitted` : ''}
                {scaleMode === 'backbone' ? ' · Offloaded N-gram / Engram tables excluded from x-axis' : ''}
              </p>
            </div>
            <div className="flex items-center gap-2">
              <span className="font-mono text-xs text-ink-muted tabular-nums">Fig. 1.1</span>
              <CollapseButton id="map-figure" label="parameter map figure" />
            </div>
          </div>

          {figureOpen ? (
          <div className="relative w-full">
            <svg
              viewBox={`0 0 ${vbW} ${vbH}`}
              className="w-full h-auto block select-none"
              role="img"
              aria-label="Log-log scatter plot of total versus active parameters for 12 frontier MoE architectures"
              onMouseLeave={() => setHovered(null)}
            >
              <defs>
                <clipPath id="atlas-plot-clip">
                  <rect x={pad.left} y={pad.top} width={plotW} height={plotH} />
                </clipPath>
              </defs>

              {/* Weight-class vertical contour bands */}
              <g clipPath="url(#atlas-plot-clip)">
                {bands.map((b) => {
                  const x1 = logX(b.min);
                  const x2 = logX(b.max);
                  return (
                    <g key={b.label}>
                      <rect x={x1} y={pad.top} width={x2 - x1} height={plotH} fill={b.fill} />
                      <text
                        x={(x1 + x2) / 2}
                        y={pad.top + 14}
                        fill="var(--color-ink-muted)"
                        fontSize="9.5"
                        fontFamily="Plus Jakarta Sans, sans-serif"
                        fontWeight="600"
                        textAnchor="middle"
                        letterSpacing="0.04em"
                      >
                        {b.label}
                      </text>
                    </g>
                  );
                })}
              </g>

              {/* Gridlines X */}
              {xTicks.map((t) => {
                const x = logX(t);
                return (
                  <g key={`x-${t}`}>
                    <line
                      x1={x}
                      y1={pad.top}
                      x2={x}
                      y2={pad.top + plotH}
                      stroke="var(--color-border-hairline)"
                      strokeWidth="1"
                      strokeDasharray="2 3"
                    />
                    <text
                      x={x}
                      y={pad.top + plotH + 19}
                      fill="var(--color-ink-secondary)"
                      fontSize="10.5"
                      fontFamily="IBM Plex Mono, monospace"
                      textAnchor="middle"
                    >
                      {t >= 1000 ? `${t / 1000}T` : `${t}B`}
                    </text>
                  </g>
                );
              })}

              {/* Gridlines Y */}
              {yTicks.map((t) => {
                const y = logY(t);
                return (
                  <g key={`y-${t}`}>
                    <line
                      x1={pad.left}
                      y1={y}
                      x2={pad.left + plotW}
                      y2={y}
                      stroke="var(--color-border-hairline)"
                      strokeWidth="1"
                      strokeDasharray="2 3"
                    />
                    <text
                      x={pad.left - 10}
                      y={y + 3.5}
                      fill="var(--color-ink-secondary)"
                      fontSize="10.5"
                      fontFamily="IBM Plex Mono, monospace"
                      textAnchor="end"
                    >
                      {t}B
                    </text>
                  </g>
                );
              })}

              {/* Iso-Sparsity Diagonals */}
              <g clipPath="url(#atlas-plot-clip)">
                {isoRates.map((r) => {
                  const x1 = xMin;
                  const y1 = xMin * r;
                  const x2 = xMax;
                  const y2 = xMax * r;
                  const lx = Math.min(xMax * 0.78, (yMax * 0.86) / r);
                  const ly = lx * r;
                  return (
                    <g key={`iso-${r}`}>
                      <line
                        x1={logX(x1)}
                        y1={logY(y1)}
                        x2={logX(x2)}
                        y2={logY(y2)}
                        stroke="var(--color-border-strong)"
                        strokeWidth="1"
                        strokeDasharray="5 4"
                      />
                      {ly >= yMin * 1.15 && lx >= xMin * 1.25 && (
                        <text
                          x={logX(lx)}
                          y={logY(ly) - 5}
                          fill="var(--color-ink-muted)"
                          fontSize="9.5"
                          fontFamily="IBM Plex Mono, monospace"
                          textAnchor="end"
                        >
                          {Math.round(r * 100)}% active
                        </text>
                      )}
                    </g>
                  );
                })}

                {/* Shift connectors when in GPU Backbone Only mode */}
                {scaleMode === 'backbone' &&
                  plottableModels.filter((m) => m.engramB > 0).map((m) => {
                    const isVis = filter === 'all' || m.tags.includes(filter);
                    const fam = FAMILIES[m.family];
                    return (
                      <line
                        key={`shift-${m.id}`}
                        x1={logX(m.totalB)}
                        y1={logY(m.activeB)}
                        x2={logX(m.backboneB)}
                        y2={logY(m.activeB)}
                        stroke={fam.ink}
                        strokeWidth="1.25"
                        strokeDasharray="3 2"
                        opacity={isVis ? 0.5 : 0.1}
                      />
                    );
                  })}

                {/* Hover Crosshair */}
                {hovered && (
                  <g pointerEvents="none">
                    <line
                      x1={hovered.x}
                      y1={pad.top}
                      x2={hovered.x}
                      y2={pad.top + plotH}
                      stroke="var(--color-focus)"
                      strokeWidth="1"
                      strokeOpacity="0.35"
                    />
                    <line
                      x1={pad.left}
                      y1={hovered.y}
                      x2={pad.left + plotW}
                      y2={hovered.y}
                      stroke="var(--color-focus)"
                      strokeWidth="1"
                      strokeOpacity="0.35"
                    />
                  </g>
                )}
              </g>

              {/* Plot Frame */}
              <rect
                x={pad.left}
                y={pad.top}
                width={plotW}
                height={plotH}
                fill="none"
                stroke="var(--color-border-strong)"
                strokeWidth="1"
              />

              {/* Axis Titles */}
              <text
                x={pad.left + plotW / 2}
                y={vbH - 12}
                fill="var(--color-ink)"
                fontSize="11.5"
                fontWeight="500"
                fontFamily="Plus Jakarta Sans, sans-serif"
                textAnchor="middle"
              >
                {scaleMode === 'total'
                  ? 'Total Parameters incl. Offloaded Memory (Log Scale)'
                  : 'GPU-Resident Backbone Parameters (Log Scale)'}
              </text>
              <text
                x="18"
                y={pad.top + plotH / 2}
                fill="var(--color-ink)"
                fontSize="11.5"
                fontWeight="500"
                fontFamily="Plus Jakarta Sans, sans-serif"
                textAnchor="middle"
                transform={`rotate(-90, 18, ${pad.top + plotH / 2})`}
              >
                Active Parameters / Token (Log Scale)
              </text>

              {/* Ghost marker for original Total position when shifted */}
              {scaleMode === 'backbone' &&
                plottableModels.filter((m) => m.engramB > 0).map((m) => {
                  const isVis = filter === 'all' || m.tags.includes(filter);
                  return (
                    <circle
                      key={`ghost-${m.id}`}
                      cx={logX(m.totalB)}
                      cy={logY(m.activeB)}
                      r="3.2"
                      fill="var(--color-surface)"
                      stroke={FAMILIES[m.family].ink}
                      strokeWidth="1.2"
                      opacity={isVis ? 0.55 : 0.12}
                      pointerEvents="none"
                    />
                  );
                })}

              {/* Model Nodes */}
              {plottableModels.map((m) => {
                const isVisible = filter === 'all' || m.tags.includes(filter);
                const fam = FAMILIES[m.family];
                const cx = logX(getModelXParam(m));
                const cy = logY(m.activeB);
                const isSelected = m.id === selectedModelId;
                const off = LABEL_OFFSETS[m.id] ?? { dx: 12, dy: 4, anchor: 'start' };

                return (
                  <g
                    key={m.id}
                    opacity={isVisible ? 1 : 0.16}
                    style={{ cursor: 'pointer', transition: 'opacity 180ms ease' }}
                    onMouseEnter={() => setHovered({ model: m, x: cx, y: cy })}
                    onClick={() => onSelectModel(m.id)}
                  >
                    {isSelected && isVisible && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r="18"
                        fill={fam.softBg}
                        stroke={fam.ink}
                        strokeWidth="1.2"
                        strokeOpacity="0.45"
                      />
                    )}
                    {m.engramB > 0 && (
                      <circle
                        cx={cx}
                        cy={cy}
                        r="12.5"
                        fill="none"
                        stroke={fam.ink}
                        strokeWidth="1.5"
                        strokeDasharray="3 2.5"
                      />
                    )}
                    {m.looped && (
                      <circle cx={cx} cy={cy} r="11.5" fill="none" stroke={fam.ink} strokeWidth="1.25" />
                    )}
                    <circle
                      cx={cx}
                      cy={cy}
                      r={isSelected ? 7.5 : 6}
                      fill={fam.ink}
                      stroke="var(--color-surface)"
                      strokeWidth="2"
                    />
                    {isVisible && (
                      <text
                        x={cx + off.dx}
                        y={cy + off.dy}
                        fill={isSelected ? 'var(--color-ink)' : 'var(--color-ink-secondary)'}
                        fontSize={isSelected ? 11.2 : 10.2}
                        fontWeight={isSelected ? 700 : 500}
                        fontFamily="Plus Jakarta Sans, sans-serif"
                        textAnchor={off.anchor}
                        stroke="var(--color-surface)"
                        strokeWidth="3.5"
                        paintOrder="stroke"
                      >
                        {m.shortName}
                      </text>
                    )}
                  </g>
                );
              })}
            </svg>

            {/* Interactive Hover Tooltip */}
            {hovered && (
              <div
                className="pointer-events-none absolute z-20 bg-surface border border-border-strong rounded-lg p-3 shadow-lg max-w-[240px]"
                style={{
                  left: hovered.x / vbW > 0.62 ? undefined : `${Math.min(72, (hovered.x / vbW) * 100 + 2)}%`,
                  right: hovered.x / vbW > 0.62 ? `${Math.min(72, (1 - hovered.x / vbW) * 100 + 2)}%` : undefined,
                  top: hovered.y / vbH > 0.65 ? undefined : `${Math.max(4, (hovered.y / vbH) * 100 + 2)}%`,
                  bottom: hovered.y / vbH > 0.65 ? `${Math.max(6, (1 - hovered.y / vbH) * 100 + 2)}%` : undefined,
                }}
              >
                <div className="text-xs text-ink-muted mb-0.5">{hovered.model.org}</div>
                <div className="font-serif text-sm font-semibold text-ink leading-tight">
                  {hovered.model.name}
                </div>
                <div className="grid grid-cols-2 gap-2 mt-2 pt-2 border-t border-border-hairline font-mono text-[11px] tabular-nums">
                  <div>
                    <span className="block text-[10px] text-ink-muted">Total</span>
                    <span className="font-medium text-ink">{hovered.model.totalDisplay}</span>
                  </div>
                  <div>
                    <span className="block text-[10px] text-ink-muted">Active</span>
                    <span className="font-medium" style={{ color: FAMILIES[hovered.model.family].ink }}>
                      {hovered.model.activeDisplay}
                    </span>
                  </div>
                </div>
                {hovered.model.engramB > 0 && (
                  <p className="text-[11px] text-ink-secondary mt-1.5">
                    DDR Offload: {hovered.model.engramB}B N-gram / Engram
                  </p>
                )}
                {hovered.model.looped && hovered.model.loopDesc && (
                  <p className="text-[11px] text-ink-secondary mt-1">{hovered.model.loopDesc}</p>
                )}
              </div>
            )}
          </div>
          ) : null}

          {figureOpen && (
            <figcaption className="mt-3 pt-3 border-t border-border-hairline text-xs text-ink-muted leading-relaxed">
              <em>Reading the plot:</em> Nodes lower and further right{' '}
              <GlossaryTrigger termKey="sparsity">activate fewer parameters</GlossaryTrigger> relative to total
              capacity. Toggle <strong className="font-medium text-ink-secondary">GPU Backbone Only</strong> to shift
              offloaded-memory models (DeepSeek-V4.1-Flash, Tencent Hy4 Flash, Qwen3.8-Flash-Next, Qwen4) to their true
              HBM-resident footprint.
            </figcaption>
          )}
        </figure>

        {/* Editorial Accession Inspector Sidebar */}
        <aside className="lg:col-span-4 bg-surface border border-border-hairline rounded-xl p-5 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div>
              <div className="flex items-center justify-between gap-2 text-xs text-ink-muted mb-1">
                <div className="flex items-center gap-2">
                  <span>{selectedModel.org}</span>
                  <span aria-hidden="true">·</span>
                  <span>{weightClassLabel}</span>
                </div>
                <CollapseButton id="map-inspector" label="model inspector" />
              </div>
              <h3 className="font-serif text-2xl font-medium text-ink tracking-tight leading-tight">
                {selectedModel.name}
              </h3>
              {inspectorOpen && (
                <>
                  <p className="text-sm text-ink-secondary leading-relaxed mt-2.5">
                    {selectedModel.summary}
                  </p>
                  <p className="text-xs text-ink font-medium leading-relaxed mt-2 bg-lapis-soft/50 border border-lapis/15 rounded-lg px-3 py-2">
                    {getModelOneLiner(selectedModel)}
                  </p>
                  <div className="flex flex-wrap gap-1.5 mt-2.5">
                    {getModelBadges(selectedModel).map((badge) => (
                      <span
                        key={badge.label}
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full border text-[10.5px] font-medium ${BADGE_TONES[badge.tone]}`}
                      >
                        {badge.term ? (
                          <GlossaryTrigger termKey={badge.term}>{badge.label}</GlossaryTrigger>
                        ) : (
                          badge.label
                        )}
                      </span>
                    ))}
                  </div>
                  {(() => {
                    const deriv = getModelDerivation(selectedModel);
                    if (!needsOriginCallout(deriv)) return null;
                    return (
                      <div className={`mt-2.5 rounded-lg border px-3 py-2 text-[11px] space-y-1 ${ORIGIN_BADGE_STYLES[deriv.kind]}`}>
                        <div className="font-semibold">
                          {ORIGIN_LABELS[deriv.kind]}
                          {deriv.baseModel ? ` — Base: ${deriv.baseModel}` : ''}
                          {deriv.baseMaker ? ` (${deriv.baseMaker})` : ''}
                        </div>
                        {deriv.note && <div className="opacity-90 leading-relaxed">{deriv.note}</div>}
                      </div>
                    );
                  })()}
                </>
              )}
            </div>

            {inspectorOpen && (
            <>
            {/* Key Ratio Strip */}
            <div className="grid grid-cols-3 gap-3 py-3 border-y border-border-hairline">
              <div>
                <div className="text-[11px] text-ink-muted">Total</div>
                <div className="font-mono text-sm font-semibold text-ink tabular-nums mt-0.5">
                  {selectedModel.totalB <= 0
                    ? 'API'
                    : selectedModel.totalB >= 1000
                    ? `${(selectedModel.totalB / 1000).toFixed(1)}T`
                    : `${selectedModel.totalB}B`}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-ink-muted inline-flex items-center gap-1">Active <Hint termKey="active-params" /></div>
                <div
                  className="font-mono text-sm font-semibold tabular-nums mt-0.5"
                  style={{ color: FAMILIES[selectedModel.family].ink }}
                >
                  {selectedModel.activeB <= 0 ? '—' : `${selectedModel.activeB}B`}
                </div>
              </div>
              <div>
                <div className="text-[11px] text-ink-muted inline-flex items-center gap-1">Ratio <Hint termKey="sparsity" /></div>
                <div className="font-mono text-sm font-semibold text-ink tabular-nums mt-0.5">
                  {selectedModel.totalB <= 0 ? '—' : `${selectedModel.sparsityPct}%`}
                </div>
              </div>
            </div>

            {/* Conceptual token-flow diagram */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-[11px] text-ink-muted">
                <span className="font-medium text-ink-secondary">How one token flows</span>
                <span>Lit cells = active path</span>
              </div>
              <ModelFlowDiagram model={selectedModel} variant="compact" />
            </div>

            {/* Accession Metadata Definition List */}
            <MoreDetail id="map-accession-meta" label="More detail: layer pattern, routing, KV & drafter">
            <dl className="divide-y divide-border-hairline text-xs">
              <div className="py-2 flex justify-between gap-3">
                <dt className="text-ink-muted shrink-0">Origin / lineage</dt>
                <dd className="text-ink text-right font-medium">
                  {ORIGIN_LABELS[getModelDerivation(selectedModel).kind]}
                  {getModelDerivation(selectedModel).baseModel
                    ? ` (${getModelDerivation(selectedModel).baseModel})`
                    : ''}
                </dd>
              </div>
              <div className="py-2 flex justify-between gap-3">
                <dt className="text-ink-muted shrink-0">Layer pattern</dt>
                <dd className="text-ink text-right font-medium">{selectedModel.layerPatternTitle}</dd>
              </div>
              <div className="py-2 flex justify-between gap-3">
                <dt className="text-ink-muted shrink-0 inline-flex items-center gap-1">MoE routing <Hint termKey="moe" /></dt>
                <dd className="font-mono text-ink text-right tabular-nums">
                  {selectedModel.totalB <= 0
                    ? 'Undisclosed'
                    : selectedModel.architectureType === 'dense'
                    ? 'Dense FFN'
                    : `${selectedModel.experts.total}E top-${selectedModel.experts.activeRouted}${selectedModel.experts.shared > 0 ? `+${selectedModel.experts.shared}S` : ''}${selectedModel.experts.latent ? ' · LatentMoE' : ''}`}
                </dd>
              </div>
              <div className="py-2 flex justify-between gap-3">
                <dt className="text-ink-muted shrink-0 inline-flex items-center gap-1">Memory offload <Hint termKey="engram" /></dt>
                <dd className="text-ink text-right">{selectedModel.extras.memory}</dd>
              </div>
              <div className="py-2 flex justify-between gap-3">
                <dt className="text-ink-muted shrink-0 inline-flex items-center gap-1">KV compression <Hint termKey="kv-cache" /></dt>
                <dd className="text-ink text-right">{selectedModel.extras.kv}</dd>
              </div>
              <div className="py-2 flex justify-between gap-3">
                <dt className="text-ink-muted shrink-0 inline-flex items-center gap-1">Drafter <Hint termKey="drafter" /></dt>
                <dd className="text-ink text-right">{selectedModel.extras.drafter}</dd>
              </div>
              <div className="py-2 flex justify-between gap-3">
                <dt className="text-ink-muted shrink-0 inline-flex items-center gap-1">Quant / opt. <Hint termKey="quants" /></dt>
                <dd className="text-ink text-right">{selectedModel.extras.quantOpt}</dd>
              </div>
            </dl>
            </MoreDetail>

            {/* Quick Quant Footprint & Realistic Local Use Case Readout */}
            {selectedMem ? (
              <div className="bg-surface-muted/70 rounded-lg p-3.5 space-y-2">
                <div className="flex items-center justify-between text-[11px] text-ink-muted">
                  <span>Est. memory ({quant.label})</span>
                  <span className="font-mono text-ink font-medium">
                    {selectedMem.fit === 'Multi-GPU' ? 'High-RAM / Multi-GPU' : selectedMem.fit}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-2 font-mono tabular-nums">
                  <span className="text-lg font-semibold text-ink">{selectedMem.totalVramGb} GB VRAM</span>
                  <span className="text-xs text-ink-secondary">
                    {selectedMem.engramRamGb > 0 ? `+ ${selectedMem.engramRamGb} GB DDR` : `${selectedMem.kvCacheGb} GB KV`}
                  </span>
                </div>
                <div className="text-[11px] text-ink-muted font-mono tabular-nums">
                  {hw.shortLabel} · {selectedMem.formula.engineLabel} · ~{selectedMem.estTokensPerSec ?? '—'} tok/s est.
                </div>
                <div className="pt-2 border-t border-border-hairline text-[11px] text-ink-secondary space-y-0.5">
                  <div>
                    Tier: <strong className="text-ink font-medium">{selectedMem.localUseCaseTier}</strong>
                  </div>
                  <div>
                    Engines:{' '}
                    <span className="inline-flex flex-wrap items-center gap-x-1.5 gap-y-0.5">
                      {selectedMem.suggestedEngines.map((engName, idx) => {
                        const target: AtlasLinkTarget = { tab: 'engines', q: engName };
                        return (
                          <React.Fragment key={engName}>
                            {idx > 0 && <span className="text-ink-muted">·</span>}
                            <a
                              href={buildAtlasHref(target)}
                              onClick={(e) => {
                                if (onNavigate && isPlainLeftClick(e)) {
                                  e.preventDefault();
                                  onNavigate(target);
                                }
                              }}
                              className="text-lapis font-medium hover:underline underline-offset-2"
                            >
                              {engName}
                            </a>
                          </React.Fragment>
                        );
                      })}
                    </span>
                  </div>
                  {selectedModel.localFit && selectedMem.fit === 'Multi-GPU' && (
                    <div className="text-good-ink pt-1">
                      Local-capable: runs on a single GPU + DDR RAM offload or unified memory (try IQ2/IQ3/MXFP4 or a higher-RAM rig).
                    </div>
                  )}
                </div>
              </div>
            ) : (
              <div className="bg-surface-muted/70 rounded-lg p-3.5 text-[11px] text-ink-secondary">
                API-only / closed-weight model — local VRAM and tok/s estimates are omitted because weight counts and architectures are undisclosed.
              </div>
            )}
            </>
            )}
          </div>

          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-1.5 text-[11px]">
              <a
                href={buildAtlasHref({ tab: 'catalog', q: selectedModel.name })}
                onClick={(e) => {
                  if (onNavigate && isPlainLeftClick(e)) {
                    e.preventDefault();
                    onNavigate({ tab: 'catalog', q: selectedModel.name });
                  }
                }}
                className="px-2 py-1 rounded-md border border-border-hairline bg-canvas text-ink-secondary hover:text-lapis hover:border-lapis/40 transition-colors"
              >
                Master View
              </a>
              <a
                href={buildAtlasHref({ tab: 'top', family: selectedModel.familyLabel })}
                onClick={(e) => {
                  if (onNavigate && isPlainLeftClick(e)) {
                    e.preventDefault();
                    onNavigate({ tab: 'top', family: selectedModel.familyLabel });
                  }
                }}
                className="px-2 py-1 rounded-md border border-border-hairline bg-canvas text-ink-secondary hover:text-lapis hover:border-lapis/40 transition-colors"
              >
                Top Lists ({selectedModel.familyLabel})
              </a>
              {resolveLineageForFamily(selectedModel.familyLabel) && (
                <a
                  href={buildAtlasHref({
                    tab: 'qwen',
                    lineage: resolveLineageForFamily(selectedModel.familyLabel)!,
                  })}
                  onClick={(e) => {
                    const lin = resolveLineageForFamily(selectedModel.familyLabel)!;
                    if (onNavigate && isPlainLeftClick(e)) {
                      e.preventDefault();
                      onNavigate({ tab: 'qwen', lineage: lin });
                    }
                  }}
                  className="px-2 py-1 rounded-md border border-border-hairline bg-canvas text-ink-secondary hover:text-lapis hover:border-lapis/40 transition-colors"
                >
                  Lineage
                </a>
              )}
              {extractBaseQueryToken(getModelDerivation(selectedModel).baseModel) && (
                <a
                  href={buildAtlasHref({
                    tab: 'catalog',
                    q: extractBaseQueryToken(getModelDerivation(selectedModel).baseModel)!,
                  })}
                  onClick={(e) => {
                    const tok = extractBaseQueryToken(getModelDerivation(selectedModel).baseModel)!;
                    if (onNavigate && isPlainLeftClick(e)) {
                      e.preventDefault();
                      onNavigate({ tab: 'catalog', q: tok });
                    }
                  }}
                  className="px-2 py-1 rounded-md border border-lapis/25 bg-lapis-soft text-lapis hover:border-lapis/60 transition-colors"
                >
                  Related Derivatives
                </a>
              )}
            </div>
            <a
              href={buildAtlasHref({ tab: 'compare', a: selectedModel.id })}
              onClick={(e) => {
                if (isPlainLeftClick(e)) {
                  e.preventDefault();
                  onCompareModel(selectedModel.id);
                }
              }}
              className="w-full py-2.5 px-4 rounded-lg bg-lapis text-white text-xs font-medium hover:bg-lapis-hover transition-colors flex items-center justify-center gap-2 whitespace-nowrap"
            >
              Compare with weight-class peer
              <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
            </a>
          </div>
        </aside>
      </div>
    </div>
  );
};
