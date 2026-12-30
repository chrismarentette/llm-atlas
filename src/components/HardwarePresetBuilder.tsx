import React, { useMemo, useState } from 'react';
import { Calculator, Cpu, Search } from 'lucide-react';
import { ACTIVE_ENGINES } from '../data/enginesAndHardware';
import {
  computeDdrBandwidthGbps,
  computeGpuConfigSpecs,
  DDR_CHANNEL_OPTIONS,
  DDR_SPEED_OPTIONS,
  GPU_SPEC_GROUPS,
  GPU_SPEC_TABLE,
  type GpuSpecEntry,
  type GpuSpecGroup,
} from '../data/hardwareSpecs';
import { CONTEXT_OPTIONS, QUANT_PRESETS } from '../data/moeAtlas';
import type { BackendTag, HardwarePreset, HardwareTarget, QuantId } from '../types/atlas';
import { formatContext, getHardwareTarget, getQuantPreset } from '../utils/quantMath';
import { matchFuzzyQuery, parseSearchQuery } from '../utils/fuzzySearch';
import { getEngineCompatibility, pickBestCompatibleEngine } from '../utils/compatibility';
import { Hint } from './ProgressiveDisclosure';

interface HardwarePresetFormProps {
  mode: 'snapshot' | 'custom' | 'edit';
  editingPreset?: HardwarePreset | null;
  initialGpuSpec?: GpuSpecEntry | null;
  customHardwareProfiles: HardwareTarget[];
  currentHardwareId: string;
  currentEngineId: string;
  currentQuantId: QuantId;
  currentContextLength: number;
  currentEnableSpeculative: boolean;
  currentEngineMultOverride?: number;
  currentHwUtilOverride?: number;
  onSave: (preset: Omit<HardwarePreset, 'id'>, editPresetId?: string) => void;
  onCancel: () => void;
}

const HOST_RAM_OPTIONS = [16, 32, 48, 64, 96, 128, 192, 256, 384, 512, 1024];

