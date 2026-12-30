import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Info, RefreshCw, Search, X } from 'lucide-react';
import { CompareView } from './components/CompareView';
import { CuratedListDrawer } from './components/CuratedListDrawer';
import { EnginesAndHardware } from './components/EnginesAndHardware';
import { LiveTopLists } from './components/LiveTopLists';
import { LineagesView } from './components/LineagesView';
import { MasterCatalogView } from './components/MasterCatalogView';
import { QuickJumpPalette } from './components/QuickJumpPalette';
import { SimilarityMatrix } from './components/SimilarityMatrix';
import { SparsityMap } from './components/SparsityMap';
import { ThemeToggle } from './components/ThemeToggle';
import { TabIcon } from './components/AtlasIcons';
import {
  ExpertToggle,
  ProgressiveProvider,
  StartHereButton,
} from './components/ProgressiveDisclosure';
import { DIFF_PRESETS, FAMILIES, MODELS, WEIGHT_CLASSES } from './data/moeAtlas';
import { STARTER_HARDWARE_PRESETS } from './data/hardwareSpecs';
import veracityMeta from '../data/veracity.json';
import { IS_STATIC_BUILD } from './utils/runtime';
import {
  buildAtlasHref,
  isPlainLeftClick,
  parseAtlasHash,
  type AtlasLinkTarget,
  type LineageFamilyId,
} from './utils/atlasLinks';
import type {
  AtlasTab,
  CuratedModel,
  DiffPreset,
  FamilyKey,
  HardwareId,
  HardwarePreset,
  HardwareTarget,
  KvQuantId,
  LiveCatalogPayload,
  QuantId,
  UnifiedModelRow,
} from './types/atlas';

const NAV_ITEMS: Array<{ id: AtlasTab; label: string }> = [
  { id: 'catalog', label: 'Master View' },
  { id: 'map', label: 'Architecture Map' },
  { id: 'compare', label: 'Compare' },
  { id: 'matrix', label: 'Matrix' },
  { id: 'qwen', label: 'Lineages' },
  { id: 'top', label: 'Top Lists' },
  { id: 'engines', label: 'Engines' },
];

const PREFS_KEY = 'moe-atlas-prefs-v1';

