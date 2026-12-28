import { useEffect, useMemo, useState } from 'react';
import { Eye, EyeOff, Plus, Save, Send, Trash2 } from 'lucide-react';
import { teacherClient } from '../../services/teacherClient';
import type {
  KnowledgeDraftPrefill,
  TeacherDomain,
  TeacherExampleField,
  TeacherExerciseField,
  TeacherFormulaField,
  TeacherSourceField,
  TeacherVariableField,
} from '../../types';
import { MarkdownRenderer } from '../MarkdownRenderer';

interface TeachKnowledgeFormProps {
  domains: TeacherDomain[];
  prefill: KnowledgeDraftPrefill | null;
  onClearPrefill: () => void;
  onSaved: (message: string) => void;
}

const inputCls =
  'w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3.5 py-2.5 text-sm text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none min-h-[44px]';
const labelCls = 'mb-1.5 block text-xs font-medium text-[#C3D1E6]';

function splitLines(raw: string): string[] {
  return raw
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);
}

export function TeachKnowledgeForm({
  domains,
  prefill,
  onClearPrefill,
  onSaved,
}: TeachKnowledgeFormProps) {
  const editing = prefill?.editingItem ?? null;

  const [title, setTitle] = useState('');
  const [type, setType] = useState<
    'concept' | 'methode' | 'formule' | 'reglementation' | 'cas_pratique'
  >('concept');
  const [domainId, setDomainId] = useState(domains[0]?.id ?? 'banque');
  const [subdomainId, setSubdomainId] = useState(domains[0]?.subdomains[0]?.id ?? '');
  const [chapter, setChapter] = useState('');
  const [definition, setDefinition] = useState('');
  const [detailedExplanation, setDetailedExplanation] = useState('');
  const [importance, setImportance] = useState('');
  const [formulas, setFormulas] = useState<TeacherFormulaField[]>([]);
  const [variables, setVariables] = useState<TeacherVariableField[]>([]);
  const [examples, setExamples] = useState<TeacherExampleField[]>([]);
  const [applicationsText, setApplicationsText] = useState('');
  const [advantagesText, setAdvantagesText] = useState('');
  const [disadvantagesText, setDisadvantagesText] = useState('');
  const [exercises, setExercises] = useState<TeacherExerciseField[]>([]);
  const [sources, setSources] = useState<TeacherSourceField[]>([]);
  const [synonymsText, setSynonymsText] = useState('');

  const [showPreview, setShowPreview] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (editing) {
      setTitle(editing.title);
      setType(editing.type);
      setDomainId(editing.domainId);
      setSubdomainId(editing.subdomainId);
      setChapter(editing.chapter);
      setDefinition(editing.definition);
      setDetailedExplanation(editing.detailedExplanation);
      setImportance(editing.importance ?? '');
      setFormulas(editing.formulas ?? []);
      setVariables(editing.variables ?? []);
      setExamples(editing.practicalExamples ?? []);
      setApplicationsText((editing.applications ?? []).join('\n'));
      setAdvantagesText((editing.advantages ?? []).join('\n'));
      setDisadvantagesText((editing.disadvantages ?? []).join('\n'));
      setExercises(editing.exercises ?? []);
      setSources(editing.sources ?? []);
      setSynonymsText((editing.synonyms ?? []).join(', '));
      return;
    }

    if (prefill) {
      if (prefill.title) setTitle(prefill.title);
      if (prefill.domainId && domains.some((d) => d.id === prefill.domainId)) {
        setDomainId(prefill.domainId);
      }
      if (prefill.chapter) setChapter(prefill.chapter);
      if (prefill.definition) setDefinition(prefill.definition);
      if (prefill.detailedExplanation) setDetailedExplanation(prefill.detailedExplanation);
      if (prefill.formulaLatex) {
        setFormulas([{ label: 'Formule principale', latex: prefill.formulaLatex, notes: '' }]);
      }
    }
  }, [editing, prefill, domains]);

  useEffect(() => {
    if (editing || domains.length === 0) return;
    if (!domains.some((d) => d.id === domainId)) {
      setDomainId(domains[0].id);
    }
  }, [domains, domainId, editing]);

  const currentDomain = useMemo(
    () => domains.find((d) => d.id === domainId) ?? domains[0],
    [domains, domainId],
  );

  useEffect(() => {
    if (!currentDomain) return;
    if (!currentDomain.subdomains.some((s) => s.id === subdomainId)) {
      setSubdomainId(currentDomain.subdomains[0]?.id ?? '');
    }
  }, [currentDomain, subdomainId]);

  const previewMarkdown = useMemo(() => {
    const blocks: string[] = [];
    blocks.push(`# ${title || 'Titre de la notion'}`);
    if (chapter) blocks.push(`*Chapitre : ${chapter}*`);
    blocks.push(`## Définition\n${definition || '_Non renseignée_'}`);
    if (detailedExplanation) blocks.push(`## Explication détaillée\n${detailedExplanation}`);
    if (importance) blocks.push(`## Importance\n${importance}`);
    if (formulas.length > 0) {
      blocks.push(
        `## Formules\n${formulas
          .map((f) => `**${f.label || 'Formule'}**\n\n$$${f.latex}$$\n\n${f.notes ?? ''}`)
          .join('\n\n')}`,
      );
    }
    if (variables.length > 0) {
      blocks.push(
        `## Variables\n| Symbole | Signification | Unité |\n|---|---|---|\n${variables
          .map((v) => `| $${v.symbol}$ | ${v.meaning} | ${v.unit || '-'} |`)
          .join('\n')}`,
      );
    }
    if (examples.length > 0) {
      blocks.push(
        `## Exemples pratiques\n${examples
          .map(
            (e, i) =>
              `**${e.title || `Exemple ${i + 1}`}**\n\n${e.scenario}\n\n> Solution : ${e.solution || '_Non renseignée_'}`,
          )
          .join('\n\n')}`,
      );
    }
    const apps = splitLines(applicationsText);
    if (apps.length > 0) {
      blocks.push(`## Applications\n${apps.map((a) => `- ${a}`).join('\n')}`);
    }
    const adv = splitLines(advantagesText);
    if (adv.length > 0) {
      blocks.push(`## Avantages\n${adv.map((a) => `- ${a}`).join('\n')}`);
    }
    const dis = splitLines(disadvantagesText);
    if (dis.length > 0) {
      blocks.push(`## Limites / Inconvénients\n${dis.map((d) => `- ${d}`).join('\n')}`);
    }
    if (exercises.length > 0) {
      blocks.push(
        `## Exercices et corrections\n${exercises
          .map(
            (e, i) =>
              `**Exercice ${i + 1} :** ${e.statement}\n\n> Correction : ${e.solution || '_Non renseignée_'}`,
          )
          .join('\n\n')}`,
      );
    }
    return blocks.join('\n\n');
  }, [
    title,
    chapter,
    definition,
    detailedExplanation,
    importance,
    formulas,
    variables,
    examples,
    applicationsText,
    advantagesText,
    disadvantagesText,
    exercises,
  ]);

  const resetForm = () => {
    setTitle('');
    setChapter('');
    setDefinition('');
    setDetailedExplanation('');
    setImportance('');
    setFormulas([]);
    setVariables([]);
    setExamples([]);
    setApplicationsText('');
    setAdvantagesText('');
    setDisadvantagesText('');
    setExercises([]);
    setSources([]);
    setSynonymsText('');
    setShowPreview(false);
    onClearPrefill();
  };

  const handleSave = async (submitImmediately: boolean) => {
    setError(null);
    if (!title.trim() || !definition.trim()) {
      setError('Le titre et la définition sont obligatoires.');
      return;
    }

    setSubmitting(true);
    try {
      const cleanExercises = exercises
        .filter((e) => e.statement.trim())
        .map((e, idx) => ({
          id: e.id || `ex-${idx + 1}`,
          statement: e.statement.trim(),
          solution: e.solution.trim(),
        }));

      const payload: Record<string, unknown> = {
        title: title.trim(),
        type,
        domainId,
        subdomainId,
        chapter: chapter.trim(),
        definition: definition.trim(),
        detailedExplanation: detailedExplanation.trim(),
        importance: importance.trim(),
        formulas: formulas.filter((f) => f.label.trim() && f.latex.trim()),
        variables: variables.filter((v) => v.symbol.trim() && v.meaning.trim()),
        practicalExamples: examples
          .filter((e) => e.scenario.trim() || e.solution.trim())
          .map((e, idx) => ({
            title: e.title.trim() || `Exemple ${idx + 1}`,
            scenario: e.scenario.trim(),
            solution: e.solution.trim(),
          })),
        applications: splitLines(applicationsText),
        advantages: splitLines(advantagesText),
        disadvantages: splitLines(disadvantagesText),
        exercises: cleanExercises,
        corrections: cleanExercises.map((e) => e.solution).filter(Boolean),
        sources: sources
          .filter((s) => s.title.trim() && s.reference.trim())
          .map((s, idx) => ({
            id: s.id || `src-${idx + 1}`,
            title: s.title.trim(),
            reference: s.reference.trim(),
            kind: s.kind || 'cours',
            url: s.url?.trim() || undefined,
          })),
        synonyms: synonymsText
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean),
        submitImmediately,
        learningRequestId: prefill?.learningRequestId,
        sourceDocId: prefill?.sourceDocId,
        sourceConceptId: prefill?.sourceConceptId,
      };

      if (editing) {
        const res = await teacherClient.updateKnowledge(editing.id, payload);
        resetForm();
        if (res.createdNewVersion) {
          onSaved(
            `Nouvelle version v${res.item.version} créée (${res.item.code}) — en attente de validation.`,
          );
        } else {
          onSaved(
            submitImmediately
              ? `Fiche « ${res.item.title} » soumise pour validation.`
              : `Brouillon « ${res.item.title} » mis à jour.`,
          );
        }
      } else {
        const res = await teacherClient.createKnowledge(payload);
        resetForm();
        onSaved(
          submitImmediately
            ? `Nouvelle fiche « ${res.item.title} » soumise pour validation.`
            : `Brouillon « ${res.item.title} » enregistré.`,
        );
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur lors de l’enregistrement.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">
            {editing
              ? editing.status === 'valide'
                ? `Nouvelle version de : ${editing.title}`
                : `Modifier la fiche : ${editing.title}`
              : 'Espace enseigner à l’IA'}
          </h2>
          <p className="mt-0.5 text-xs text-[#9FB3D1]">
            {editing?.status === 'valide'
              ? 'La modification d’une fiche validée crée automatiquement une nouvelle version à revalider.'
              : 'Toute fiche créée ou soumise doit être validée par l’administrateur principal avant publication.'}
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowPreview((p) => !p)}
          className="inline-flex min-h-[42px] items-center gap-2 rounded-xl border border-white/[0.14] bg-[#0B2348] px-3.5 text-xs font-medium text-[#FFD700] hover:border-[#FFD700]/50"
        >
          {showPreview ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          <span>{showPreview ? 'Masquer l’aperçu' : 'Prévisualiser'}</span>
        </button>
      </div>

      {prefill?.learningRequestId && (
        <div className="rounded-xl border border-[#FFD700]/30 bg-[#FFD700]/10 px-4 py-2.5 text-xs text-[#FFE680]">
          Fiche pré-remplie à partir d’une question étudiante sans réponse.
        </div>
      )}

      {prefill?.sourceDocId && (
        <div className="rounded-xl border border-[#FFD700]/30 bg-[#FFD700]/10 px-4 py-2.5 text-xs text-[#FFE680]">
          Notion proposée depuis un document importé — vérifie chaque détail avant de soumettre.
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {showPreview ? (
        <div className="rounded-2xl border border-[#FFD700]/25 bg-[#0B2348] p-5 sm:p-6">
          <div className="mb-3 text-xs font-semibold tracking-wide text-[#FFD700] uppercase">
            Aperçu pédagogique (rendu KaTeX)
          </div>
          <MarkdownRenderer content={previewMarkdown} />
        </div>
      ) : null}

      <div className="space-y-5 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 sm:p-6">
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label className={labelCls}>Titre de la notion *</label>
            <input
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="Ex. : Taux effectif global (TEG)"
              className={inputCls}
            />
          </div>

          <div>
            <label className={labelCls}>Domaine principal *</label>
            <select
              value={domainId}
              onChange={(e) => setDomainId(e.target.value)}
              className={inputCls}
            >
              {domains.map((d) => (
                <option key={d.id} value={d.id} className="bg-[#061735]">
                  {d.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Sous-domaine</label>
            <select
              value={subdomainId}
              onChange={(e) => setSubdomainId(e.target.value)}
              className={inputCls}
            >
              {(currentDomain?.subdomains ?? []).map((s) => (
                <option key={s.id} value={s.id} className="bg-[#061735]">
                  {s.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className={labelCls}>Chapitre</label>
            <input
              type="text"
              list="teach-domain-chapters"
              value={chapter}
              onChange={(e) => setChapter(e.target.value)}
              placeholder="Ex. : Chapitre 3 — Coût du crédit"
              className={inputCls}
            />
            {(currentDomain?.chapters?.length ?? 0) > 0 && (
              <datalist id="teach-domain-chapters">
                {currentDomain!.chapters!.map((ch) => (
                  <option key={ch.id} value={ch.name} />
                ))}
              </datalist>
            )}
          </div>

          <div>
            <label className={labelCls}>Type de connaissance</label>
            <select
              value={type}
              onChange={(e) =>
                setType(
                  e.target.value as
                    | 'concept'
                    | 'methode'
                    | 'formule'
                    | 'reglementation'
                    | 'cas_pratique',
                )
              }
              className={inputCls}
            >
              <option value="concept" className="bg-[#061735]">Concept</option>
              <option value="methode" className="bg-[#061735]">Méthode</option>
              <option value="formule" className="bg-[#061735]">Formule</option>
              <option value="reglementation" className="bg-[#061735]">Réglementation</option>
              <option value="cas_pratique" className="bg-[#061735]">Cas pratique</option>
            </select>
          </div>
        </div>

        <div>
          <label className={labelCls}>Définition *</label>
          <textarea
            rows={3}
            value={definition}
            onChange={(e) => setDefinition(e.target.value)}
            placeholder="Définition rigoureuse, claire et concise."
            className={inputCls}
          />
        </div>

        <div>
          <label className={labelCls}>Explication détaillée</label>
          <textarea
            rows={5}
            value={detailedExplanation}
            onChange={(e) => setDetailedExplanation(e.target.value)}
            placeholder="Développement pédagogique complet (Markdown et formules $...$ acceptés)."
            className={inputCls}
          />
        </div>

        <div>
          <label className={labelCls}>Importance de la notion</label>
          <textarea
            rows={2}
            value={importance}
            onChange={(e) => setImportance(e.target.value)}
            placeholder="Pourquoi cette notion est essentielle en Banque, Finance ou Assurance."
            className={inputCls}
          />
        </div>

        {/* Formulas */}
        <div className="space-y-2.5 border-t border-white/[0.08] pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#FFD700]">Formules (LaTeX)</span>
            <button
              type="button"
              onClick={() =>
                setFormulas((prev) => [...prev, { label: '', latex: '', notes: '' }])
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.14] px-3 text-xs text-white hover:border-[#FFD700]/50"
            >
              <Plus className="h-3.5 w-3.5" /> Ajouter
            </button>
          </div>
          {formulas.map((f, idx) => (
            <div
              key={idx}
              className="grid grid-cols-1 gap-2 rounded-xl border border-white/[0.08] bg-[#061735]/60 p-3 sm:grid-cols-12"
            >
              <input
                type="text"
                placeholder="Nom de la formule"
                value={f.label}
                onChange={(e) =>
                  setFormulas((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, label: e.target.value } : x)),
                  )
                }
                className={`${inputCls} sm:col-span-4`}
              />
              <input
                type="text"
                placeholder="Expression LaTeX (ex. VAN = \\sum \\frac{CF_t}{(1+i)^t} - I_0)"
                value={f.latex}
                onChange={(e) =>
                  setFormulas((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, latex: e.target.value } : x)),
                  )
                }
                className={`${inputCls} font-mono sm:col-span-7`}
              />
              <button
                type="button"
                aria-label="Supprimer formule"
                onClick={() => setFormulas((prev) => prev.filter((_, i) => i !== idx))}
                className="flex min-h-[44px] items-center justify-center rounded-xl text-red-300 hover:bg-red-500/15 sm:col-span-1"
              >
                <Trash2 className="h-4 w-4" />
              </button>
              <input
                type="text"
                placeholder="Remarques / conditions (optionnel)"
                value={f.notes ?? ''}
                onChange={(e) =>
                  setFormulas((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, notes: e.target.value } : x)),
                  )
                }
                className={`${inputCls} sm:col-span-12`}
              />
            </div>
          ))}
        </div>

        {/* Variables */}
        <div className="space-y-2.5 border-t border-white/[0.08] pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#FFD700]">Explication des variables</span>
            <button
              type="button"
              onClick={() =>
                setVariables((prev) => [...prev, { symbol: '', meaning: '', unit: '' }])
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.14] px-3 text-xs text-white hover:border-[#FFD700]/50"
            >
              <Plus className="h-3.5 w-3.5" /> Ajouter
            </button>
          </div>
          {variables.map((v, idx) => (
            <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                placeholder="Symbole"
                value={v.symbol}
                onChange={(e) =>
                  setVariables((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, symbol: e.target.value } : x)),
                  )
                }
                className={`${inputCls} sm:col-span-3`}
              />
              <input
                type="text"
                placeholder="Signification"
                value={v.meaning}
                onChange={(e) =>
                  setVariables((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, meaning: e.target.value } : x)),
                  )
                }
                className={`${inputCls} sm:col-span-6`}
              />
              <input
                type="text"
                placeholder="Unité"
                value={v.unit ?? ''}
                onChange={(e) =>
                  setVariables((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, unit: e.target.value } : x)),
                  )
                }
                className={`${inputCls} sm:col-span-2`}
              />
              <button
                type="button"
                aria-label="Supprimer variable"
                onClick={() => setVariables((prev) => prev.filter((_, i) => i !== idx))}
                className="flex min-h-[44px] items-center justify-center rounded-xl text-red-300 hover:bg-red-500/15 sm:col-span-1"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
        </div>

        {/* Practical Examples */}
        <div className="space-y-2.5 border-t border-white/[0.08] pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#FFD700]">Exemples pratiques</span>
            <button
              type="button"
              onClick={() =>
                setExamples((prev) => [...prev, { title: '', scenario: '', solution: '' }])
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.14] px-3 text-xs text-white hover:border-[#FFD700]/50"
            >
              <Plus className="h-3.5 w-3.5" /> Ajouter
            </button>
          </div>
          {examples.map((ex, idx) => (
            <div
              key={idx}
              className="space-y-2 rounded-xl border border-white/[0.08] bg-[#061735]/60 p-3"
            >
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  placeholder={`Titre (ex. Exemple ${idx + 1})`}
                  value={ex.title}
                  onChange={(e) =>
                    setExamples((prev) =>
                      prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)),
                    )
                  }
                  className={inputCls}
                />
                <button
                  type="button"
                  aria-label="Supprimer exemple"
                  onClick={() => setExamples((prev) => prev.filter((_, i) => i !== idx))}
                  className="flex min-h-[44px] w-11 shrink-0 items-center justify-center rounded-xl text-red-300 hover:bg-red-500/15"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <textarea
                rows={2}
                placeholder="Scénario / cas concret"
                value={ex.scenario}
                onChange={(e) =>
                  setExamples((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, scenario: e.target.value } : x)),
                  )
                }
                className={inputCls}
              />
              <textarea
                rows={2}
                placeholder="Résolution / résultat"
                value={ex.solution}
                onChange={(e) =>
                  setExamples((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, solution: e.target.value } : x)),
                  )
                }
                className={inputCls}
              />
            </div>
          ))}
        </div>

        {/* Applications & Pros/Cons */}
        <div className="grid grid-cols-1 gap-4 border-t border-white/[0.08] pt-4 sm:grid-cols-3">
          <div>
            <label className={labelCls}>Applications (une par ligne)</label>
            <textarea
              rows={3}
              value={applicationsText}
              onChange={(e) => setApplicationsText(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Avantages (un par ligne)</label>
            <textarea
              rows={3}
              value={advantagesText}
              onChange={(e) => setAdvantagesText(e.target.value)}
              className={inputCls}
            />
          </div>
          <div>
            <label className={labelCls}>Limites / inconvénients (un par ligne)</label>
            <textarea
              rows={3}
              value={disadvantagesText}
              onChange={(e) => setDisadvantagesText(e.target.value)}
              className={inputCls}
            />
          </div>
        </div>

        {/* Exercises & corrections */}
        <div className="space-y-2.5 border-t border-white/[0.08] pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#FFD700]">Exercices et corrections</span>
            <button
              type="button"
              onClick={() =>
                setExercises((prev) => [
                  ...prev,
                  { id: `ex-${prev.length + 1}`, statement: '', solution: '' },
                ])
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.14] px-3 text-xs text-white hover:border-[#FFD700]/50"
            >
              <Plus className="h-3.5 w-3.5" /> Ajouter
            </button>
          </div>
          {exercises.map((ex, idx) => (
            <div
              key={idx}
              className="space-y-2 rounded-xl border border-white/[0.08] bg-[#061735]/60 p-3"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-medium text-[#C3D1E6]">Exercice {idx + 1}</span>
                <button
                  type="button"
                  onClick={() => setExercises((prev) => prev.filter((_, i) => i !== idx))}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs text-red-300 hover:bg-red-500/15"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Retirer
                </button>
              </div>
              <textarea
                rows={2}
                placeholder="Énoncé de l'exercice"
                value={ex.statement}
                onChange={(e) =>
                  setExercises((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, statement: e.target.value } : x)),
                  )
                }
                className={inputCls}
              />
              <textarea
                rows={2}
                placeholder="Correction détaillée"
                value={ex.solution}
                onChange={(e) =>
                  setExercises((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, solution: e.target.value } : x)),
                  )
                }
                className={inputCls}
              />
            </div>
          ))}
        </div>

        {/* Sources & Synonyms */}
        <div className="space-y-3 border-t border-white/[0.08] pt-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-[#FFD700]">Sources documentaires</span>
            <button
              type="button"
              onClick={() =>
                setSources((prev) => [
                  ...prev,
                  { id: `src-${prev.length + 1}`, title: '', reference: '', kind: 'cours' },
                ])
              }
              className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg border border-white/[0.14] px-3 text-xs text-white hover:border-[#FFD700]/50"
            >
              <Plus className="h-3.5 w-3.5" /> Ajouter
            </button>
          </div>
          {sources.map((s, idx) => (
            <div key={idx} className="grid grid-cols-1 gap-2 sm:grid-cols-12">
              <input
                type="text"
                placeholder="Titre du manuel / cours"
                value={s.title}
                onChange={(e) =>
                  setSources((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)),
                  )
                }
                className={`${inputCls} sm:col-span-4`}
              />
              <input
                type="text"
                placeholder="Référence / page / chapitre"
                value={s.reference}
                onChange={(e) =>
                  setSources((prev) =>
                    prev.map((x, i) => (i === idx ? { ...x, reference: e.target.value } : x)),
                  )
                }
                className={`${inputCls} sm:col-span-4`}
              />
              <select
                value={s.kind}
                onChange={(e) =>
                  setSources((prev) =>
                    prev.map((x, i) =>
                      i === idx
                        ? { ...x, kind: e.target.value as TeacherSourceField['kind'] }
                        : x,
                    ),
                  )
                }
                className={`${inputCls} sm:col-span-3`}
              >
                <option value="cours" className="bg-[#061735]">Cours</option>
                <option value="manuel" className="bg-[#061735]">Manuel</option>
                <option value="reglementation" className="bg-[#061735]">Réglementation</option>
                <option value="note_pedagogique" className="bg-[#061735]">Note pédagogique</option>
              </select>
              <button
                type="button"
                aria-label="Supprimer source"
                onClick={() => setSources((prev) => prev.filter((_, i) => i !== idx))}
                className="flex min-h-[44px] items-center justify-center rounded-xl text-red-300 hover:bg-red-500/15 sm:col-span-1"
              >
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <div>
            <label className={labelCls}>Synonymes / mots-clés (séparés par des virgules)</label>
            <input
              type="text"
              value={synonymsText}
              onChange={(e) => setSynonymsText(e.target.value)}
              placeholder="Ex. : TAEG, taux annuel effectif global, coût global crédit"
              className={inputCls}
            />
          </div>
        </div>

        {/* Action buttons */}
        <div className="flex flex-wrap items-center gap-3 border-t border-white/[0.08] pt-5">
          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSave(false)}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl border border-white/[0.16] bg-[#061735] px-5 text-sm font-medium text-white transition-colors hover:border-[#FFD700]/50 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            <span>Enregistrer en brouillon</span>
          </button>

          <button
            type="button"
            disabled={submitting}
            onClick={() => void handleSave(true)}
            className="inline-flex min-h-[46px] items-center justify-center gap-2 rounded-xl bg-[#FFD700] px-5 text-sm font-semibold text-[#061735] transition-colors hover:bg-[#FFE44D] disabled:opacity-50"
          >
            <Send className="h-4 w-4" />
            <span>Soumettre pour validation</span>
          </button>

          {(editing || prefill) && (
            <button
              type="button"
              onClick={resetForm}
              className="min-h-[46px] px-3 text-xs text-[#9FB3D1] hover:text-white"
            >
              Annuler l’édition
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
