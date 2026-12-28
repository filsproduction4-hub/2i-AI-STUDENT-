import { useEffect, useState } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { teacherClient } from '../../services/teacherClient';
import type {
  TeacherDomain,
  TeacherFormulaRecord,
  TeacherUser,
  TeacherVariableField,
} from '../../types';
import { MarkdownRenderer } from '../MarkdownRenderer';

interface FormulasManagerProps {
  user: TeacherUser;
  domains: TeacherDomain[];
  onNotice: (msg: string) => void;
}

const inputCls =
  'w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3.5 py-2.5 text-sm text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none min-h-[44px]';

export function FormulasManager({ user, domains, onNotice }: FormulasManagerProps) {
  const [formulas, setFormulas] = useState<TeacherFormulaRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showForm, setShowForm] = useState(false);

  const [name, setName] = useState('');
  const [domainId, setDomainId] = useState(domains[0]?.id ?? 'finance');
  const [definition, setDefinition] = useState('');
  const [latex, setLatex] = useState('');
  const [variables, setVariables] = useState<TeacherVariableField[]>([]);
  const [conditions, setConditions] = useState('');
  const [numericExample, setNumericExample] = useState('');
  const [interpretation, setInterpretation] = useState('');
  const [saving, setSaving] = useState(false);

  const load = async () => {
    setLoading(true);
    try {
      const res = await teacherClient.getFormulas();
      setFormulas(res.formulas);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur de chargement.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (domains.length > 0 && !domains.some((d) => d.id === domainId)) {
      setDomainId(domains[0].id);
    }
  }, [domains, domainId]);

  useEffect(() => {
    void load();
  }, []);

  const handleCreate = async () => {
    setError(null);
    if (!name.trim() || !definition.trim() || !latex.trim()) {
      setError('Le nom, la définition et l’expression LaTeX sont obligatoires.');
      return;
    }
    setSaving(true);
    try {
      const res = await teacherClient.createFormula({
        name: name.trim(),
        domainId,
        definition: definition.trim(),
        latex: latex.trim(),
        variables: variables.filter((v) => v.symbol.trim() && v.meaning.trim()),
        conditions: conditions.trim(),
        numericExample: numericExample.trim(),
        interpretation: interpretation.trim(),
      });
      setFormulas((prev) => [res.formula, ...prev]);
      setName('');
      setDefinition('');
      setLatex('');
      setVariables([]);
      setConditions('');
      setNumericExample('');
      setInterpretation('');
      setShowForm(false);
      onNotice(`Formule « ${res.formula.name} » enregistrée.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’enregistrement.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await teacherClient.deleteFormula(id);
      setFormulas((prev) => prev.filter((f) => f.id !== id));
      onNotice('Formule supprimée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de supprimer.');
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-white">Formulaire de formules financières</h2>
          <p className="mt-0.5 text-xs text-[#9FB3D1]">
            Gère les expressions mathématiques, variables, conditions et interprétations avec rendu KaTeX.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowForm((s) => !s)}
          className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#FFD700] px-4 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D]"
        >
          <Plus className="h-4 w-4" />
          <span>{showForm ? 'Fermer' : 'Nouvelle formule'}</span>
        </button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {showForm && (
        <div className="space-y-4 rounded-2xl border border-[#FFD700]/25 bg-[#0B2348] p-4 sm:p-6">
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <input
              type="text"
              placeholder="Nom de la formule *"
              value={name}
              onChange={(e) => setName(e.target.value)}
              className={inputCls}
            />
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
          <textarea
            rows={2}
            placeholder="Définition *"
            value={definition}
            onChange={(e) => setDefinition(e.target.value)}
            className={inputCls}
          />
          <input
            type="text"
            placeholder="Expression LaTeX * (ex. : VAN = \\sum_{t=1}^{n} \\frac{CF_t}{(1+i)^t} - I_0)"
            value={latex}
            onChange={(e) => setLatex(e.target.value)}
            className={`${inputCls} font-mono`}
          />
          {latex.trim() && (
            <div className="rounded-xl border border-white/[0.1] bg-[#061735] p-3">
              <div className="mb-1 text-[11px] text-[#9FB3D1]">Aperçu KaTeX :</div>
              <MarkdownRenderer content={`$$${latex}$$`} />
            </div>
          )}

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-xs font-medium text-[#FFD700]">Variables</span>
              <button
                type="button"
                onClick={() =>
                  setVariables((prev) => [...prev, { symbol: '', meaning: '', unit: '' }])
                }
                className="min-h-[36px] rounded-lg border border-white/[0.14] px-2.5 text-xs text-white"
              >
                + Variable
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
                  onClick={() => setVariables((prev) => prev.filter((_, i) => i !== idx))}
                  className="flex min-h-[44px] items-center justify-center rounded-xl text-red-300 hover:bg-red-500/15 sm:col-span-1"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>

          <textarea
            rows={2}
            placeholder="Conditions d'utilisation"
            value={conditions}
            onChange={(e) => setConditions(e.target.value)}
            className={inputCls}
          />
          <textarea
            rows={2}
            placeholder="Exemple numérique"
            value={numericExample}
            onChange={(e) => setNumericExample(e.target.value)}
            className={inputCls}
          />
          <textarea
            rows={2}
            placeholder="Interprétation pédagogique"
            value={interpretation}
            onChange={(e) => setInterpretation(e.target.value)}
            className={inputCls}
          />

          <button
            type="button"
            disabled={saving}
            onClick={() => void handleCreate()}
            className="min-h-[44px] rounded-xl bg-[#FFD700] px-5 text-sm font-semibold text-[#061735] hover:bg-[#FFE44D] disabled:opacity-50"
          >
            Enregistrer la formule
          </button>
        </div>
      )}

      {loading ? (
        <div className="h-32 animate-pulse rounded-2xl bg-[#0B2348]/70" />
      ) : formulas.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-8 text-center text-sm text-[#9FB3D1]">
          Aucune formule enregistrée dans le référentiel dédié.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {formulas.map((f) => {
            const canDelete = user.role === 'admin_principal' || f.authorId === user.id;
            return (
              <div
                key={f.id}
                className="flex flex-col justify-between rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 sm:p-5"
              >
                <div className="space-y-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <span className="text-xs text-[#9FB3D1]">
                        {f.domainName || f.domainId} ·{' '}
                        <span className={f.status === 'valide' ? 'text-emerald-300' : 'text-[#FFD700]'}>
                          {f.status === 'valide' ? 'Validée' : 'En attente'}
                        </span>
                      </span>
                      <h3 className="text-base font-semibold text-white">{f.name}</h3>
                    </div>
                    {canDelete && (
                      <button
                        type="button"
                        aria-label={`Supprimer ${f.name}`}
                        onClick={() => void handleDelete(f.id)}
                        className="flex h-10 w-10 items-center justify-center rounded-xl text-red-300 hover:bg-red-500/15"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>
                  <p className="text-xs text-[#C3D1E6]">{f.definition}</p>
                  <div className="overflow-x-auto rounded-xl border border-white/[0.08] bg-[#061735] p-3">
                    <MarkdownRenderer content={`$$${f.latex}$$`} />
                  </div>
                  {f.conditions && (
                    <p className="text-xs text-[#9FB3D1]">
                      <strong className="text-white">Conditions :</strong> {f.conditions}
                    </p>
                  )}
                  {f.numericExample && (
                    <p className="text-xs text-[#9FB3D1]">
                      <strong className="text-white">Exemple :</strong> {f.numericExample}
                    </p>
                  )}
                  {f.interpretation && (
                    <p className="text-xs text-[#9FB3D1]">
                      <strong className="text-white">Interprétation :</strong> {f.interpretation}
                    </p>
                  )}
                </div>
                <div className="mt-3 border-t border-white/[0.08] pt-2 text-[11px] text-[#9FB3D1]">
                  Par {f.authorName}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