function formatUtcStamp(iso?: string | null): string {
  if (!iso) return 'not recorded';
  const d = new Date(iso);
  if (!Number.isFinite(d.getTime())) return 'not recorded';
  return `${d.toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

function formatRelativeAge(iso?: string | null): string | null {
  if (!iso) return null;
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return null;
  const diffSec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (diffSec < 60) return 'just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 48) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 14) return `${diffDay}d ago`;
  const diffWk = Math.floor(diffDay / 7);
  if (diffWk < 9) return `${diffWk}w ago`;
  const diffMo = Math.floor(diffDay / 30);
  return `${diffMo}mo ago`;
}
const PRESETS_KEY = 'moe-atlas-diff-presets-v1';
const HW_PRESETS_KEY = 'moe-atlas-hw-presets-v1';
const CURATED_MODELS_KEY = 'moe-atlas-curated-models-v1';

interface SavedPrefs {
  quantId: QuantId;
  kvQuantId: KvQuantId;
  contextLength: number;
  hardwareId: HardwareId;
  engineId: string;
  enableSpeculative: boolean;
  customEngineMultipliers: Record<string, number>;
  customHwUtil: Record<string, number>;
  activeHardwarePresetId: string | null;
}

const DEFAULT_PREFS: SavedPrefs = {
  quantId: 'mxfp4',
  kvQuantId: 'q8_0',
  contextLength: 32768,
  hardwareId: 'rtx24',
  engineId: 'llama-cpp',
  enableSpeculative: true,
  customEngineMultipliers: {},
  customHwUtil: {},
  activeHardwarePresetId: null,
};

function loadPrefs(): SavedPrefs {
  try {
    const raw = localStorage.getItem(PREFS_KEY);
    if (!raw) return DEFAULT_PREFS;
    const parsed = JSON.parse(raw) as Partial<SavedPrefs>;
    const validKv: KvQuantId[] = ['fp16', 'fp8', 'q8_0', 'q4_0'];
    return {
      quantId: parsed.quantId ?? DEFAULT_PREFS.quantId,
      kvQuantId: parsed.kvQuantId && validKv.includes(parsed.kvQuantId)
        ? parsed.kvQuantId
        : DEFAULT_PREFS.kvQuantId,
      contextLength: typeof parsed.contextLength === 'number' ? parsed.contextLength : DEFAULT_PREFS.contextLength,
      hardwareId: parsed.hardwareId ?? DEFAULT_PREFS.hardwareId,
      engineId: typeof parsed.engineId === 'string' ? parsed.engineId : DEFAULT_PREFS.engineId,
      enableSpeculative:
        typeof parsed.enableSpeculative === 'boolean'
          ? parsed.enableSpeculative
          : DEFAULT_PREFS.enableSpeculative,
      customEngineMultipliers:
        parsed.customEngineMultipliers && typeof parsed.customEngineMultipliers === 'object'
          ? parsed.customEngineMultipliers
          : {},
      customHwUtil:
        parsed.customHwUtil && typeof parsed.customHwUtil === 'object' ? parsed.customHwUtil : {},
      activeHardwarePresetId:
        typeof parsed.activeHardwarePresetId === 'string' ? parsed.activeHardwarePresetId : null,
    };
  } catch {
    return DEFAULT_PREFS;
  }
}

function loadHardwarePresets(): HardwarePreset[] {
  try {
    const raw = localStorage.getItem(HW_PRESETS_KEY);
    // Seed common starter presets only on first visit (preserve intentional [] when user deletes all).
    if (raw === null) return STARTER_HARDWARE_PRESETS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return STARTER_HARDWARE_PRESETS;
    return parsed.filter((item): item is HardwarePreset => {
      if (!item || typeof item !== 'object') return false;
      const p = item as Partial<HardwarePreset>;
      return (
        typeof p.id === 'string' &&
        p.id.trim().length > 0 &&
        typeof p.name === 'string' &&
        p.name.trim().length > 0 &&
        typeof p.hardwareId === 'string' &&
        typeof p.engineId === 'string' &&
        typeof p.quantId === 'string' &&
        typeof p.contextLength === 'number'
      );
    });
  } catch {
    return STARTER_HARDWARE_PRESETS;
  }
}

function loadCuratedModels(): CuratedModel[] {
  try {
    const raw = localStorage.getItem(CURATED_MODELS_KEY);
    // Preserve intentional empty array [] when user clears all defaults
    if (raw === null) return MODELS;
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return MODELS;
    return parsed.filter((item): item is CuratedModel => {
      if (!item || typeof item !== 'object') return false;
      const m = item as Partial<CuratedModel>;
      return (
        typeof m.id === 'string' &&
        m.id.trim().length > 0 &&
        typeof m.name === 'string' &&
        m.name.trim().length > 0 &&
        typeof m.tech === 'object' &&
        m.tech !== null
      );
    });
  } catch {
    return MODELS;
  }
}

function loadPresets(validIds: Set<string>): DiffPreset[] {
  try {
    const raw = localStorage.getItem(PRESETS_KEY);
    // Only seed defaults when nothing has been saved yet (preserve intentional empty array [])
    if (raw === null) return DIFF_PRESETS.filter((p) => validIds.has(p.pair[0]) && validIds.has(p.pair[1]));
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DIFF_PRESETS;
    return parsed.filter((item): item is DiffPreset => {
      if (!item || typeof item !== 'object') return false;
      const p = item as Partial<DiffPreset>;
      return (
        typeof p.id === 'string' &&
        p.id.trim().length > 0 &&
        typeof p.label === 'string' &&
        p.label.trim().length > 0 &&
        Array.isArray(p.pair) &&
        p.pair.length === 2 &&
        typeof p.pair[0] === 'string' &&
        typeof p.pair[1] === 'string' &&
        validIds.has(p.pair[0]) &&
        validIds.has(p.pair[1])
      );
    });
  } catch {
    return DIFF_PRESETS;
  }
}

function getPeerForModel(modelId: string, list: CuratedModel[]): string {
  const target = list.find((m) => m.id === modelId);
  if (!target) return list[0]?.id ?? '';
  const wc = WEIGHT_CLASSES.find((w) => w.id === target.weightClass);
  if (wc) {
    if (wc.featuredPair[0] === modelId && list.some((m) => m.id === wc.featuredPair[1])) {
      return wc.featuredPair[1];
    }
    if (wc.featuredPair[1] === modelId && list.some((m) => m.id === wc.featuredPair[0])) {
      return wc.featuredPair[0];
    }
  }
  const sameClass = list.find((m) => m.id !== modelId && m.weightClass === target.weightClass);
  return sameClass?.id ?? list.find((m) => m.id !== modelId)?.id ?? modelId;
}

function mapFamilyToKey(familyLabel: string): FamilyKey {
  const f = familyLabel.toLowerCase();
  if (f.includes('qwen')) return 'qwen';
  if (f.includes('deepseek')) return 'deepseek';
  if (f.includes('mistral')) return 'mistral';
  if (f.includes('tencent') || f.includes('hunyuan') || f.includes('hy4')) return 'tencent';
  if (f.includes('inkling')) return 'inkling';
  return 'amber';
}

export default function App() {
  const initialPrefs = loadPrefs();
  const initialHash = useMemo(
    () => (typeof window !== 'undefined' ? parseAtlasHash(window.location.hash) : null),
    []
  );
  const [curatedModels, setCuratedModels] = useState<CuratedModel[]>(loadCuratedModels);
  const [isCuratedDrawerOpen, setIsCuratedDrawerOpen] = useState<boolean>(false);
  const [isQuickJumpOpen, setIsQuickJumpOpen] = useState<boolean>(false);
  const [activeTab, setActiveTab] = useState<AtlasTab>(() => initialHash?.tab ?? 'catalog');
  const [lineageFamily, setLineageFamily] = useState<LineageFamilyId>(() => initialHash?.lineage ?? 'qwen');
  const [navSeed, setNavSeed] = useState<{ nonce: number; target: AtlasLinkTarget | null }>({
    nonce: initialHash ? 1 : 0,
    target: initialHash,
  });
  const [selectedModelId, setSelectedModelId] = useState<string>(() => {
    const initial = loadCuratedModels();
    if (initialHash?.model && initial.some((m) => m.id === initialHash.model)) return initialHash.model;
    return initial.find((m) => m.id === 'deepseek-v41-flash')?.id ?? initial[0]?.id ?? '';
  });

  // Corrected default diff pairing: DeepSeek-V4.1-Flash vs Tencent Hy4 / Hy4.1 Flash
  const [modelAId, setModelAId] = useState<string>(() => {
    const initial = loadCuratedModels();
    if (initialHash?.a && initial.some((m) => m.id === initialHash.a)) return initialHash.a;
    return initial.find((m) => m.id === 'deepseek-v41-flash')?.id ?? initial[0]?.id ?? '';
  });
  const [modelBId, setModelBId] = useState<string>(() => {
    const initial = loadCuratedModels();
    if (initialHash?.b && initial.some((m) => m.id === initialHash.b)) return initialHash.b;
    return initial.find((m) => m.id === 'hy4-flash')?.id ?? initial[1]?.id ?? initial[0]?.id ?? '';
  });
  const [presets, setPresets] = useState<DiffPreset[]>(() => {
    const initial = loadCuratedModels();
    return loadPresets(new Set(initial.map((m) => m.id)));
  });

  // Shared quantization, hardware & engine workbench preferences
  const [quantId, setQuantId] = useState<QuantId>(initialPrefs.quantId);
  const [kvQuantId, setKvQuantId] = useState<KvQuantId>(initialPrefs.kvQuantId);
  const [contextLength, setContextLength] = useState<number>(initialPrefs.contextLength);
  const [hardwareId, setHardwareId] = useState<HardwareId>(initialPrefs.hardwareId);
  const [engineId, setEngineId] = useState<string>(initialPrefs.engineId);
  const [enableSpeculative, setEnableSpeculative] = useState<boolean>(initialPrefs.enableSpeculative);
  const [customEngineMultipliers, setCustomEngineMultipliers] = useState<Record<string, number>>(
    initialPrefs.customEngineMultipliers
  );
  const [customHwUtil, setCustomHwUtil] = useState<Record<string, number>>(initialPrefs.customHwUtil);
  const [hardwarePresets, setHardwarePresets] = useState<HardwarePreset[]>(loadHardwarePresets);
  const [activeHardwarePresetId, setActiveHardwarePresetId] = useState<string | null>(
    initialPrefs.activeHardwarePresetId
  );
  const [workspaceNotice, setWorkspaceNotice] = useState<{ kind: 'ok' | 'err'; text: string } | null>(null);

  const customHardwareProfiles = useMemo<HardwareTarget[]>(
    () =>
      hardwarePresets
        .map((p) => p.customHardware)
        .filter((h): h is HardwareTarget => Boolean(h)),
    [hardwarePresets]
  );

  // Live OpenRouter + Hugging Face catalog state
  const [liveData, setLiveData] = useState<LiveCatalogPayload | null>(null);
  const [isDataInfoOpen, setIsDataInfoOpen] = useState<boolean>(false);
  const dataInfoRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!isDataInfoOpen) return;
    const onDocClick = (e: MouseEvent) => {
      if (dataInfoRef.current && !dataInfoRef.current.contains(e.target as Node)) {
        setIsDataInfoOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsDataInfoOpen(false);
    };
    document.addEventListener('mousedown', onDocClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDocClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [isDataInfoOpen]);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [syncError, setSyncError] = useState<string | null>(null);

  const handleExportWorkspace = useCallback(() => {
    const payload = {
      app: 'inference-and-model-atlas',
      schemaVersion: 1,
      exportedAt: new Date().toISOString(),
      curatedModels,
      presets,
      hardwarePresets,
      prefs: {
        quantId,
        kvQuantId,
        contextLength,
        hardwareId,
        engineId,
        enableSpeculative,
        customEngineMultipliers,
        customHwUtil,
      },
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `inference-model-atlas-workspace-${new Date().toISOString().slice(0, 10)}.json`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
    setWorkspaceNotice({ kind: 'ok', text: 'Exported workspace JSON backup.' });
  }, [
    curatedModels,
    presets,
    hardwarePresets,
    quantId,
    kvQuantId,
    contextLength,
    hardwareId,
    engineId,
    enableSpeculative,
    customEngineMultipliers,
    customHwUtil,
  ]);

  const handleImportWorkspace = useCallback((file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      setWorkspaceNotice({ kind: 'err', text: 'Import file exceeds 2 MB limit.' });
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      try {
        const parsed = JSON.parse(String(reader.result ?? ''));
        if (!parsed || typeof parsed !== 'object' || parsed.app !== 'inference-and-model-atlas') {
          setWorkspaceNotice({ kind: 'err', text: 'Invalid workspace JSON file.' });
          return;
        }
        if (Array.isArray(parsed.curatedModels)) {
          const validModels = parsed.curatedModels
            .slice(0, 200)
            .filter((item: unknown): item is CuratedModel => {
              if (!item || typeof item !== 'object') return false;
              const m = item as Partial<CuratedModel>;
              return (
                typeof m.id === 'string' &&
                typeof m.name === 'string' &&
                m.tech !== null &&
                typeof m.tech === 'object'
              );
            });
          setCuratedModels(validModels);
          if (validModels.length > 0) setSelectedModelId(validModels[0].id);
        }
        if (Array.isArray(parsed.presets)) {
          const validPresets = parsed.presets
            .slice(0, 100)
            .filter((item: unknown): item is DiffPreset => {
              if (!item || typeof item !== 'object') return false;
              const p = item as Partial<DiffPreset>;
              return (
                typeof p.id === 'string' &&
                typeof p.label === 'string' &&
                Array.isArray(p.pair) &&
                p.pair.length === 2
              );
            });
          setPresets(validPresets);
        }
        if (Array.isArray(parsed.hardwarePresets)) {
          const validHw = parsed.hardwarePresets
            .slice(0, 50)
            .filter((item: unknown): item is HardwarePreset => {
              if (!item || typeof item !== 'object') return false;
              const h = item as Partial<HardwarePreset>;
              return (
                typeof h.id === 'string' &&
                typeof h.name === 'string' &&
                typeof h.hardwareId === 'string' &&
                typeof h.engineId === 'string'
              );
            });
          setHardwarePresets(validHw);
        }
        if (parsed.prefs && typeof parsed.prefs === 'object') {
          const pr = parsed.prefs as Partial<SavedPrefs>;
          if (pr.quantId) setQuantId(pr.quantId);
          if (pr.kvQuantId && ['fp16', 'fp8', 'q8_0', 'q4_0'].includes(pr.kvQuantId)) {
            setKvQuantId(pr.kvQuantId);
          }
          if (typeof pr.contextLength === 'number' && Number.isFinite(pr.contextLength)) {
            setContextLength(pr.contextLength);
          }
          if (typeof pr.hardwareId === 'string') setHardwareId(pr.hardwareId);
          if (typeof pr.engineId === 'string') setEngineId(pr.engineId);
          if (typeof pr.enableSpeculative === 'boolean') setEnableSpeculative(pr.enableSpeculative);
        }
        setWorkspaceNotice({ kind: 'ok', text: 'Imported workspace JSON successfully.' });
      } catch {
        setWorkspaceNotice({ kind: 'err', text: 'Could not parse JSON file.' });
      }
    };
    reader.readAsText(file);
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        PREFS_KEY,
        JSON.stringify({
          quantId,
          kvQuantId,
          contextLength,
          hardwareId,
          engineId,
          enableSpeculative,
          customEngineMultipliers,
          customHwUtil,
          activeHardwarePresetId,
        })
      );
    } catch {
      // ignore storage errors
    }
  }, [
    quantId,
    contextLength,
    hardwareId,
    engineId,
    enableSpeculative,
    customEngineMultipliers,
    customHwUtil,
    activeHardwarePresetId,
  ]);

  useEffect(() => {
    try {
      localStorage.setItem(HW_PRESETS_KEY, JSON.stringify(hardwarePresets));
    } catch {
      // ignore storage errors
    }
  }, [hardwarePresets]);

  const handleEngineMultiplierChange = useCallback((id: string, value: number) => {
    setCustomEngineMultipliers((prev) => ({ ...prev, [id]: value }));
  }, []);

  const handleHwUtilChange = useCallback((id: string, value: number) => {
    setCustomHwUtil((prev) => ({ ...prev, [id]: value }));
  }, []);

  const handleResetCalibration = useCallback(() => {
    setCustomEngineMultipliers({});
    setCustomHwUtil({});
  }, []);

  const handleApplyHardwarePreset = useCallback((preset: HardwarePreset) => {
    setHardwareId(preset.hardwareId);
    setEngineId(preset.engineId);
    setQuantId(preset.quantId);
    setContextLength(preset.contextLength);
    setEnableSpeculative(preset.enableSpeculative);
    if (typeof preset.hwUtilOverride === 'number') {
      setCustomHwUtil((prev) => ({ ...prev, [preset.hardwareId]: preset.hwUtilOverride! }));
    }
    if (typeof preset.engineMultOverride === 'number') {
      setCustomEngineMultipliers((prev) => ({ ...prev, [preset.engineId]: preset.engineMultOverride! }));
    }
    setActiveHardwarePresetId(preset.id);
  }, []);

  const handleSaveHardwarePreset = useCallback((preset: Omit<HardwarePreset, 'id'>) => {
    const id = `hw-preset-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const nextHardwareId = preset.customHardware ? preset.customHardware.id : preset.hardwareId;
    const saved: HardwarePreset = { ...preset, id, hardwareId: nextHardwareId };
    setHardwarePresets((prev) => [...prev, saved]);
    setHardwareId(saved.hardwareId);
    setEngineId(saved.engineId);
    setQuantId(saved.quantId);
    setContextLength(saved.contextLength);
    setEnableSpeculative(saved.enableSpeculative);
    if (typeof saved.hwUtilOverride === 'number') {
      setCustomHwUtil((prev) => ({ ...prev, [saved.hardwareId]: saved.hwUtilOverride! }));
    }
    if (typeof saved.engineMultOverride === 'number') {
      setCustomEngineMultipliers((prev) => ({ ...prev, [saved.engineId]: saved.engineMultOverride! }));
    }
    setActiveHardwarePresetId(id);
  }, []);

  const handleUpdateHardwarePreset = useCallback(
    (presetId: string, updated: Omit<HardwarePreset, 'id'>) => {
      const nextHardwareId = updated.customHardware ? updated.customHardware.id : updated.hardwareId;
      const saved: HardwarePreset = { ...updated, id: presetId, hardwareId: nextHardwareId };
      setHardwarePresets((prev) => prev.map((p) => (p.id === presetId ? saved : p)));
      setHardwareId(saved.hardwareId);
      setEngineId(saved.engineId);
      setQuantId(saved.quantId);
      setContextLength(saved.contextLength);
      setEnableSpeculative(saved.enableSpeculative);
      if (typeof saved.hwUtilOverride === 'number') {
        setCustomHwUtil((prev) => ({ ...prev, [saved.hardwareId]: saved.hwUtilOverride! }));
      }
      if (typeof saved.engineMultOverride === 'number') {
        setCustomEngineMultipliers((prev) => ({ ...prev, [saved.engineId]: saved.engineMultOverride! }));
      }
      setActiveHardwarePresetId(presetId);
    },
    []
  );

  const handleRestoreDefaultHardwarePresets = useCallback(() => {
    setHardwarePresets(STARTER_HARDWARE_PRESETS);
    setActiveHardwarePresetId(null);
  }, []);

  const handleDeleteHardwarePreset = useCallback((presetId: string) => {
    setHardwarePresets((prev) => {
      const target = prev.find((p) => p.id === presetId);
      if (target?.customHardware) {
        setHardwareId((cur) => (cur === target.customHardware!.id ? 'rtx24' : cur));
      }
      return prev.filter((p) => p.id !== presetId);
    });
    setActiveHardwarePresetId((cur) => (cur === presetId ? null : cur));
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(CURATED_MODELS_KEY, JSON.stringify(curatedModels));
    } catch {
      // ignore storage errors
    }
  }, [curatedModels]);

  const isCuratedModified = useMemo(() => {
    if (curatedModels.length !== MODELS.length) return true;
    return curatedModels.some((m, i) => m.id !== MODELS[i]?.id || m.isUserAdded);
  }, [curatedModels]);

  const handleAddCuratedModel = useCallback((model: CuratedModel) => {
    setCuratedModels((prev) => [model, ...prev]);
    setSelectedModelId(model.id);
  }, []);

  const handleDeleteCuratedModel = useCallback((id: string) => {
    setCuratedModels((prev) => {
      const next = prev.filter((m) => m.id !== id);
      setSelectedModelId((cur) => (cur === id ? next[0]?.id ?? '' : cur));
      setModelAId((cur) => (cur === id ? next[0]?.id ?? '' : cur));
      setModelBId((cur) => (cur === id ? next[1]?.id ?? next[0]?.id ?? '' : cur));
      return next;
    });
    setPresets((prev) => prev.filter((p) => p.pair[0] !== id && p.pair[1] !== id));
  }, []);

  const handleClearCuratedModels = useCallback(() => {
    setCuratedModels([]);
    setSelectedModelId('');
    setModelAId('');
    setModelBId('');
    setPresets([]);
  }, []);

  const handleRestoreDefaultModels = useCallback(() => {
    setCuratedModels(MODELS);
    setSelectedModelId('deepseek-v41-flash');
    setModelAId('deepseek-v41-flash');
    setModelBId('hy4-flash');
    setPresets(DIFF_PRESETS);
  }, []);

  const handlePromoteLiveModel = useCallback((row: UnifiedModelRow) => {
    setCuratedModels((prev) => {
      if (row.curatedId && prev.some((m) => m.id === row.curatedId)) return prev;
      const slug = `live-${row.key.replace(/[^a-z0-9]/gi, '-').toLowerCase()}`;
      if (prev.some((m) => m.id === slug)) return prev;

      const hasWeights = row.totalB !== null && row.totalB > 0;
      const famKey = mapFamilyToKey(row.family);
      const isClosedApi = !hasWeights && row.originType === 'openrouter' && row.formats.length === 0;
      const totalB = hasWeights ? row.totalB! : 0;
      const activeB = hasWeights ? row.activeB ?? row.totalB! : 0;
      const isDense = hasWeights && !row.isMoE;
      const archType = isClosedApi ? 'other' : row.isMoE ? 'moe' : 'dense';

      const promoted: CuratedModel = {
        id: slug,
        name: row.displayName,
        shortName: row.displayName.length > 20 ? `${row.displayName.slice(0, 19)}…` : row.displayName,
        org: row.family,
        family: famKey,
        familyLabel: row.family || FAMILIES[famKey].name,
        weightClass: row.weightClass ?? (totalB > 560 ? 'frontier' : totalB > 190 ? 'heavy-engram' : totalB > 60 ? 'mid-flash' : 'compact'),
        totalB,
        backboneB: totalB,
        activeB,
        totalDisplay: hasWeights ? (totalB >= 1000 ? `${(totalB / 1000).toFixed(1)}T` : `${totalB}B`) : 'Undisclosed',
        activeDisplay: hasWeights ? `${activeB}B` : 'Undisclosed',
        sparsityPct: hasWeights && totalB > 0 ? Math.max(0, Math.round((1 - activeB / totalB) * 100)) : 0,
        engramB: row.engramB,
        looped: false,
        localFit: hasWeights && (row.isMoE ? totalB <= 750 : totalB <= 120),
        kvTier: row.kvTier,
        hasDrafter: false,
        matchKeywords: [row.displayName.toLowerCase()],
        summary: isClosedApi
          ? 'API-only / closed-weight model promoted from OpenRouter live catalog (weights undisclosed).'
          : `Promoted from live catalog (${row.formats.join(', ') || 'weights listed'}).`,
        experts: {
          total: isDense || !hasWeights ? 1 : 64,
          activeRouted: isDense || !hasWeights ? 1 : 4,
          shared: 0,
          latent: false,
        },
        layerPatternTitle: isClosedApi ? 'Undisclosed architecture' : row.isMoE ? 'Sparse MoE stack' : 'Dense transformer stack',
        layerBlocks: [
          {
            label: isClosedApi ? 'API-only' : row.isMoE ? 'MoE layers' : 'Dense layers',
            color: FAMILIES[famKey].ink,
            count: 1,
            note: hasWeights ? `${activeB}B active` : 'Undisclosed',
          },
        ],
        extras: {
          memory: isClosedApi ? 'API-only' : 'Local / GPU resident',
          kv: row.kvTier,
          drafter: 'Standard decode',
          quantOpt: row.formats.join(', ') || (isClosedApi ? 'API only' : 'GGUF'),
        },
        tags: isClosedApi ? ['closed'] : isDense ? ['dense'] : [],
        tech: {
          hybridLinear: row.kvTier === 'hybrid-linear' ? 2 : 0,
          sparseAttn: row.kvTier === 'mla' || row.kvTier === 'sparse-csa' ? 1 : 0,
          engram: row.engramB > 0 ? 2 : 0,
          latentMoe: 0,
          looped: 0,
          residual: 0,
          drafter: 0,
          muonFp4: row.formats.some((f) => /fp4|nvfp4|mxfp4/i.test(f)) ? 2 : 0,
        },
        techNotes: {},
        nativeFormat: row.formats[0] ?? (isClosedApi ? 'API only' : 'Safetensors'),
        openness: isClosedApi ? 'closed-api' : 'open-weight',
        access: row.access,
        license: row.licenseNote ?? undefined,
        provider: row.provider ?? row.family,
        hosting: row.hosting ?? undefined,
        modality: row.modality,
        contextLength: row.contextLength ?? undefined,
        provenance: {
          weights: row.provenance.weights,
          context: row.provenance.context,
          pricing: row.provenance.pricing,
          note: row.provenance.note ?? 'Promoted from live catalog row.',
        },
        architectureType: archType,
        isUserAdded: true,
      };
      setSelectedModelId(promoted.id);
      return [promoted, ...prev];
    });
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(PRESETS_KEY, JSON.stringify(presets));
    } catch {
      // ignore storage errors
    }
  }, [presets]);

  const handleAddPreset = useCallback((label: string, pair: [string, string], classTag?: string) => {
    const cleanLabel = label.trim();
    if (!cleanLabel) return;
    const id = `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    const first = curatedModels.find((m) => m.id === pair[0]);
    const second = curatedModels.find((m) => m.id === pair[1]);
    const sameRoleWeightClass = Boolean(first && second && first.weightClass === second.weightClass);
    setPresets((prev) => [
      ...prev,
      {
        id,
        label: cleanLabel,
        classTag: classTag?.trim() || undefined,
        pair,
        ...(sameRoleWeightClass && first
          ? {
              archetype: first.weightClass,
              reviewedAt: new Date().toISOString().slice(0, 10),
              reviewCadenceDays: 90,
              pairingIntent: 'same-role-weight-class' as const,
            }
          : {}),
      },
    ]);
  }, [curatedModels]);

  const handleDeletePreset = useCallback((presetId: string) => {
    setPresets((prev) => prev.filter((p) => p.id !== presetId));
  }, []);

  const handleResetPresets = useCallback(() => {
    const validIds = new Set(curatedModels.map((m) => m.id));
    setPresets(DIFF_PRESETS.filter((p) => validIds.has(p.pair[0]) && validIds.has(p.pair[1])));
  }, [curatedModels]);

  const syncLiveData = useCallback(async (forceRefresh = false) => {
    setIsSyncing(true);
    setSyncError(null);
    try {
      const endpoint = IS_STATIC_BUILD
        ? './live-catalog.json'
        : forceRefresh
        ? '/api/catalog/live?refresh=1'
        : '/api/catalog/live';
      const res = await fetch(endpoint, IS_STATIC_BUILD ? { cache: 'no-store' } : undefined);
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}`);
      }
      const payload = (await res.json()) as LiveCatalogPayload;
      setLiveData(payload);
      if (!payload.sources.openrouter.ok && !payload.sources.huggingface.ok) {
        setSyncError(
          IS_STATIC_BUILD
            ? 'Weekly snapshot has no live sources; showing curated atlas baseline.'
            : 'Public catalogs are temporarily unreachable. Showing curated atlas baseline.'
        );
      } else if (!payload.sources.openrouter.ok) {
        setSyncError(
          IS_STATIC_BUILD
            ? 'OpenRouter was unavailable in the latest weekly snapshot. Showing Hugging Face snapshot data plus curated baseline.'
            : 'OpenRouter catalog temporarily unreachable. Showing Hugging Face live data plus curated baseline.'
        );
      } else if (!payload.sources.huggingface.ok) {
        setSyncError(
          IS_STATIC_BUILD
            ? 'Hugging Face was unavailable in the latest weekly snapshot. Showing OpenRouter snapshot data plus curated baseline.'
            : 'Hugging Face catalog temporarily unreachable. Showing OpenRouter live data plus curated baseline.'
        );
      }
    } catch {
      setLiveData(null);
      setSyncError(
        IS_STATIC_BUILD
          ? 'Weekly live snapshot not available; showing curated atlas baseline. Run the local Node server for on-demand live sync.'
          : 'Could not refresh live OpenRouter and Hugging Face data. Showing curated baseline.'
      );
    } finally {
      setIsSyncing(false);
    }
  }, []);

  // Load the live catalog (or the baked weekly snapshot in the static edition) once on mount.
  useEffect(() => {
    void syncLiveData(false);
  }, [syncLiveData]);

  const applyNavTarget = useCallback(
    (target: AtlasLinkTarget, pushHistory: boolean) => {
      setActiveTab(target.tab);
      if (target.model) setSelectedModelId(target.model);
      if (target.a) setModelAId(target.a);
      if (target.b) setModelBId(target.b);
      if (target.lineage) setLineageFamily(target.lineage);
      if (target.engine) setEngineId(target.engine);
      setNavSeed((prev) => ({ nonce: prev.nonce + 1, target }));
      if (pushHistory && typeof window !== 'undefined') {
        const nextHash = buildAtlasHref(target);
        if (window.location.hash !== nextHash) {
          window.history.pushState(null, '', nextHash);
        }
      }
      window.scrollTo({ top: 0, behavior: 'smooth' });
    },
    []
  );

  const navigateTo = useCallback(
    (target: AtlasLinkTarget) => applyNavTarget(target, true),
    [applyNavTarget]
  );

  // Browser Back / Forward support for hash hyperlinks
  useEffect(() => {
    const onHashChange = () => {
      const parsed = parseAtlasHash(window.location.hash);
      if (parsed) applyNavTarget(parsed, false);
    };
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, [applyNavTarget]);

  // Global keyboard shortcut for Quick Jump palette (Cmd/Ctrl+K or `/` outside inputs)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName?.toLowerCase();
      const inField = tag === 'input' || tag === 'textarea' || tag === 'select';
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setIsQuickJumpOpen((open) => !open);
      } else if (!inField && !e.metaKey && !e.ctrlKey && !e.altKey && e.key === '/') {
        e.preventDefault();
        setIsQuickJumpOpen(true);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  const handleCompareModelWithPeer = (modelId: string) => {
    const peerId = getPeerForModel(modelId, curatedModels);
    navigateTo({ tab: 'compare', a: modelId, b: peerId });
  };

  const handleComparePair = (idA: string, idB: string) => {
    navigateTo({ tab: 'compare', a: idA, b: idB });
  };

  const chapterHeading: Record<AtlasTab, { kicker: string; title: string; subtitle: string }> = {
    catalog: {
      kicker: 'Chapter 00 · Unified Master View',
      title: 'Unified Local / Open / Closed Model Atlas',
      subtitle:
        'Facet curated baselines and live snapshot rows together by access (Local, Open, Closed), family, weight class, and modality — with field-level provenance and honest unknown/estimate markers.',
    },
    map: {
      kicker: `Chapter 01 · ${curatedModels.length} Curated Models · Open-Weight, Sparse, Dense & API`,
      title: 'Inference & Model Atlas',
      subtitle:
        'Customizable comparative map of sparse MoEs, dense transformers, hybrid linear/SSM designs, host-RAM offloaded tables, and looped depth — edit or replace the list locally anytime.',
    },
    compare: {
      kicker: 'Chapter 02 · Weight-Class Peer Comparisons',
      title: 'Side-by-Side Architecture Diff',
      subtitle:
        'Compare matched weight-class peers across open-weight, open-source, MoE, dense, and optional closed API reference entries with editable presets.',
    },
    matrix: {
      kicker: 'Chapter 03 · Convergence & Speculative Decoding',
      title: 'Architecture, Traits & Drafters Matrix',
      subtitle:
        'Compare model traits alongside a dedicated speculative decoding matrix covering MTP, DFlash2, DSpark, DFly2, EAGLE-3, engine readiness, and community spot-check notes.',
    },
    qwen: {
      kicker: 'Chapter 04 · Multi-Family Evolution',
      title: 'Model Family Lineages',
      subtitle:
        'Track architectural evolution across Qwen, DeepSeek, Mistral, GLM, and Kimi — from early dense/softmax baselines to hybrid linear attention, Engram offload, and looped depth.',
    },
    top: {
      kicker: 'Chapter 05 · Live Catalog & Deployment Math',
      title: 'OpenRouter & Hugging Face Top Lists',
      subtitle:
        'Live model rankings with exact HF config.json inspection, OpenRouter provider endpoints, KV-cache precision sizing, and one-click promotion into your curated atlas.',
    },
    engines: {
      kicker: 'Chapter 06 · Runtimes, Quant Quality & Hardware Index',
      title: 'Hardware Index & Inference Engines',
      subtitle:
        'Transparent decode and prefill/TTFT math, KV-cache quantization, quality retention notes, live runtime releases, and custom saved hardware rigs.',
    },
  };

  const currentIntro = chapterHeading[activeTab];

  return (
    <ProgressiveProvider>
    <div className="min-h-screen flex flex-col bg-canvas text-ink atlas-grid-subtle">
      {/* Slim Two-Row Editorial Top Bar (aligned to main max-w-7xl, zero right-edge overflow) */}
      <header className="sticky top-0 z-40 bg-canvas/95 backdrop-blur-sm border-b border-border-hairline">
        {/* Row 1: Brand + primary actions */}
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-12 flex items-center justify-between gap-3">
          <a
            href={buildAtlasHref({ tab: 'catalog' })}
            onClick={(e) => {
              if (isPlainLeftClick(e)) {
                e.preventDefault();
                navigateTo({ tab: 'catalog' });
              }
            }}
            className="font-serif text-base sm:text-lg font-semibold tracking-tight text-ink whitespace-nowrap shrink-0"
          >
            <span className="hidden sm:inline">Inference &amp; Model Atlas</span>
            <span className="sm:hidden">Atlas</span>
          </a>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => setIsQuickJumpOpen(true)}
              aria-label="Quick jump and search across atlas"
              title="Jump anywhere across views, models, lineages & engines (⌘K or /)"
              className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-border-hairline bg-surface hover:border-border-strong text-xs text-ink-secondary hover:text-ink transition-colors cursor-pointer shrink-0"
            >
              <Search className="w-3.5 h-3.5" aria-hidden="true" />
              <span className="hidden md:inline">Jump</span>
              <span className="hidden lg:inline font-mono text-[10px] text-ink-muted">⌘K</span>
            </button>
            <ThemeToggle />
            <div ref={dataInfoRef} className="relative flex items-center gap-1">
              {(() => {
                const ageStamp = liveData?.fetchedAt ?? veracityMeta.lastCheckedAt;
                const ageLabel = formatRelativeAge(ageStamp);
                return (
                  <button
                    type="button"
                    onClick={() => setIsDataInfoOpen((v) => !v)}
                    aria-expanded={isDataInfoOpen}
                    aria-label="Data freshness and sync info"
                    title={
                      IS_STATIC_BUILD
                        ? `Built-in snapshot · Specs last reviewed ${formatUtcStamp(veracityMeta.lastCheckedAt)}`
                        : `${liveData?.fetchedAt ? `Last synced ${formatUtcStamp(liveData.fetchedAt)}` : 'Using built-in baseline'} · Specs last reviewed ${formatUtcStamp(veracityMeta.lastCheckedAt)}`
                    }
                    className="inline-flex items-center gap-1 px-1.5 py-1 rounded-lg text-ink-muted hover:text-ink hover:bg-surface-muted transition-colors cursor-pointer shrink-0"
                  >
                    <Info className="w-3.5 h-3.5" aria-hidden="true" />
                    {ageLabel && (
                      <span className="hidden sm:inline text-[11px] font-mono tabular-nums whitespace-nowrap">
                        {ageLabel}
                      </span>
                    )}
                  </button>
                );
              })()}
              {isDataInfoOpen && (
                <div
                  role="dialog"
                  aria-label="Data freshness and sync details"
                  className="absolute right-0 top-full mt-2 w-72 max-w-[85vw] rounded-xl border border-border-strong bg-surface p-3.5 shadow-xl text-left text-[11px] leading-relaxed z-50 space-y-2.5"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="font-serif text-sm font-semibold text-ink">Data freshness</div>
                    <button
                      type="button"
                      onClick={() => setIsDataInfoOpen(false)}
                      aria-label="Close data freshness info"
                      className="text-ink-muted hover:text-ink cursor-pointer shrink-0"
                    >
                      <X className="w-3.5 h-3.5" aria-hidden="true" />
                    </button>
                  </div>
                  <div className="space-y-1.5 text-ink-secondary">
                    <div>
                      <strong className="text-ink font-semibold">
                        {IS_STATIC_BUILD ? 'Static snapshot:' : 'Live feed:'}
                      </strong>{' '}
                      {IS_STATIC_BUILD
                        ? 'This offline edition bundles a weekly snapshot of OpenRouter and Hugging Face lists.'
                        : liveData?.fetchedAt
                        ? `Last pulled from OpenRouter & Hugging Face ${formatRelativeAge(liveData.fetchedAt)} (${formatUtcStamp(liveData.fetchedAt)}).`
                        : 'Currently showing the built-in curated baseline. Click Sync Live Data to pull current model lists, prices, and downloads.'}
                    </div>
                    <div>
                      <strong className="text-ink font-semibold">Specs last reviewed:</strong>{' '}
                      {formatRelativeAge(veracityMeta.lastCheckedAt) && (
                        <span className="text-ink font-medium">{formatRelativeAge(veracityMeta.lastCheckedAt)} · </span>
                      )}
                      <span className="font-mono tabular-nums text-ink">
                        {formatUtcStamp(veracityMeta.lastCheckedAt)}
                      </span>{' '}
                      — when curated model facts, licenses, and comparisons were last checked against upstream sources.
                    </div>
                  </div>
                </div>
              )}
              <button
                type="button"
                onClick={() => {
                  if (!IS_STATIC_BUILD) {
                    void syncLiveData(true);
                  }
                  navigateTo({ tab: 'top' });
                }}
                disabled={isSyncing}
                title={
                  IS_STATIC_BUILD
                    ? 'View built-in model lists (live fetching requires the local server)'
                    : 'Pull current model lists, pricing, and downloads from OpenRouter and Hugging Face'
                }
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-ink text-ink-contrast text-xs font-medium hover:bg-ink-hover disabled:opacity-60 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${isSyncing ? 'animate-spin' : ''}`} aria-hidden="true" />
                <span>{IS_STATIC_BUILD ? 'Static Edition' : isSyncing ? 'Syncing…' : 'Sync Live Data'}</span>
              </button>
            </div>
          </div>
        </div>

        {/* Row 2: Unified navigation tabs + Help / Details toggle */}
        <div className="border-t border-border-hairline bg-surface/70">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-3">
            <nav
              className="flex items-center gap-4 lg:gap-5 text-xs sm:text-[13px] overflow-x-auto min-w-0 flex-1 py-2"
              aria-label="Primary navigation"
            >
              {NAV_ITEMS.map((item) => {
                const active = activeTab === item.id;
                return (
                  <a
                    key={item.id}
                    href={buildAtlasHref({ tab: item.id })}
                    onClick={(e) => {
                      if (isPlainLeftClick(e)) {
                        e.preventDefault();
                        navigateTo({ tab: item.id });
                      }
                    }}
                    aria-current={active ? 'page' : undefined}
                    className={`py-0.5 whitespace-nowrap shrink-0 transition-colors border-b-2 inline-flex items-center gap-1.5 ${
                      active
                        ? 'border-lapis text-ink font-semibold'
                        : 'border-transparent text-ink-secondary hover:text-ink font-medium'
                    }`}
                  >
                    <TabIcon tab={item.id} className={`w-3.5 h-3.5 shrink-0 ${active ? 'opacity-90' : 'opacity-65'}`} />
                    {item.label}
                  </a>
                );
              })}
            </nav>

            <div className="flex items-center gap-1.5 sm:gap-2 shrink-0 py-1.5">
              <StartHereButton onNavigate={(tab) => navigateTo({ tab })} />
              <span className="hidden lg:inline-flex">
                <ExpertToggle />
              </span>
              <span className="inline-flex lg:hidden">
                <ExpertToggle compact />
              </span>
            </div>
          </div>
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-7 sm:py-9 space-y-6">
        {workspaceNotice && (
          <div
            className={`px-4 py-2.5 rounded-lg border text-xs flex items-center justify-between gap-3 ${
              workspaceNotice.kind === 'ok'
                ? 'bg-good-bg border-good-border text-good-ink'
                : 'bg-bad-bg border-bad-border text-bad-ink'
            }`}
          >
            <span>{workspaceNotice.text}</span>
            <button
              type="button"
              onClick={() => setWorkspaceNotice(null)}
              className="text-xs underline cursor-pointer"
            >
              Dismiss
            </button>
          </div>
        )}
        {/* Editorial Chapter Header */}
        <div className="pb-5 border-b border-border-hairline flex flex-col lg:flex-row lg:items-end lg:justify-between gap-4">
          <div className="max-w-3xl">
            <div className="text-xs text-ink-muted mb-1.5">{currentIntro.kicker}</div>
            <h1 className="font-serif text-3xl sm:text-4xl font-medium text-ink tracking-tight leading-tight">
              {currentIntro.title}
            </h1>
            <p className="text-sm sm:text-[15px] text-ink-secondary leading-relaxed mt-2">
              {currentIntro.subtitle}
            </p>
          </div>

          {activeTab === 'map' && (
            <div className="flex items-center gap-6 text-xs shrink-0 font-mono tabular-nums text-ink-secondary">
              <button
                type="button"
                onClick={() => setIsCuratedDrawerOpen(true)}
                className="text-left hover:text-lapis transition-colors cursor-pointer"
              >
                <div className="text-[10px] font-sans text-ink-muted">Curated List (Edit)</div>
                <div className="text-sm font-semibold text-ink underline decoration-border-strong underline-offset-4">
                  {curatedModels.length}
                </div>
              </button>
              <div>
                <div className="text-[10px] font-sans text-ink-muted">Live OpenRouter</div>
                <div className="text-sm font-semibold text-ink">
                  {liveData?.sources.openrouter.ok ? liveData.sources.openrouter.count : '—'}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-sans text-ink-muted">Live Hugging Face</div>
                <div className="text-sm font-semibold text-ink">
                  {liveData?.sources.huggingface.ok ? liveData.sources.huggingface.count : '—'}
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Active View */}
        {activeTab === 'catalog' && (
          <MasterCatalogView
            curatedModels={curatedModels}
            liveData={liveData}
            isLoadingLive={isSyncing}
            onOpenCuratedManager={() => setIsCuratedDrawerOpen(true)}
            onCompareModel={handleCompareModelWithPeer}
            onNavigate={navigateTo}
            linkSeed={navSeed.target?.tab === 'catalog' ? { nonce: navSeed.nonce, target: navSeed.target } : null}
            quantId={quantId}
            contextLength={contextLength}
            hardwareId={hardwareId}
            engineId={engineId}
            enableSpeculative={enableSpeculative}
            customEngineMultipliers={customEngineMultipliers}
            customHwUtil={customHwUtil}
            customHardwareProfiles={customHardwareProfiles}
          />
        )}

        {activeTab === 'map' && (
          <SparsityMap
            curatedModels={curatedModels}
            onOpenCuratedManager={() => setIsCuratedDrawerOpen(true)}
            selectedModelId={selectedModelId}
            onSelectModel={(id) => {
              setSelectedModelId(id);
              if (typeof window !== 'undefined') {
                window.history.replaceState(null, '', buildAtlasHref({ tab: 'map', model: id }));
              }
            }}
            onCompareModel={handleCompareModelWithPeer}
            onNavigate={navigateTo}
            quantId={quantId}
            contextLength={contextLength}
            hardwareId={hardwareId}
            engineId={engineId}
            enableSpeculative={enableSpeculative}
            customEngineMultipliers={customEngineMultipliers}
            customHwUtil={customHwUtil}
            customHardwareProfiles={customHardwareProfiles}
          />
        )}

        {activeTab === 'compare' && (
          <CompareView
            curatedModels={curatedModels}
            onOpenCuratedManager={() => setIsCuratedDrawerOpen(true)}
            modelAId={modelAId}
            modelBId={modelBId}
            onChangeModelA={(id) => {
              setModelAId(id);
              if (typeof window !== 'undefined') {
                window.history.replaceState(null, '', buildAtlasHref({ tab: 'compare', a: id, b: modelBId }));
              }
            }}
            onChangeModelB={(id) => {
              setModelBId(id);
              if (typeof window !== 'undefined') {
                window.history.replaceState(null, '', buildAtlasHref({ tab: 'compare', a: modelAId, b: id }));
              }
            }}
            onNavigate={navigateTo}
            quantId={quantId}
            onChangeQuant={setQuantId}
            contextLength={contextLength}
            hardwareId={hardwareId}
            engineId={engineId}
            enableSpeculative={enableSpeculative}
            customEngineMultipliers={customEngineMultipliers}
            customHwUtil={customHwUtil}
            customHardwareProfiles={customHardwareProfiles}
            presets={presets}
            onAddPreset={handleAddPreset}
            onDeletePreset={handleDeletePreset}
            onResetPresets={handleResetPresets}
          />
        )}

        {activeTab === 'matrix' && (
          <SimilarityMatrix
            curatedModels={curatedModels}
            onOpenCuratedManager={() => setIsCuratedDrawerOpen(true)}
            onComparePair={handleComparePair}
            onCompareModel={handleCompareModelWithPeer}
            quantId={quantId}
            contextLength={contextLength}
            hardwareId={hardwareId}
            engineId={engineId}
            customEngineMultipliers={customEngineMultipliers}
            customHwUtil={customHwUtil}
            customHardwareProfiles={customHardwareProfiles}
          />
        )}

        {activeTab === 'qwen' && (
          <LineagesView
            selectedFamily={lineageFamily}
            onSelectFamily={(fam) => {
              setLineageFamily(fam);
              if (typeof window !== 'undefined') {
                window.history.replaceState(null, '', buildAtlasHref({ tab: 'qwen', lineage: fam }));
              }
            }}
            onOpenCompare={handleCompareModelWithPeer}
            onNavigate={navigateTo}
          />
        )}

        {activeTab === 'top' && (
          <LiveTopLists
            curatedModels={curatedModels}
            onOpenCuratedManager={() => setIsCuratedDrawerOpen(true)}
            onPromoteLiveModel={handlePromoteLiveModel}
            liveData={liveData}
            isLoading={isSyncing}
            error={syncError}
            onRefresh={() => void syncLiveData(true)}
            quantId={quantId}
            onChangeQuant={setQuantId}
            contextLength={contextLength}
            onChangeContext={setContextLength}
            hardwareId={hardwareId}
            onChangeHardware={setHardwareId}
            engineId={engineId}
            onChangeEngine={setEngineId}
            enableSpeculative={enableSpeculative}
            customEngineMultipliers={customEngineMultipliers}
            customHwUtil={customHwUtil}
            customHardwareProfiles={customHardwareProfiles}
            hardwarePresets={hardwarePresets}
            activeHardwarePresetId={activeHardwarePresetId}
            onApplyHardwarePreset={handleApplyHardwarePreset}
            onOpenEnginesTab={() => navigateTo({ tab: 'engines' })}
            onInspectCurated={handleCompareModelWithPeer}
            onNavigate={navigateTo}
            linkSeed={navSeed.target?.tab === 'top' ? { nonce: navSeed.nonce, target: navSeed.target } : null}
          />
        )}

        {activeTab === 'engines' && (
          <EnginesAndHardware
            curatedModels={curatedModels}
            liveData={liveData}
            onNavigate={navigateTo}
            linkSeed={navSeed.target?.tab === 'engines' ? { nonce: navSeed.nonce, target: navSeed.target } : null}
            quantId={quantId}
            onChangeQuant={setQuantId}
            contextLength={contextLength}
            onChangeContext={setContextLength}
            hardwareId={hardwareId}
            onChangeHardware={(id) => {
              setHardwareId(id);
              setActiveHardwarePresetId(null);
            }}
            engineId={engineId}
            onChangeEngine={(id) => {
              setEngineId(id);
              setActiveHardwarePresetId(null);
            }}
            enableSpeculative={enableSpeculative}
            onToggleSpeculative={setEnableSpeculative}
            customEngineMultipliers={customEngineMultipliers}
            onChangeEngineMultiplier={handleEngineMultiplierChange}
            customHwUtil={customHwUtil}
            onChangeHwUtil={handleHwUtilChange}
            onResetCalibration={handleResetCalibration}
            hardwarePresets={hardwarePresets}
            activeHardwarePresetId={activeHardwarePresetId}
            customHardwareProfiles={customHardwareProfiles}
            onSaveHardwarePreset={handleSaveHardwarePreset}
            onUpdateHardwarePreset={handleUpdateHardwarePreset}
            onRestoreDefaultHardwarePresets={handleRestoreDefaultHardwarePresets}
            onApplyHardwarePreset={handleApplyHardwarePreset}
            onDeleteHardwarePreset={handleDeleteHardwarePreset}
            kvQuantId={kvQuantId}
            onChangeKvQuant={setKvQuantId}
            onExportWorkspace={handleExportWorkspace}
            onImportWorkspace={handleImportWorkspace}
          />
        )}
      </main>

      <CuratedListDrawer
        isOpen={isCuratedDrawerOpen}
        onClose={() => setIsCuratedDrawerOpen(false)}
        curatedModels={curatedModels}
        isModified={isCuratedModified}
        onAddModel={handleAddCuratedModel}
        onDeleteModel={handleDeleteCuratedModel}
        onClearAll={handleClearCuratedModels}
        onRestoreDefaults={handleRestoreDefaultModels}
        onExportWorkspace={handleExportWorkspace}
        onImportWorkspace={handleImportWorkspace}
      />

      <QuickJumpPalette
        isOpen={isQuickJumpOpen}
        onClose={() => setIsQuickJumpOpen(false)}
        curatedModels={curatedModels}
        liveData={liveData}
        onNavigate={navigateTo}
      />

      {/* Quiet Editorial Footer */}
      <footer className="border-t border-border-hairline bg-canvas mt-10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-5 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-ink-muted">
          <span>Inference and Model Atlas · MIT Open-Source Research Reference</span>
          <span className="text-right">
            {IS_STATIC_BUILD
              ? `Static / offline edition · Weekly snapshot · Specs reviewed ${formatUtcStamp(veracityMeta.lastCheckedAt)}`
              : `Sources: OpenRouter, Hugging Face & GitHub Releases · Specs reviewed ${formatUtcStamp(veracityMeta.lastCheckedAt)}`}
          </span>
        </div>
      </footer>
    </div>
    </ProgressiveProvider>
  );
}