export const HardwarePresetForm: React.FC<HardwarePresetFormProps> = ({
  mode,
  editingPreset,
  initialGpuSpec,
  customHardwareProfiles,
  currentHardwareId,
  currentEngineId,
  currentQuantId,
  currentContextLength,
  currentEnableSpeculative,
  currentEngineMultOverride,
  currentHwUtilOverride,
  onSave,
  onCancel,
}) => {
  const existingTarget = editingPreset
    ? getHardwareTarget(editingPreset.hardwareId, customHardwareProfiles)
    : getHardwareTarget(currentHardwareId, customHardwareProfiles);

  const seedSpec = initialGpuSpec ?? null;

  const [presetName, setPresetName] = useState<string>(() => {
    if (mode === 'edit' && editingPreset) return editingPreset.name;
    if (seedSpec) return seedSpec.label;
    if (mode === 'snapshot') {
      const eng = ACTIVE_ENGINES.find((e) => e.id === currentEngineId);
      return `${existingTarget.shortLabel} · ${eng?.name ?? 'Engine'}`;
    }
    return '';
  });

  const [selectedSpecId, setSelectedSpecId] = useState<string>(seedSpec?.id ?? '');
  const [gpuCount, setGpuCount] = useState<number>(1);
  const [ddrSpeedId, setDdrSpeedId] = useState<string>('ddr5-5600');
  const [ddrChannels, setDdrChannels] = useState<number>(2);

  const [tier, setTier] = useState<HardwareTarget['tier']>(
    seedSpec?.tier ?? existingTarget.tier ?? 'consumer-gpu'
  );
  const [isUnified, setIsUnified] = useState<boolean>(
    seedSpec ? seedSpec.isUnified : mode === 'edit' ? existingTarget.isUnified : false
  );
  const [backend, setBackend] = useState<BackendTag>(
    seedSpec?.backend ?? existingTarget.backends[0] ?? 'cuda'
  );
  const [vramGb, setVramGb] = useState<number>(
    seedSpec ? seedSpec.usableVramGb : mode === 'edit' ? existingTarget.vramGb : 24
  );
  const [hostRamGb, setHostRamGb] = useState<number>(
    seedSpec ? seedSpec.defaultHostRamGb : mode === 'edit' ? existingTarget.hostRamGb : 64
  );
  const [bandwidthGbps, setBandwidthGbps] = useState<number>(
    seedSpec ? seedSpec.bandwidthGbps : mode === 'edit' ? existingTarget.bandwidthGbps : 1008
  );
  const [hostBandwidthGbps, setHostBandwidthGbps] = useState<number>(
    seedSpec
      ? seedSpec.isUnified
        ? seedSpec.bandwidthGbps
        : 67
      : mode === 'edit'
      ? existingTarget.hostBandwidthGbps
      : 67
  );
  const [baseUtilization, setBaseUtilization] = useState<number>(
    seedSpec ? seedSpec.baseUtilization : mode === 'edit' ? existingTarget.baseUtilization : 0.62
  );

  const [engineId, setEngineId] = useState<string>(
    seedSpec?.defaultEngineId ?? editingPreset?.engineId ?? currentEngineId
  );
  const [quantId, setQuantId] = useState<QuantId>(editingPreset?.quantId ?? currentQuantId);
  const [contextLength, setContextLength] = useState<number>(
    editingPreset?.contextLength ?? currentContextLength
  );
  const [enableSpeculative, setEnableSpeculative] = useState<boolean>(
    editingPreset?.enableSpeculative ?? currentEnableSpeculative
  );
  const [error, setError] = useState<string | null>(null);

  const selectedSpec = useMemo(
    () => GPU_SPEC_TABLE.find((s) => s.id === selectedSpecId) ?? null,
    [selectedSpecId]
  );

  const selectedDdr = useMemo(
    () => DDR_SPEED_OPTIONS.find((d) => d.id === ddrSpeedId) ?? DDR_SPEED_OPTIONS[3],
    [ddrSpeedId]
  );

  const ddrCalc = useMemo(
    () => computeDdrBandwidthGbps(selectedDdr.mts, ddrChannels),
    [selectedDdr.mts, ddrChannels]
  );

  const applyGpuSpec = (specId: string, nextCount = 1) => {
    setSelectedSpecId(specId);
    const spec = GPU_SPEC_TABLE.find((s) => s.id === specId);
    if (!spec) return;
    const count = spec.stackable ? nextCount : 1;
    setGpuCount(count);
    const computed = computeGpuConfigSpecs(spec, count);
    setTier(count > 1 && spec.tier === 'consumer-gpu' ? 'workstation' : spec.tier);
    setIsUnified(spec.isUnified);
    setBackend(spec.backend);
    setVramGb(computed.totalVramGb);
    setBandwidthGbps(computed.aggregateBandwidthGbps);
    setBaseUtilization(computed.adjustedUtil);
    if (spec.isUnified) {
      setHostRamGb(spec.vramGb);
      setHostBandwidthGbps(computed.aggregateBandwidthGbps);
    } else {
      setHostRamGb((prev) => (prev < 16 ? spec.defaultHostRamGb : spec.defaultHostRamGb));
      setHostBandwidthGbps(ddrCalc.effectiveGbps);
    }
    setEngineId(spec.defaultEngineId);
    if (!presetName.trim() || (selectedSpec && presetName.includes(selectedSpec.shortLabel))) {
      setPresetName(count > 1 ? `${count}× ${spec.shortLabel} (${computed.totalVramGb} GB)` : spec.label);
    }
    setError(null);
  };

  const applyDdrPreset = (nextSpeedId: string, nextChannels: number) => {
    setDdrSpeedId(nextSpeedId);
    setDdrChannels(nextChannels);
    const speed = DDR_SPEED_OPTIONS.find((d) => d.id === nextSpeedId) ?? DDR_SPEED_OPTIONS[3];
    const calc = computeDdrBandwidthGbps(speed.mts, nextChannels);
    if (!isUnified) {
      setHostBandwidthGbps(calc.effectiveGbps);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = presetName.trim();
    if (!cleanName) {
      setError('Enter a name for this hardware preset.');
      return;
    }

    if (mode === 'snapshot') {
      onSave({
        name: cleanName,
        hardwareId: currentHardwareId,
        customHardware: existingTarget.isCustom ? existingTarget : undefined,
        engineId: currentEngineId,
        quantId: currentQuantId,
        contextLength: currentContextLength,
        enableSpeculative: currentEnableSpeculative,
        hwUtilOverride: currentHwUtilOverride,
        engineMultOverride: currentEngineMultOverride,
      });
      return;
    }

    const safeVram = Math.max(4, Math.min(8192, Number(vramGb) || 24));
    const safeHostRam = isUnified
      ? Math.max(safeVram, Number(hostRamGb) || safeVram)
      : Math.max(8, Math.min(16384, Number(hostRamGb) || 64));
    const safeBw = Math.max(20, Math.min(100000, Number(bandwidthGbps) || 256));
    const safeHostBw = isUnified
      ? safeBw
      : Math.max(10, Math.min(5000, Number(hostBandwidthGbps) || 64));
    const safeUtil = Math.max(0.3, Math.min(0.9, Number(baseUtilization) || 0.6));

    const customId =
      mode === 'edit' && editingPreset?.customHardware
        ? editingPreset.customHardware.id
        : `custom-hw-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
    const shortLabel = cleanName.length > 20 ? `${cleanName.slice(0, 19)}…` : cleanName;

    const draftBackends: BackendTag[] =
      backend === 'strix-halo'
        ? ['strix-halo', 'rocm', 'vulkan', 'cpu']
        : backend === 'cuda'
        ? ['cuda', 'vulkan', 'cpu']
        : backend === 'rocm'
        ? ['rocm', 'vulkan', 'cpu']
        : backend === 'metal'
        ? ['metal', 'vulkan', 'cpu']
        : backend === 'sycl'
        ? ['sycl', 'vulkan', 'cpu']
        : [backend, 'cpu'];

    const tempRig: HardwareTarget = {
      id: customId,
      label: `${cleanName} (${safeVram} GB${isUnified ? ' Unified' : ''})`,
      shortLabel,
      tier: isUnified ? 'unified' : tier,
      vramGb: safeVram,
      hostRamGb: safeHostRam,
      isUnified,
      bandwidthGbps: safeBw,
      hostBandwidthGbps: safeHostBw,
      baseUtilization: safeUtil,
      backends: draftBackends,
      typicalUseCase: selectedSpec
        ? `${gpuCount > 1 ? `${gpuCount}× ` : ''}${selectedSpec.label} (${selectedSpec.memorySpec})${
            !isUnified ? ` + ${safeHostRam} GB ${selectedDdr.label}` : ''
          }.`
        : `Custom rig (${safeVram} GB${isUnified ? ' unified' : ` + ${safeHostRam} GB DDR`}, ${safeBw} GB/s).`,
      recommendedEngineIds: [],
      isCustom: true,
    };

    const chosenEngine = ACTIVE_ENGINES.find((eng) => eng.id === engineId);
    const compatibleBest = pickBestCompatibleEngine(tempRig);
    const recs =
      chosenEngine && getEngineCompatibility(chosenEngine, tempRig).status === 'compatible'
        ? Array.from(new Set([chosenEngine.id, compatibleBest.id, 'llama-cpp']))
        : Array.from(new Set([compatibleBest.id, 'llama-cpp']));

    const customRig: HardwareTarget = { ...tempRig, recommendedEngineIds: recs };

    onSave(
      {
        name: cleanName,
        hardwareId: customId,
        customHardware: customRig,
        engineId,
        quantId,
        contextLength,
        enableSpeculative,
      },
      mode === 'edit' ? editingPreset?.id : undefined
    );
  };

  const gpuScalingPreview =
    selectedSpec && gpuCount > 1 ? computeGpuConfigSpecs(selectedSpec, gpuCount) : null;

  return (
    <form
      onSubmit={handleSubmit}
      className="bg-canvas border border-border-hairline rounded-xl p-4 sm:p-5 space-y-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-border-hairline">
        <div>
          <div className="text-sm font-semibold text-ink">
            {mode === 'snapshot'
              ? 'Save current calculator setup as a preset'
              : mode === 'edit'
              ? `Edit preset: ${editingPreset?.name ?? ''}`
              : 'Build a hardware preset (pick a GPU/Mac or type specs)'}
          </div>
          <p className="text-[11px] text-ink-secondary mt-0.5 leading-relaxed">
            {mode === 'snapshot'
              ? 'Saves the hardware, engine, quant, context window, and speculative toggle currently selected below.'
              : 'Not sure of your exact numbers? Just choose your GPU or laptop below — we fill in published VRAM, memory bandwidth, and realistic efficiency automatically.'}
          </p>
        </div>
      </div>

      {/* Step 1: Guided GPU & DDR Speed Picker (for custom / edit modes) */}
      {mode !== 'snapshot' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5 bg-surface border border-border-hairline rounded-lg p-3.5">
          <div className="space-y-2">
            <label htmlFor="preset-gpu-lookup" className="text-[11px] font-medium text-ink flex items-center gap-1.5">
              <Cpu className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
              Quick-fill from known GPU / Mac / Mini-PC
            </label>
            <div className="flex gap-2">
              <select
                id="preset-gpu-lookup"
                value={selectedSpecId}
                onChange={(e) => applyGpuSpec(e.target.value, gpuCount)}
                className="flex-1 min-w-0 bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
              >
                <option value="">Choose hardware to auto-fill specs…</option>
                {GPU_SPEC_GROUPS.filter((g) => g.id !== 'all').map((group) => (
                  <optgroup key={group.id} label={group.label}>
                    {GPU_SPEC_TABLE.filter((s) => s.group === group.id).map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label} — {s.bandwidthGbps} GB/s
                      </option>
                    ))}
                  </optgroup>
                ))}
              </select>
              {selectedSpec?.stackable && (
                <select
                  aria-label="Number of GPUs"
                  value={gpuCount}
                  onChange={(e) => applyGpuSpec(selectedSpecId, Number(e.target.value))}
                  className="w-20 bg-canvas border border-border-hairline rounded-lg px-2 py-1.5 text-xs font-mono text-ink focus:border-lapis focus:outline-none"
                >
                  {[1, 2, 4, 8].map((n) => (
                    <option key={n} value={n}>
                      {n}× GPU
                    </option>
                  ))}
                </select>
              )}
            </div>
            <p className="text-[10.5px] text-ink-muted leading-snug">
              {selectedSpec ? (
                <>
                  <strong className="text-ink-secondary">{selectedSpec.memorySpec}</strong>
                  {selectedSpec.isUnified && ` · ~${selectedSpec.usableVramGb} GB OS-usable`}
                  {gpuScalingPreview &&
                    ` · ${selectedSpec.bandwidthGbps} × ${gpuCount} × ${gpuScalingPreview.scalingFactor} scaling = ${gpuScalingPreview.aggregateBandwidthGbps} GB/s`}
                  {selectedSpec.note ? ` · ${selectedSpec.note}` : ''}
                </>
              ) : (
                'Covers GeForce 30/40/50, Radeon/Arc, Apple M1–M4/Ultra, Strix Halo, DGX Spark & datacenter GPUs.'
              )}
            </p>
          </div>

          <div className="space-y-2">
            <label htmlFor="preset-ddr-speed" className="text-[11px] font-medium text-ink flex items-center gap-1.5">
              <Calculator className="w-3.5 h-3.5 text-ink-muted" aria-hidden="true" />
              System RAM (DDR) speed calculator
              <Hint termKey="memory-bandwidth" />
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <select
                id="preset-ddr-speed"
                disabled={isUnified}
                value={ddrSpeedId}
                onChange={(e) => applyDdrPreset(e.target.value, ddrChannels)}
                className="bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink disabled:opacity-50 focus:border-lapis focus:outline-none"
              >
                {DDR_SPEED_OPTIONS.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.label}
                  </option>
                ))}
              </select>
              <select
                aria-label="RAM channels"
                disabled={isUnified}
                value={ddrChannels}
                onChange={(e) => applyDdrPreset(ddrSpeedId, Number(e.target.value))}
                className="bg-canvas border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink disabled:opacity-50 focus:border-lapis focus:outline-none"
              >
                {DDR_CHANNEL_OPTIONS.map((c) => (
                  <option key={c.channels} value={c.channels}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <p className="text-[10.5px] font-mono text-ink-muted leading-snug">
              {isUnified
                ? 'Unified memory shares one pool — DDR speed is skipped.'
                : `${selectedDdr.mts} × 8 B × ${ddrChannels} ch ÷ 1000 = ${ddrCalc.peakGbps} GB/s peak (~${ddrCalc.effectiveGbps} GB/s real-world)`}
            </p>
          </div>
        </div>
      )}

      {/* Name + Snapshot summary or Class/Backend */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
        <div className="sm:col-span-2">
          <label htmlFor="preset-name" className="block text-[11px] text-ink-muted mb-1">
            Preset / Rig Name
          </label>
          <input
            id="preset-name"
            type="text"
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            placeholder={mode === 'custom' ? 'e.g., My RTX 4080 + 64 GB DDR5 PC' : 'e.g., Main Desk Rig'}
            className="w-full bg-surface border border-border-hairline rounded-lg px-3 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
          />
        </div>

        {mode === 'snapshot' ? (
          <div className="sm:col-span-2 flex items-end text-[11px] text-ink-muted pb-1.5">
            Captures: {existingTarget.shortLabel} · {ACTIVE_ENGINES.find((e) => e.id === currentEngineId)?.name ?? currentEngineId} ·{' '}
            {getQuantPreset(currentQuantId).label} · {formatContext(currentContextLength)} ·{' '}
            {currentEnableSpeculative ? 'spec on' : 'spec off'}
          </div>
        ) : (
          <>
            <div>
              <label htmlFor="custom-tier" className="block text-[11px] text-ink-muted mb-1">
                Class
              </label>
              <select
                id="custom-tier"
                value={tier}
                onChange={(e) => setTier(e.target.value as HardwareTarget['tier'])}
                className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
              >
                <option value="consumer-gpu">Consumer GPU</option>
                <option value="unified">Unified Memory</option>
                <option value="workstation">Workstation / Multi-GPU</option>
                <option value="datacenter">Datacenter</option>
              </select>
            </div>
            <div>
              <label htmlFor="custom-backend" className="block text-[11px] text-ink-muted mb-1">
                Primary Backend
              </label>
              <select
                id="custom-backend"
                value={backend}
                onChange={(e) => setBackend(e.target.value as BackendTag)}
                className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
              >
                <option value="cuda">CUDA (NVIDIA)</option>
                <option value="rocm">ROCm (AMD)</option>
                <option value="strix-halo">Strix Halo (AMD Unified)</option>
                <option value="metal">Apple Metal (Mac)</option>
                <option value="vulkan">Vulkan (cross-vendor)</option>
                <option value="sycl">SYCL / OneAPI (Intel)</option>
                <option value="cpu">CPU / DDR only</option>
              </select>
            </div>
          </>
        )}
      </div>

      {/* Fine-tune numbers */}
      {mode !== 'snapshot' && (
        <>
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3 pt-1">
            <div>
              <label
                htmlFor="custom-vram"
                className="block text-[11px] text-ink-muted mb-1"
                title={isUnified ? 'Memory the OS allows the GPU/NPU to use for models' : 'Total dedicated GPU video memory'}
              >
                {isUnified ? 'Usable GPU RAM (GB)' : 'VRAM (GB)'}
              </label>
              <input
                id="custom-vram"
                type="number"
                min={4}
                max={8192}
                value={vramGb}
                onChange={(e) => setVramGb(Number(e.target.value))}
                className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-lapis focus:outline-none tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="custom-ram" className="block text-[11px] text-ink-muted mb-1">
                Host RAM (GB)
              </label>
              <div className="flex gap-1">
                <input
                  id="custom-ram"
                  type="number"
                  min={8}
                  max={16384}
                  disabled={isUnified}
                  list="host-ram-datalist"
                  value={isUnified ? vramGb : hostRamGb}
                  onChange={(e) => setHostRamGb(Number(e.target.value))}
                  className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink disabled:opacity-50 focus:border-lapis focus:outline-none tabular-nums"
                />
                <datalist id="host-ram-datalist">
                  {HOST_RAM_OPTIONS.map((gb) => (
                    <option key={gb} value={gb} />
                  ))}
                </datalist>
              </div>
            </div>
            <div>
              <label htmlFor="custom-bw" className="flex items-center gap-1 text-[11px] text-ink-muted mb-1">
                Peak BW (GB/s)
                <Hint termKey="memory-bandwidth" />
              </label>
              <input
                id="custom-bw"
                type="number"
                min={20}
                max={100000}
                value={bandwidthGbps}
                onChange={(e) => setBandwidthGbps(Number(e.target.value))}
                className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-lapis focus:outline-none tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="custom-host-bw" className="flex items-center gap-1 text-[11px] text-ink-muted mb-1">
                DDR BW (GB/s)
                <Hint termKey="memory-bandwidth" />
              </label>
              <input
                id="custom-host-bw"
                type="number"
                min={10}
                max={5000}
                disabled={isUnified}
                value={isUnified ? bandwidthGbps : hostBandwidthGbps}
                onChange={(e) => setHostBandwidthGbps(Number(e.target.value))}
                className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink disabled:opacity-50 focus:border-lapis focus:outline-none tabular-nums"
              />
            </div>
            <div>
              <label htmlFor="custom-util" className="flex items-center gap-1 text-[11px] text-ink-muted mb-1">
                Base Util
                <Hint termKey="base-utilization" />
              </label>
              <input
                id="custom-util"
                type="number"
                min={0.3}
                max={0.9}
                step={0.01}
                value={baseUtilization}
                onChange={(e) => setBaseUtilization(Number(e.target.value))}
                className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-lapis focus:outline-none tabular-nums"
              />
            </div>
            <div className="flex items-end pb-1.5">
              <label
                className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer select-none"
                title="Check this for Macs, AMD Strix Halo, or DGX Spark where GPU and CPU share one RAM pool"
              >
                <input
                  type="checkbox"
                  checked={isUnified}
                  onChange={(e) => setIsUnified(e.target.checked)}
                  className="accent-lapis"
                />
                Unified RAM
              </label>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-3 pt-2 border-t border-border-hairline/70">
            <div>
              <label htmlFor="preset-engine" className="block text-[11px] text-ink-muted mb-1">
                Default Engine
              </label>
              <select
                id="preset-engine"
                value={engineId}
                onChange={(e) => setEngineId(e.target.value)}
                className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs text-ink focus:border-lapis focus:outline-none"
              >
                {ACTIVE_ENGINES.map((eng) => (
                  <option key={eng.id} value={eng.id}>
                    {eng.name}
                  </option>
                ))}
              </select>
              {(() => {
                const chosenEng = ACTIVE_ENGINES.find((e) => e.id === engineId);
                if (!chosenEng) return null;
                const probeRig: HardwareTarget = {
                  id: 'probe',
                  label: presetName || 'This rig',
                  shortLabel: presetName || 'this rig',
                  tier,
                  vramGb,
                  hostRamGb,
                  isUnified,
                  bandwidthGbps,
                  hostBandwidthGbps,
                  baseUtilization,
                  backends:
                    backend === 'strix-halo'
                      ? ['strix-halo', 'rocm', 'vulkan', 'cpu']
                      : [backend, 'cpu'],
                  typicalUseCase: '',
                  recommendedEngineIds: [],
                };
                const compat = getEngineCompatibility(chosenEng, probeRig);
                if (compat.status === 'compatible') return null;
                const best = pickBestCompatibleEngine(probeRig);
                return (
                  <div className="mt-1 text-[10.5px] text-warn-ink leading-snug">
                    {compat.label}: {compat.reason}{' '}
                    <button
                      type="button"
                      onClick={() => setEngineId(best.id)}
                      className="text-lapis font-medium hover:underline cursor-pointer"
                    >
                      Use {best.name}
                    </button>
                  </div>
                );
              })()}
            </div>
            <div>
              <label htmlFor="preset-quant" className="block text-[11px] text-ink-muted mb-1">
                Default Quant
              </label>
              <select
                id="preset-quant"
                value={quantId}
                onChange={(e) => setQuantId(e.target.value as QuantId)}
                className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-lapis focus:outline-none"
              >
                {QUANT_PRESETS.map((q) => (
                  <option key={q.id} value={q.id}>
                    {q.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label htmlFor="preset-context" className="block text-[11px] text-ink-muted mb-1">
                Default Context
              </label>
              <select
                id="preset-context"
                value={contextLength}
                onChange={(e) => setContextLength(Number(e.target.value))}
                className="w-full bg-surface border border-border-hairline rounded-lg px-2.5 py-1.5 text-xs font-mono text-ink focus:border-lapis focus:outline-none"
              >
                {CONTEXT_OPTIONS.map((c) => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="flex items-end pb-1.5">
              <label className="inline-flex items-center gap-1.5 text-xs text-ink-secondary cursor-pointer select-none">
                <input
                  type="checkbox"
                  checked={enableSpeculative}
                  onChange={(e) => setEnableSpeculative(e.target.checked)}
                  className="accent-lapis"
                />
                Speculative decoding on
              </label>
            </div>
          </div>
        </>
      )}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="text-[11px] text-warn-ink">{error ?? ''}</div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="px-3 py-1.5 text-xs text-ink-secondary hover:text-ink cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="submit"
            className="px-3.5 py-1.5 rounded-lg bg-lapis text-white text-xs font-medium hover:bg-lapis-hover transition-colors cursor-pointer"
          >
            {mode === 'edit' ? 'Save changes' : 'Save preset locally'}
          </button>
        </div>
      </div>
    </form>
  );
};

interface HardwareSpecLookupTableProps {
  onPickSpec: (spec: GpuSpecEntry) => void;
}

export const HardwareSpecLookupTable: React.FC<HardwareSpecLookupTableProps> = ({ onPickSpec }) => {
  const [group, setGroup] = useState<GpuSpecGroup | 'all'>('all');
  const [query, setQuery] = useState<string>('');

  const parsed = useMemo(() => parseSearchQuery(query), [query]);
  const hasQuery = parsed.includes.length > 0 || parsed.excludes.length > 0;

  const rows = useMemo(() => {
    const out: GpuSpecEntry[] = [];
    for (const s of GPU_SPEC_TABLE) {
      if (group !== 'all' && s.group !== group) continue;
      if (hasQuery) {
        const res = matchFuzzyQuery(parsed, {
          primary: `${s.label} ${s.shortLabel}`,
          text: `${s.memorySpec} ${s.backend} ${s.group} ${s.tier} ${s.vramGb}gb ${s.isUnified ? 'unified ram laptop mac' : 'discrete vram'} ${s.note ?? ''}`,
        });
        if (!res.matched) continue;
      }
      out.push(s);
    }
    return out;
  }, [group, hasQuery, parsed]);

  return (
    <div className="bg-canvas border border-border-hairline rounded-xl overflow-hidden">
      <div className="p-3.5 sm:p-4 border-b border-border-hairline space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <div className="text-xs font-semibold text-ink">Hardware Spec Reference Table ({rows.length} entries)</div>
            <p className="text-[11px] text-ink-muted mt-0.5">
              Published peak memory bandwidth &amp; typical single-stream efficiency. Click <strong className="text-ink-secondary">Use specs</strong> to pre-fill the preset builder.
            </p>
          </div>
          <div className="relative w-full sm:w-56">
            <Search className="w-3.5 h-3.5 text-ink-muted absolute left-2.5 top-1/2 -translate-y-1/2" aria-hidden="true" />
            <input
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search e.g. 3090, m4, strix…"
              aria-label="Filter hardware spec lookup table"
              className="w-full bg-surface border border-border-hairline rounded-lg pl-8 pr-2.5 py-1.5 text-xs text-ink placeholder:text-ink-muted focus:border-lapis focus:outline-none"
            />
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {GPU_SPEC_GROUPS.map((g) => (
            <button
              key={g.id}
              type="button"
              onClick={() => setGroup(g.id)}
              className={`px-2.5 py-1 rounded-md text-[11px] font-medium cursor-pointer transition-colors ${
                group === g.id
                  ? 'bg-ink text-ink-contrast'
                  : 'bg-surface border border-border-hairline text-ink-secondary hover:text-ink'
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
      </div>

      <div className="overflow-x-auto max-h-80 overflow-y-auto">
        <table className="w-full text-left border-collapse min-w-[700px] text-xs">
          <thead className="sticky top-0 bg-surface border-b border-border-hairline text-[10.5px] font-medium text-ink-muted z-10">
            <tr>
              <th className="py-2 px-3.5">Hardware</th>
              <th className="py-2 px-2.5">Memory / Bus</th>
              <th className="py-2 px-2.5 text-right">Usable / Total</th>
              <th className="py-2 px-2.5 text-right">Peak BW</th>
              <th className="py-2 px-2.5 text-right">Est. Util</th>
              <th className="py-2 px-2.5">Backend</th>
              <th className="py-2 px-3.5 text-right">Action</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border-hairline">
            {rows.map((s) => (
              <tr key={s.id} className="hover:bg-surface/80 transition-colors">
                <td className="py-2 px-3.5">
                  <div className="font-medium text-ink">{s.label}</div>
                  {s.note && <div className="text-[10.5px] text-ink-muted">{s.note}</div>}
                </td>
                <td className="py-2 px-2.5 font-mono text-[11px] text-ink-secondary whitespace-nowrap">
                  {s.memorySpec}
                </td>
                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-ink whitespace-nowrap">
                  {s.isUnified ? `${s.usableVramGb} / ${s.vramGb} GB` : `${s.vramGb} GB VRAM`}
                </td>
                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-ink font-medium whitespace-nowrap">
                  {s.bandwidthGbps.toLocaleString()} GB/s
                </td>
                <td className="py-2 px-2.5 text-right font-mono tabular-nums text-ink-secondary whitespace-nowrap">
                  {Math.round(s.baseUtilization * 100)}%
                </td>
                <td className="py-2 px-2.5 font-mono text-[11px] text-ink-muted uppercase whitespace-nowrap">
                  {s.backend}
                </td>
                <td className="py-2 px-3.5 text-right whitespace-nowrap">
                  <button
                    type="button"
                    onClick={() => onPickSpec(s)}
                    className="text-[11px] font-medium text-lapis hover:underline cursor-pointer"
                  >
                    Use specs →
                  </button>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={7} className="py-6 text-center text-xs text-ink-muted">
                  No matching hardware found. Try clearing the search or picking All Hardware.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Compact DDR bandwidth formula strip */}
      <div className="px-3.5 py-2.5 border-t border-border-hairline bg-surface/60 text-[10.5px] text-ink-secondary flex flex-wrap items-center justify-between gap-2">
        <span>
          <strong className="text-ink">RAM Bandwidth Formula:</strong>{' '}
          <code className="font-mono text-ink">MT/s × 8 bytes × channels ÷ 1000</code> (real-world offload ≈ 75% of peak)
        </span>
        <span className="font-mono text-ink-muted">
          2ch DDR5-5600: 89.6 → ~67 GB/s · 4ch DDR5-4800: 153.6 → ~115 GB/s
        </span>
      </div>
    </div>
  );
};
