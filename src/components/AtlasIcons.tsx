import React from 'react';
import {
  CircleDot,
  CircleHelp,
  Columns2,
  Cpu,
  GitBranch,
  GitFork,
  GitMerge,
  Grid3x3,
  HardDrive,
  ListOrdered,
  Lock,
  Package,
  ScatterChart,
  TableProperties,
  Unlock,
} from 'lucide-react';
import type { AtlasTab, ModelAccess, ModelOriginKind } from '../types/atlas';

export const TabIcon: React.FC<{ tab: AtlasTab; className?: string }> = ({
  tab,
  className = 'w-3.5 h-3.5',
}) => {
  switch (tab) {
    case 'catalog':
      return <TableProperties className={className} aria-hidden="true" />;
    case 'map':
      return <ScatterChart className={className} aria-hidden="true" />;
    case 'compare':
      return <Columns2 className={className} aria-hidden="true" />;
    case 'matrix':
      return <Grid3x3 className={className} aria-hidden="true" />;
    case 'qwen':
      return <GitBranch className={className} aria-hidden="true" />;
    case 'top':
      return <ListOrdered className={className} aria-hidden="true" />;
    case 'engines':
      return <Cpu className={className} aria-hidden="true" />;
  }
};

export const AccessIcon: React.FC<{ access: ModelAccess; className?: string }> = ({
  access,
  className = 'w-2.5 h-2.5 shrink-0',
}) => {
  switch (access) {
    case 'local-open':
      return <HardDrive className={className} aria-hidden="true" />;
    case 'api-open':
      return <Unlock className={className} aria-hidden="true" />;
    case 'closed-api':
      return <Lock className={className} aria-hidden="true" />;
  }
};

export const OriginIcon: React.FC<{ kind: ModelOriginKind; className?: string }> = ({
  kind,
  className = 'w-2.5 h-2.5 shrink-0',
}) => {
  switch (kind) {
    case 'original':
      return <CircleDot className={className} aria-hidden="true" />;
    case 'joint-collab':
      return <GitMerge className={className} aria-hidden="true" />;
    case 'same-maker-derived':
      return <GitBranch className={className} aria-hidden="true" />;
    case 'cross-maker-derivative':
      return <GitFork className={className} aria-hidden="true" />;
    case 'quant-repack':
      return <Package className={className} aria-hidden="true" />;
    case 'unknown':
      return <CircleHelp className={className} aria-hidden="true" />;
  }
};
