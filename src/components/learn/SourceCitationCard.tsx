import { useState } from 'react';
import { BookOpen, ChevronDown, ChevronUp, FileText } from 'lucide-react';
import type { LearningSourceDetail } from '../../types';

interface SourceCitationCardProps {
  source: LearningSourceDetail;
  onOpenInRevision?: (knowledgeId: string) => void;
}

function formatFrenchDate(iso: string | null): string {
  if (!iso) return 'Non renseignée';
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const dd = String(parsed.getDate()).padStart(2, '0');
  const mm = String(parsed.getMonth() + 1).padStart(2, '0');
  const yyyy = parsed.getFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

export function SourceCitationCard({ source, onOpenInRevision }: SourceCitationCardProps) {
  const [expanded, setExpanded] = useState(false);

  return (
    <div className="rounded-xl border border-white/[0.1] bg-[#061735]/80 px-3.5 py-2.5 text-xs">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2 text-[#FFD700]">
            <FileText className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            <span className="truncate font-medium">
              {source.sourceAttribution
                ? source.sourceAttribution
                : 'Source en attente de métadonnées complètes de modération'}
            </span>
          </div>
          <div className="mt-1 truncate text-[11px] text-[#9FB3D1]">
            {source.title} · v{source.version}
            {source.sourcePage ? ` · ${source.sourcePage}` : ''}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-2">
          {onOpenInRevision && (
            <button
              type="button"
              onClick={() => onOpenInRevision(source.knowledgeId)}
              className="inline-flex items-center gap-1 rounded-lg border border-[#FFD700]/30 px-2.5 py-1 text-[11px] font-medium text-[#FFD700] transition-colors hover:bg-[#FFD700]/10"
            >
              <BookOpen className="h-3 w-3" aria-hidden="true" />
              <span>Revoir</span>
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/[0.1] px-2.5 py-1 text-[11px] font-medium text-[#C3D1E6] transition-colors hover:border-white/25 hover:text-white"
          >
            <span>{expanded ? 'Masquer détails' : 'Détails source'}</span>
            {expanded ? (
              <ChevronUp className="h-3 w-3" aria-hidden="true" />
            ) : (
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            )}
          </button>
        </div>
      </div>

      {expanded && (
        <dl className="mt-3 grid grid-cols-1 gap-x-4 gap-y-2 border-t border-white/[0.08] pt-2.5 text-[11px] sm:grid-cols-2">
          <div>
            <dt className="text-[#9FB3D1]">Titre du cours</dt>
            <dd className="font-medium text-white">
              {source.title} ({source.code})
            </dd>
          </div>
          <div>
            <dt className="text-[#9FB3D1]">Auteur</dt>
            <dd className="font-medium text-white">{source.author || 'Non renseigné'}</dd>
          </div>
          <div>
            <dt className="text-[#9FB3D1]">Modérateur</dt>
            <dd className="font-medium text-white">
              {source.moderatorName || 'Non renseigné'}
            </dd>
          </div>
          <div>
            <dt className="text-[#9FB3D1]">Date de publication</dt>
            <dd className="font-medium text-white">{formatFrenchDate(source.publishedAt)}</dd>
          </div>
          <div>
            <dt className="text-[#9FB3D1]">Version</dt>
            <dd className="font-medium text-white">Version {source.version}</dd>
          </div>
          <div>
            <dt className="text-[#9FB3D1]">Document source</dt>
            <dd className="font-medium text-white">
              {source.sourceDocumentName || source.sourceReference || 'Saisie pédagogique directe'}
            </dd>
          </div>
          <div>
            <dt className="text-[#9FB3D1]">Numéro de page</dt>
            <dd className="font-medium text-white">{source.sourcePage || 'Non précisé'}</dd>
          </div>
        </dl>
      )}
    </div>
  );
}
