import type { ReactNode } from 'react';
import {
  AlertTriangle,
  Bot,
  CheckCircle2,
  Clock,
  Cpu,
  HelpCircle,
  KeyRound,
  PackageCheck,
  Search,
  ShieldCheck,
  Sparkles,
  Tag,
  XCircle,
} from 'lucide-react';
import type { StatusMeta } from '../utils/formatters';
import { formatExecutionMode } from '../utils/formatters';

interface StatusBadgeProps {
  meta: StatusMeta;
  icon?: ReactNode;
  className?: string;
}

function getDefaultIcon(meta: StatusMeta): ReactNode {
  const normalized = meta.label.toLowerCase();
  if (normalized === 'lost') {
    return <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (normalized === 'found') {
    return <Tag className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (normalized.includes('recovered') || normalized === 'completed') {
    return <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (normalized.includes('ready for pickup') || normalized.includes('pending handoff')) {
    return <KeyRound className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (normalized.includes('verified')) {
    return <ShieldCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (normalized.includes('verifying')) {
    return <Clock className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (normalized.includes('matched') || normalized.includes('candidate')) {
    return <Sparkles className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (normalized.includes('dismissed')) {
    return <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (normalized === 'open') {
    return <Search className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  if (meta.tone === 'success') {
    return <PackageCheck className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
  }
  return <HelpCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />;
}

/** Accessible status badge that always pairs an icon with visible text. */
export function StatusBadge({ meta, icon, className = '' }: StatusBadgeProps) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold leading-5 ${meta.badgeClass} ${className}`.trim()}
    >
      {icon ?? getDefaultIcon(meta)}
      <span>{meta.label}</span>
    </span>
  );
}

interface ExecutionModeBadgeProps {
  mode: string | null | undefined;
  modelName?: string;
  compact?: boolean;
}

/** Accessible badge indicating live Gemini AI vs Zero-Config Deterministic Fallback. */
export function ExecutionModeBadge({ mode, modelName, compact = false }: ExecutionModeBadgeProps) {
  const isGemini = mode === 'gemini';
  const label = isGemini ? 'Gemini' : 'Zero-Config Fallback';
  const titleText = modelName
    ? `${formatExecutionMode(mode)} (${modelName})`
    : formatExecutionMode(mode);

  return (
    <span
      title={titleText}
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-semibold ${
        isGemini
          ? 'border-indigo-300 bg-indigo-50 text-indigo-900'
          : 'border-emerald-300 bg-emerald-50 text-emerald-900'
      }`}
    >
      {isGemini ? (
        <Sparkles className="h-3.5 w-3.5 shrink-0 text-indigo-700" aria-hidden="true" />
      ) : (
        <Cpu className="h-3.5 w-3.5 shrink-0 text-emerald-700" aria-hidden="true" />
      )}
      <span>{compact ? label : `AI Mode: ${label}`}</span>
    </span>
  );
}

interface AgentIdentityBadgeProps {
  agentName: string;
}

/** Accessible badge identifying one of the four autonomous CampusTrace AI agents. */
export function AgentIdentityBadge({ agentName }: AgentIdentityBadgeProps) {
  let badgeStyle = 'border-slate-300 bg-slate-100 text-slate-900';
  if (agentName.includes('Vision')) {
    badgeStyle = 'border-sky-300 bg-sky-50 text-sky-900';
  } else if (agentName.includes('Detective')) {
    badgeStyle = 'border-indigo-300 bg-indigo-50 text-indigo-900';
  } else if (agentName.includes('Verification')) {
    badgeStyle = 'border-amber-300 bg-amber-50 text-amber-900';
  } else if (agentName.includes('Recovery')) {
    badgeStyle = 'border-emerald-300 bg-emerald-50 text-emerald-900';
  }

  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-md border px-2 py-0.5 text-xs font-semibold ${badgeStyle}`}
    >
      <Bot className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
      <span>{agentName}</span>
    </span>
  );
}
