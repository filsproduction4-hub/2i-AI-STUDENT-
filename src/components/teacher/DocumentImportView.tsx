import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Download,
  FileSpreadsheet,
  FileText,
  GitMerge,
  History,
  Loader2,
  Pause,
  Pencil,
  Play,
  Plus,
  RefreshCw,
  Scissors,
  Send,
  Trash2,
  Upload,
  XCircle,
} from 'lucide-react';
import { TeacherApiError, teacherClient } from '../../services/teacherClient';
import type {
  ConceptWorkflowStatus,
  DocumentCategory,
  DocumentDashboardStats,
  DocumentFileType,
  DocumentProcessingState,
  ImportedDocumentRecord,
  KnowledgeDraftPrefill,
  ProposedConcept,
  TeacherDomain,
  TeacherUser,
} from '../../types';

interface DocumentImportViewProps {
  user: TeacherUser;
  domains: TeacherDomain[];
  onConvertConceptToDraft: (prefill: KnowledgeDraftPrefill) => void;
  onNotice: (msg: string) => void;
}

const inputCls =
  'w-full rounded-xl border border-white/[0.14] bg-[#061735] px-3.5 py-2.5 text-sm text-white placeholder:text-[#9FB3D1]/60 focus:border-[#FFD700] focus:outline-none min-h-[42px]';

const CATEGORY_TABS: Array<{ id: 'all' | DocumentCategory; label: string }> = [
  { id: 'all', label: 'Tous' },
  { id: 'pending_review', label: 'À vérifier' },
  { id: 'imported', label: 'Importés' },
  { id: 'analyzing', label: 'En analyse' },
  { id: 'processed', label: 'Traités' },
  { id: 'archived', label: 'Archivés' },
  { id: 'error', label: 'Erreurs' },
];

const CATEGORY_LABELS: Record<DocumentCategory, string> = {
  imported: 'Importé',
  analyzing: 'En analyse',
  pending_review: 'En attente de vérification',
  processed: 'Traité',
  archived: 'Archivé',
  error: 'Erreur',
};

const PROCESSING_STATE_LABELS: Record<
  DocumentProcessingState,
  { label: string; color: string }
> = {
  queued: { label: 'En file d’analyse', color: 'text-[#FFD700]' },
  processing: { label: 'Analyse en cours', color: 'text-[#FFD700]' },
  paused: { label: 'En pause', color: 'text-amber-300' },
  partial: { label: 'Analyse partielle', color: 'text-amber-300' },
  completed: { label: 'Entièrement analysé', color: 'text-emerald-300' },
  error: { label: 'Erreur d’analyse', color: 'text-red-300' },
};

const CONCEPT_STATUS_META: Record<
  ConceptWorkflowStatus,
  { label: string; badgeCls: string }
> = {
  draft: {
    label: 'Brouillon',
    badgeCls: 'border-white/15 bg-white/[0.06] text-[#C3D1E6]',
  },
  pending: {
    label: 'En attente de validation',
    badgeCls: 'border-[#FFD700]/40 bg-[#FFD700]/10 text-[#FFD700]',
  },
  published: {
    label: 'Validée et publiée',
    badgeCls: 'border-emerald-400/40 bg-emerald-500/15 text-emerald-300',
  },
  rejected: {
    label: 'Refusée',
    badgeCls: 'border-red-400/40 bg-red-500/15 text-red-300',
  },
  archived: {
    label: 'Archivée',
    badgeCls: 'border-white/10 bg-white/[0.03] text-[#9FB3D1]',
  },
};

const EMPTY_DASHBOARD: DocumentDashboardStats = {
  importedDocuments: 0,
  analyzingDocuments: 0,
  completedDocuments: 0,
  extractedConcepts: 0,
  pendingConcepts: 0,
  publishedConcepts: 0,
  rejectedConcepts: 0,
  unprocessedPages: 0,
  errorCount: 0,
};

function getFileType(filename: string): DocumentFileType | null {
  const ext = filename.split('.').pop()?.toLowerCase();
  if (ext === 'pdf' || ext === 'docx' || ext === 'pptx' || ext === 'txt' || ext === 'xlsx') {
    return ext;
  }
  return null;
}

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = String(reader.result || '');
      const comma = result.indexOf(',');
      resolve(comma >= 0 ? result.slice(comma + 1) : result);
    };
    reader.onerror = () => reject(new Error('Impossible de lire le fichier sélectionné.'));
    reader.readAsDataURL(file);
  });
}

function confidenceStyle(conf?: string): string {
  if (conf === 'elevee') return 'text-emerald-300';
  if (conf === 'faible') return 'text-red-300';
  return 'text-[#FFD700]';
}

function confidenceLabel(conf?: string): string {
  if (conf === 'elevee') return 'Confiance élevée';
  if (conf === 'faible') return 'Confiance faible';
  return 'Confiance moyenne';
}

function formatSize(bytes: number): string {
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(2)} Mo`;
  return `${(bytes / 1024).toFixed(1)} Ko`;
}

function getConceptStatus(concept: ProposedConcept): ConceptWorkflowStatus {
  if (concept.workflowStatus) return concept.workflowStatus;
  if (concept.convertedKnowledgeStatus) return concept.convertedKnowledgeStatus;
  return 'draft';
}

export function DocumentImportView({
  user,
  domains,
  onConvertConceptToDraft,
  onNotice,
}: DocumentImportViewProps) {
  const isAdmin = user.role === 'admin_principal';
  const [documents, setDocuments] = useState<ImportedDocumentRecord[]>([]);
  const [dashboard, setDashboard] = useState<DocumentDashboardStats>(EMPTY_DASHBOARD);
  const [categoryCounts, setCategoryCounts] = useState<Record<DocumentCategory, number>>({
    imported: 0,
    analyzing: 0,
    pending_review: 0,
    processed: 0,
    archived: 0,
    error: 0,
  });
  const [activeCategory, setActiveCategory] = useState<'all' | DocumentCategory>('all');
  const [maxFileSizeMb, setMaxFileSizeMb] = useState(10);
  const [storageNotice, setStorageNotice] = useState('');

  const [domainId, setDomainId] = useState(domains[0]?.id ?? 'banque');
  const [chapter, setChapter] = useState('');
  const [dragActive, setDragActive] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ step: string; pct: number } | null>(null);
  const [pendingDuplicate, setPendingDuplicate] = useState<{
    file: File;
    fileType: DocumentFileType;
    existingName: string;
  } | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [expandedDocId, setExpandedDocId] = useState<string | null>(null);
  const [busyDocId, setBusyDocId] = useState<string | null>(null);
  const [runningDocId, setRunningDocId] = useState<string | null>(null);
  const stopFlagRef = useRef<Record<string, boolean>>({});

  // Per-document notion selection (for merge, submit & batch validation)
  const [selectedByDoc, setSelectedByDoc] = useState<Record<string, string[]>>({});
  // Rejection inline UI (individual & batch)
  const [rejectingConcept, setRejectingConcept] = useState<{
    docId: string;
    conceptId: string;
  } | null>(null);
  const [rejectingBatchDocId, setRejectingBatchDocId] = useState<string | null>(null);
  const [rejectReason, setRejectReason] = useState('');

  // Notion editor state
  const [editingConcept, setEditingConcept] = useState<{
    docId: string;
    concept: ProposedConcept;
  } | null>(null);
  // Add missed notion state
  const [addingForDocId, setAddingForDocId] = useState<string | null>(null);
  const [newConceptTitle, setNewConceptTitle] = useState('');
  const [newConceptChapter, setNewConceptChapter] = useState('');
  const [newConceptPage, setNewConceptPage] = useState('');
  const [newConceptDef, setNewConceptDef] = useState('');
  const [newConceptExp, setNewConceptExp] = useState('');
  const [newConceptFormula, setNewConceptFormula] = useState('');

  const fileRef = useRef<HTMLInputElement>(null);

  const load = useCallback(
    async (cat: 'all' | DocumentCategory = activeCategory) => {
      setLoading(true);
      setError(null);
      try {
        const res = await teacherClient.getDocuments(cat === 'all' ? undefined : cat);
        setDocuments(res.documents);
        setCategoryCounts(res.categoryCounts);
        if (res.dashboard) setDashboard(res.dashboard);
        setMaxFileSizeMb(res.maxFileSizeMb || 10);
        setStorageNotice(res.storageNotice);
        if (!expandedDocId && res.documents.length > 0) {
          setExpandedDocId(res.documents[0].id);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Erreur de chargement des documents.');
      } finally {
        setLoading(false);
      }
    },
    [activeCategory, expandedDocId],
  );

  useEffect(() => {
    if (domains.length > 0 && !domains.some((d) => d.id === domainId)) {
      setDomainId(domains[0].id);
    }
  }, [domains, domainId]);

  useEffect(() => {
    void load(activeCategory);
  }, [activeCategory]); // eslint-disable-line react-hooks/exhaustive-deps

  const replaceDocInState = (
    updated: ImportedDocumentRecord,
    nextDashboard?: DocumentDashboardStats,
  ) => {
    setDocuments((prev) => prev.map((d) => (d.id === updated.id ? updated : d)));
    if (nextDashboard) setDashboard(nextDashboard);
  };

  /**
   * Drives progressive page-by-page Gemini extraction until completion, pause, or error.
   * Each batch is persisted server-side so interruption never loses completed pages!
   */
  const runProgressiveAnalysis = async (docId: string, retryErrors = false) => {
    stopFlagRef.current[docId] = false;
    setRunningDocId(docId);
    setError(null);

    try {
      let keepGoing = true;
      let retryMode = retryErrors;
      while (keepGoing && !stopFlagRef.current[docId]) {
        const res = await teacherClient.processNextDocumentBatch(docId, {
          retryErrors: retryMode,
        });
        retryMode = false; // only retry error units on first pass, then pending
        replaceDocInState(res.document, res.dashboard);

        if (res.batchError) {
          setError(`Erreur sur le lot (${res.batchProcessedLabels?.join(', ') || ''}) : ${res.batchError}`);
        }
        if (res.done || res.pagesRemaining === 0) {
          keepGoing = false;
          if (res.done) {
            onNotice(
              `Analyse intégrale terminée : ${res.pagesProcessed}/${res.pageCount} page(s)/unité(s) traitée(s) (${res.document.proposedConcepts.length} notion(s) extraites).`,
            );
          } else {
            onNotice(
              `Analyse partielle : ${res.pagesProcessed}/${res.pageCount} page(s) traitée(s), ${res.errorCount} erreur(s) à réessayer.`,
            );
          }
          break;
        }
        if (res.batchError && res.pagesProcessed === 0) {
          // Stop tight loop if server or Gemini is failing immediately
          keepGoing = false;
          break;
        }
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? `Analyse interrompue (les pages déjà traitées sont conservées) : ${err.message}`
          : 'Analyse interrompue. Tu peux reprendre sans recommencer depuis le début.',
      );
      await load(activeCategory);
    } finally {
      setRunningDocId(null);
    }
  };

  const handlePauseAnalysis = async (docId: string) => {
    stopFlagRef.current[docId] = true;
    try {
      const res = await teacherClient.pauseDocumentProcessing(docId);
      replaceDocInState(res.document, res.dashboard);
      onNotice('Analyse mise en pause. Les pages déjà traitées sont sauvegardées.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de mettre en pause.');
    }
  };

  const processUpload = async (file: File, forceReprocess = false) => {
    setError(null);
    setPendingDuplicate(null);

    const fileType = getFileType(file.name);
    if (!fileType) {
      setError('Format non pris en charge. Utilise PDF, DOCX, PPTX, TXT ou XLSX.');
      return;
    }
    if (file.size > maxFileSizeMb * 1024 * 1024) {
      setError(`Le fichier dépasse la taille maximale autorisée (${maxFileSizeMb} Mo).`);
      return;
    }

    setUploading(true);
    setUploadProgress({ step: 'Lecture sécurisée du fichier...', pct: 25 });
    try {
      const dataBase64 = await fileToBase64(file);
      setUploadProgress({
        step: 'Détection du nombre total de pages et sauvegarde complète...',
        pct: 65,
      });

      const res = await teacherClient.importDocument({
        filename: file.name,
        fileType,
        domainId,
        chapter: chapter.trim() || file.name.replace(/\.[^.]+$/, ''),
        dataBase64,
        forceReprocess,
      });

      setUploadProgress({ step: 'Document enregistré — démarrage de l’analyse progressive...', pct: 100 });
      setChapter('');
      setExpandedDocId(res.document.id);
      setActiveCategory('all');
      await load('all');
      onNotice(
        `« ${res.document.filename} » importé (${res.document.pageCount ?? 0} page(s)/unité(s) détectée(s)). Lancement de l’analyse progressive...`,
      );
      setUploading(false);
      setUploadProgress(null);
      if (fileRef.current) fileRef.current.value = '';
      // Automatically launch progressive page-by-page analysis!
      void runProgressiveAnalysis(res.document.id, false);
    } catch (err) {
      if (err instanceof TeacherApiError && err.status === 409 && err.code === 'DUPLICATE_DOCUMENT') {
        setPendingDuplicate({
          file,
          fileType,
          existingName: err.message,
        });
      } else {
        setError(err instanceof Error ? err.message : 'Échec de l’importation.');
        await load(activeCategory);
      }
      setUploading(false);
      setUploadProgress(null);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file) void processUpload(file);
  };

  const toggleConceptSelection = (docId: string, conceptId: string) => {
    setSelectedByDoc((prev) => {
      const curr = prev[docId] ?? [];
      const next = curr.includes(conceptId)
        ? curr.filter((id) => id !== conceptId)
        : [...curr, conceptId];
      return { ...prev, [docId]: next };
    });
  };

  const clearSelection = (docId: string) => {
    setSelectedByDoc((prev) => ({ ...prev, [docId]: [] }));
  };

  const selectAllDrafts = (doc: ImportedDocumentRecord) => {
    const selectable = doc.proposedConcepts
      .filter((c) => getConceptStatus(c) !== 'published' && getConceptStatus(c) !== 'archived')
      .map((c) => c.id);
    setSelectedByDoc((prev) => ({
      ...prev,
      [doc.id]: (prev[doc.id] ?? []).length === selectable.length ? [] : selectable,
    }));
  };

  const handleSaveEditedConcept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingConcept) return;
    setBusyDocId(editingConcept.docId);
    setError(null);
    try {
      const res = await teacherClient.updateDocumentConcept(
        editingConcept.docId,
        editingConcept.concept.id,
        editingConcept.concept,
      );
      replaceDocInState(res.document);
      setEditingConcept(null);
      onNotice(`Notion « ${res.concept.title} » mise à jour.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de sauvegarder la modification.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDeleteConcept = async (docId: string, conceptId: string) => {
    setBusyDocId(docId);
    setError(null);
    try {
      const res = await teacherClient.deleteDocumentConcept(docId, conceptId);
      replaceDocInState(res.document);
      setSelectedByDoc((prev) => ({
        ...prev,
        [docId]: (prev[docId] ?? []).filter((id) => id !== conceptId),
      }));
      onNotice('Extraction supprimée.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Suppression impossible.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleSplitConcept = async (docId: string, conceptId: string) => {
    setBusyDocId(docId);
    setError(null);
    try {
      const res = await teacherClient.splitDocumentConcept(docId, conceptId);
      replaceDocInState(res.document);
      onNotice('Notion scindée en deux fiches indépendantes.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Découpage impossible.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleMergeSelected = async (docId: string) => {
    const ids = selectedByDoc[docId] ?? [];
    if (ids.length < 2) {
      setError('Sélectionne au moins 2 notions non publiées à fusionner.');
      return;
    }
    setBusyDocId(docId);
    setError(null);
    try {
      const res = await teacherClient.mergeDocumentConcepts(docId, ids);
      replaceDocInState(res.document);
      clearSelection(docId);
      onNotice(`${ids.length} notions fusionnées en « ${res.merged.title} ».`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Fusion impossible.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleDirectConvert = async (
    docId: string,
    conceptId: string,
    submitImmediately = false,
  ) => {
    setBusyDocId(docId);
    setError(null);
    try {
      const res = await teacherClient.convertDocumentConcept(docId, conceptId, submitImmediately);
      replaceDocInState(res.document);
      onNotice(
        `« ${res.item.title} » enregistrée dans la bibliothèque centrale (${submitImmediately ? 'en attente de validation' : 'brouillon'}).`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Conversion impossible.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleSubmitConcept = async (docId: string, conceptId: string) => {
    setBusyDocId(docId);
    setError(null);
    try {
      const res = await teacherClient.submitDocumentConcept(docId, conceptId);
      replaceDocInState(res.document, res.dashboard);
      onNotice(`« ${res.concept.title} » soumise pour validation du modérateur.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Soumission impossible.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleReviewConcept = async (
    docId: string,
    conceptId: string,
    action: 'publish' | 'reject' | 'archive',
    reason?: string,
  ) => {
    setBusyDocId(docId);
    setError(null);
    try {
      const res = await teacherClient.reviewDocumentConcept(docId, conceptId, action, reason);
      replaceDocInState(res.document, res.dashboard);
      setRejectingConcept(null);
      setRejectReason('');
      onNotice(
        action === 'publish'
          ? `« ${res.concept.title} » validée, publiée et immédiatement accessible au chat.`
          : action === 'reject'
            ? `« ${res.concept.title} » refusée avec motif.`
            : `« ${res.concept.title} » archivée.`,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action refusée.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleBatch = async (
    docId: string,
    mode: 'draft' | 'submit' | 'publish' | 'reject',
    reason?: string,
  ) => {
    const ids = selectedByDoc[docId] ?? [];
    if (ids.length === 0) {
      setError('Sélectionne au moins une notion.');
      return;
    }
    setBusyDocId(docId);
    setError(null);
    try {
      const res = await teacherClient.batchValidateDocumentConcepts(docId, ids, mode, reason);
      replaceDocInState(res.document, res.dashboard);
      clearSelection(docId);
      setRejectingBatchDocId(null);
      setRejectReason('');
      await load(activeCategory);
      const labelMap = {
        draft: 'ajoutée(s) en brouillon',
        submit: 'soumise(s) pour validation',
        publish: 'validée(s), publiée(s) et indexée(s) dans le cerveau pédagogique',
        reject: 'refusée(s) avec motif',
      };
      onNotice(`${ids.length - res.errors.length} notion(s) ${labelMap[mode]}.`);
      if (res.errors.length > 0) {
        setError(`${res.errors.length} erreur(s) lors du traitement par lot.`);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Action par lot impossible.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleAddMissedConcept = async (e: React.FormEvent, doc: ImportedDocumentRecord) => {
    e.preventDefault();
    if (!newConceptTitle.trim()) return;
    setBusyDocId(doc.id);
    setError(null);
    try {
      const res = await teacherClient.addDocumentConcept(doc.id, {
        title: newConceptTitle.trim(),
        domainId: doc.domainId,
        chapter: newConceptChapter.trim() || doc.chapter,
        sourcePage: newConceptPage.trim() || undefined,
        definition: newConceptDef.trim(),
        detailedExplanation: newConceptExp.trim(),
        formulaLatex: newConceptFormula.trim() || undefined,
      });
      replaceDocInState(res.document);
      setAddingForDocId(null);
      setNewConceptTitle('');
      setNewConceptChapter('');
      setNewConceptPage('');
      setNewConceptDef('');
      setNewConceptExp('');
      setNewConceptFormula('');
      onNotice(`Notion « ${res.concept.title} » ajoutée au document.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ajout impossible.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleArchiveToggle = async (doc: ImportedDocumentRecord) => {
    setBusyDocId(doc.id);
    setError(null);
    try {
      const archive = doc.documentCategory !== 'archived';
      await teacherClient.archiveDocument(doc.id, archive);
      await load(activeCategory);
      onNotice(archive ? `Document « ${doc.filename} » archivé.` : `Document restauré.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Mise à jour impossible.');
    } finally {
      setBusyDocId(null);
    }
  };

  const handleReprocess = async (doc: ImportedDocumentRecord) => {
    setBusyDocId(doc.id);
    setError(null);
    try {
      const res = await teacherClient.reprocessDocument(doc.id);
      replaceDocInState(res.document, res.dashboard);
      setBusyDocId(null);
      void runProgressiveAnalysis(doc.id, false);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de préparer la réanalyse.');
      setBusyDocId(null);
    }
  };

  const handleDownload = async (doc: ImportedDocumentRecord) => {
    setError(null);
    try {
      await teacherClient.downloadDocument(doc.id, doc.filename);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Téléchargement impossible.');
    }
  };

  const handleOpenInForm = (doc: ImportedDocumentRecord, concept: ProposedConcept) => {
    onConvertConceptToDraft({
      title: concept.title,
      domainId: concept.domainId || doc.domainId,
      chapter: concept.chapter || doc.chapter,
      definition: concept.definition,
      detailedExplanation: concept.detailedExplanation,
      formulaLatex: concept.formulaLatex || concept.formulas?.[0]?.latex,
      sourceDocId: doc.id,
      sourceConceptId: concept.id,
    });
  };

  const totalDocs = Object.values(categoryCounts).reduce((a, b) => a + b, 0);

  const dashboardCards: Array<{ label: string; value: number; accent: string }> = [
    { label: 'Documents importés', value: dashboard.importedDocuments, accent: 'text-white' },
    { label: 'En cours d’analyse', value: dashboard.analyzingDocuments, accent: 'text-[#FFD700]' },
    { label: 'Entièrement analysés', value: dashboard.completedDocuments, accent: 'text-emerald-300' },
    { label: 'Connaissances extraites', value: dashboard.extractedConcepts, accent: 'text-white' },
    { label: 'En attente de validation', value: dashboard.pendingConcepts, accent: 'text-[#FFD700]' },
    { label: 'Publiées', value: dashboard.publishedConcepts, accent: 'text-emerald-300' },
    { label: 'Refusées', value: dashboard.rejectedConcepts, accent: 'text-red-300' },
    { label: 'Pages non traitées', value: dashboard.unprocessedPages, accent: 'text-amber-300' },
    { label: 'Erreurs éventuelles', value: dashboard.errorCount, accent: dashboard.errorCount > 0 ? 'text-red-300' : 'text-[#9FB3D1]' },
  ];

  return (
    <div className="space-y-5">
      <div>
        <h2 className="text-lg font-bold text-white">Apprentissage documentaire</h2>
        <p className="mt-0.5 text-xs text-[#9FB3D1]">
          Analyse progressive <strong>page par page sans limite de 55 000 caractères</strong>. Workflow strict : Importation → Extraction → Vérification → Soumission → Validation → Publication et indexation.
        </p>
      </div>

      {/* Tableau de bord documentaire (9 metrics) */}
      <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3 lg:grid-cols-9">
        {dashboardCards.map((card) => (
          <div
            key={card.label}
            className="rounded-xl border border-white/[0.08] bg-[#0B2348] p-3"
          >
            <div className={`font-mono text-xl font-bold ${card.accent}`}>{card.value}</div>
            <div className="mt-0.5 text-[10px] leading-tight text-[#9FB3D1]">{card.label}</div>
          </div>
        ))}
      </div>

      {/* Upload Workspace */}
      <div className="space-y-4 rounded-2xl border border-white/[0.1] bg-[#0B2348] p-4 sm:p-6">
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <div>
            <label className="mb-1.5 block text-xs text-[#C3D1E6]">Domaine par défaut</label>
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
            <label className="mb-1.5 block text-xs text-[#C3D1E6]">Chapitre de référence</label>
            <input
              type="text"
              list="doc-domain-chapters"
              value={chapter}
              onChange={(e) => setChapter(e.target.value)}
              placeholder="Ex. : Assurance des risques divers"
              className={inputCls}
            />
            {(() => {
              const dom = domains.find((d) => d.id === domainId);
              if (!dom?.chapters?.length) return null;
              return (
                <datalist id="doc-domain-chapters">
                  {dom.chapters.map((ch) => (
                    <option key={ch.id} value={ch.name} />
                  ))}
                </datalist>
              );
            })()}
          </div>
        </div>

        <input
          ref={fileRef}
          type="file"
          accept=".pdf,.docx,.pptx,.txt,.xlsx"
          className="hidden"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void processUpload(f);
          }}
        />

        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={handleDrop}
          className={`flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed px-4 py-6 text-center transition-colors ${
            dragActive
              ? 'border-[#FFD700] bg-[#FFD700]/10'
              : 'border-[#FFD700]/45 bg-[#061735]/70 hover:border-[#FFD700]'
          }`}
        >
          {uploading ? (
            <div className="w-full max-w-md space-y-2.5">
              <div className="flex items-center justify-center gap-2 text-xs font-medium text-white">
                <Loader2 className="h-4 w-4 animate-spin text-[#FFD700]" />
                <span>{uploadProgress?.step || 'Traitement en cours...'}</span>
              </div>
              <div className="h-2 w-full overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full bg-[#FFD700] transition-all duration-300"
                  style={{ width: `${uploadProgress?.pct ?? 40}%` }}
                />
              </div>
            </div>
          ) : (
            <>
              <Upload className="h-6 w-6 text-[#FFD700]" />
              <p className="text-sm font-semibold text-white">
                Glisse-dépose un document ici ou sélectionne un fichier
              </p>
              <p className="text-[11px] text-[#9FB3D1]">
                Formats : PDF (OCR par lot), DOCX, PPTX, TXT, XLSX · Taille max. : {maxFileSizeMb} Mo · Aucune troncature à 55 000 caractères
              </p>
              <button
                type="button"
                onClick={() => fileRef.current?.click()}
                className="mt-1 inline-flex min-h-[42px] items-center gap-2 rounded-xl bg-[#FFD700] px-4 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D]"
              >
                <Upload className="h-3.5 w-3.5" />
                <span>Choisir un document</span>
              </button>
            </>
          )}
        </div>

        {storageNotice && (
          <p className="text-[11px] leading-relaxed text-[#9FB3D1]/80">{storageNotice}</p>
        )}
      </div>

      {/* Duplicate Detection Banner */}
      {pendingDuplicate && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-400/40 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
          <div className="flex items-start gap-2">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFD700]" />
            <span>{pendingDuplicate.existingName}</span>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setPendingDuplicate(null)}
              className="min-h-[38px] rounded-xl border border-white/20 px-3 text-xs text-white hover:bg-white/10"
            >
              Annuler
            </button>
            <button
              type="button"
              onClick={() => void processUpload(pendingDuplicate.file, true)}
              className="min-h-[38px] rounded-xl bg-[#FFD700] px-3 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D]"
            >
              Analyser quand même
            </button>
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-200">
          {error}
        </div>
      )}

      {/* Document Library Categories */}
      <div className="scrollbar-navy flex gap-1.5 overflow-x-auto pb-1">
        {CATEGORY_TABS.map((tab) => {
          const count = tab.id === 'all' ? totalDocs : categoryCounts[tab.id] ?? 0;
          const active = activeCategory === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveCategory(tab.id)}
              className={`inline-flex min-h-[38px] shrink-0 items-center gap-1.5 rounded-xl px-3 text-xs font-medium transition-colors ${
                active
                  ? 'bg-[#FFD700] text-[#061735]'
                  : 'border border-white/[0.08] bg-[#0B2348] text-[#C3D1E6] hover:text-white'
              }`}
            >
              <span>{tab.label}</span>
              <span className="font-mono text-[11px] opacity-80">{count}</span>
            </button>
          );
        })}
      </div>

      {/* Document List */}
      {loading ? (
        <div className="h-32 animate-pulse rounded-2xl bg-[#0B2348]/70" />
      ) : documents.length === 0 ? (
        <div className="rounded-2xl border border-white/[0.08] bg-[#0B2348] p-8 text-center text-sm text-[#9FB3D1]">
          Aucun document dans cette catégorie.
        </div>
      ) : (
        <div className="space-y-4">
          {documents.map((doc) => {
            const expanded = expandedDocId === doc.id;
            const selected = selectedByDoc[doc.id] ?? [];
            const isBusy = busyDocId === doc.id;
            const isRunning = runningDocId === doc.id;
            const canEditDoc = isAdmin || doc.authorId === user.id;
            const DocIcon = doc.fileType === 'xlsx' ? FileSpreadsheet : FileText;

            const totalUnits = doc.pageUnits?.length || doc.pageCount || 0;
            const doneUnits = doc.pageUnits
              ? doc.pageUnits.filter((u) => u.status === 'done').length
              : (doc.pagesProcessed ?? 0);
            const errorUnits = doc.pageUnits
              ? doc.pageUnits.filter((u) => u.status === 'error').length
              : 0;
            const remainingUnits = Math.max(0, totalUnits - doneUnits);
            const progressPct = totalUnits > 0 ? Math.round((doneUnits / totalUnits) * 100) : 0;
            const pState: DocumentProcessingState =
              doc.processingState ??
              (doc.extractionStatus === 'erreur'
                ? 'error'
                : remainingUnits > 0 || errorUnits > 0
                  ? 'partial'
                  : 'completed');
            const pMeta = PROCESSING_STATE_LABELS[pState];

            return (
              <article
                key={doc.id}
                className="overflow-hidden rounded-2xl border border-white/[0.1] bg-[#0B2348]"
              >
                {/* Header row */}
                <div className="flex flex-wrap items-start justify-between gap-3 p-4 sm:p-5">
                  <button
                    type="button"
                    onClick={() => setExpandedDocId(expanded ? null : doc.id)}
                    className="flex min-w-0 flex-1 items-start gap-3 text-left"
                  >
                    <DocIcon className="mt-0.5 h-5 w-5 shrink-0 text-[#FFD700]" />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                        <h3 className="truncate text-sm font-semibold text-white">
                          {doc.filename}
                        </h3>
                        <span className="font-mono text-[11px] uppercase text-[#FFD700]">
                          {doc.fileType}
                        </span>
                        <span className={`text-[11px] font-semibold ${pMeta.color}`}>
                          · {pMeta.label}
                        </span>
                      </div>
                      <p className="mt-0.5 text-xs text-[#9FB3D1]">
                        {doc.domainName || doc.domainId} · {doc.chapter} · {formatSize(doc.sizeBytes)} ·{' '}
                        {new Date(doc.createdAt).toLocaleDateString('fr-FR')} · {doc.authorName}
                        {doc.totalExtractedChars ? (
                          <span> · {doc.totalExtractedChars.toLocaleString('fr-FR')} car.</span>
                        ) : null}
                      </p>

                      {/* Real Progress Bar */}
                      {totalUnits > 0 && (
                        <div className="mt-2.5 max-w-xl space-y-1">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#C3D1E6]">
                            <span>
                              Progression : <strong className="font-mono text-white">{doneUnits}/{totalUnits}</strong> page(s)/unité(s) ({progressPct} %)
                            </span>
                            <span className="font-mono">
                              {remainingUnits > 0 && (
                                <span className="text-amber-300">{remainingUnits} restante(s)</span>
                              )}
                              {errorUnits > 0 && (
                                <span className="ml-2 text-red-300">{errorUnits} erreur(s)</span>
                              )}
                              {remainingUnits === 0 && errorUnits === 0 && (
                                <span className="text-emerald-300">Complet</span>
                              )}
                            </span>
                          </div>
                          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                            <div
                              className={`h-full transition-all duration-300 ${
                                errorUnits > 0
                                  ? 'bg-amber-400'
                                  : remainingUnits === 0
                                    ? 'bg-emerald-400'
                                    : 'bg-[#FFD700]'
                              }`}
                              style={{ width: `${progressPct}%` }}
                            />
                          </div>
                        </div>
                      )}

                      <p className="mt-1.5 text-[11px] text-[#C3D1E6]">
                        Dossier : {doc.documentCategory ? CATEGORY_LABELS[doc.documentCategory] : doc.extractionStatus}
                        {doc.ocrUsed && <span className="text-[#FFD700]"> · OCR appliqué</span>}
                        <span> · {doc.proposedConcepts.length} notion(s)</span>
                        {(doc.extractedTables?.length ?? 0) > 0 && (
                          <span> · {doc.extractedTables!.length} tableau(x)</span>
                        )}
                      </p>
                    </div>
                    {expanded ? (
                      <ChevronUp className="h-4 w-4 shrink-0 text-[#9FB3D1]" />
                    ) : (
                      <ChevronDown className="h-4 w-4 shrink-0 text-[#9FB3D1]" />
                    )}
                  </button>

                  {/* Document actions */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {canEditDoc && isRunning && (
                      <button
                        type="button"
                        onClick={() => void handlePauseAnalysis(doc.id)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-amber-400/40 bg-amber-500/15 px-3 text-[11px] font-semibold text-amber-200 hover:bg-amber-500/25"
                      >
                        <Pause className="h-3.5 w-3.5" />
                        <span>Pause</span>
                      </button>
                    )}
                    {canEditDoc && !isRunning && remainingUnits > 0 && (
                      <button
                        type="button"
                        onClick={() => void runProgressiveAnalysis(doc.id, errorUnits > 0)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl bg-[#FFD700] px-3 text-[11px] font-semibold text-[#061735] hover:bg-[#FFE44D]"
                      >
                        <Play className="h-3.5 w-3.5" />
                        <span>
                          {doneUnits > 0 ? 'Reprendre l’analyse' : 'Lancer l’analyse'}
                        </span>
                      </button>
                    )}
                    {canEditDoc && !isRunning && errorUnits > 0 && remainingUnits === errorUnits && (
                      <button
                        type="button"
                        onClick={() => void runProgressiveAnalysis(doc.id, true)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-red-400/40 bg-red-500/15 px-3 text-[11px] font-semibold text-red-200 hover:bg-red-500/25"
                      >
                        <RefreshCw className="h-3.5 w-3.5" />
                        <span>Réessayer erreurs ({errorUnits})</span>
                      </button>
                    )}
                    {doc.localVaultKey && canEditDoc && (
                      <button
                        type="button"
                        onClick={() => void handleDownload(doc)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/[0.12] bg-[#061735] px-2.5 text-[11px] text-[#C3D1E6] hover:text-white"
                      >
                        <Download className="h-3.5 w-3.5" />
                        <span>Original</span>
                      </button>
                    )}
                    {doc.localVaultKey && canEditDoc && !isRunning && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleReprocess(doc)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/[0.12] bg-[#061735] px-2.5 text-[11px] text-[#C3D1E6] hover:text-white disabled:opacity-50"
                        title="Relancer l'analyse complète page par page depuis le début"
                      >
                        <RefreshCw className={`h-3.5 w-3.5 ${isBusy ? 'animate-spin' : ''}`} />
                        <span>Réanalyser</span>
                      </button>
                    )}
                    {canEditDoc && !isRunning && (
                      <button
                        type="button"
                        disabled={isBusy}
                        onClick={() => void handleArchiveToggle(doc)}
                        className="inline-flex min-h-[38px] items-center gap-1 rounded-xl border border-white/[0.12] bg-[#061735] px-2.5 text-[11px] text-[#C3D1E6] hover:text-white disabled:opacity-50"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        <span>{doc.documentCategory === 'archived' ? 'Restaurer' : 'Archiver'}</span>
                      </button>
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="space-y-4 border-t border-white/[0.08] bg-[#081C3F]/50 p-4 sm:p-5">
                    {/* Honest warning when incomplete */}
                    {(remainingUnits > 0 || errorUnits > 0) && (
                      <div className="flex items-start gap-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-100">
                        <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-[#FFD700]" />
                        <span>
                          Ce document n’est <strong>pas encore entièrement analysé</strong> ({doneUnits}/{totalUnits} page(s) traitée(s)
                          {remainingUnits > 0 ? `, ${remainingUnits} restante(s)` : ''}
                          {errorUnits > 0 ? `, ${errorUnits} en erreur` : ''}). Clique sur <strong>Reprendre l’analyse</strong> pour poursuivre sans recommencer depuis le début.
                        </span>
                      </div>
                    )}

                    {/* Per-page status grid */}
                    {doc.pageUnits && doc.pageUnits.length > 0 && (
                      <details open={remainingUnits > 0 || errorUnits > 0} className="rounded-xl border border-white/[0.08] bg-[#061735]/70 p-3">
                        <summary className="cursor-pointer text-xs font-medium text-[#C3D1E6]">
                          Suivi détaillé par page/unité ({doneUnits}/{totalUnits} terminées)
                        </summary>
                        <div className="mt-2.5 flex flex-wrap gap-1.5">
                          {doc.pageUnits.map((u) => (
                            <div
                              key={u.index}
                              title={
                                u.error
                                  ? `Erreur : ${u.error}`
                                  : `Page ${u.pageLabel} · ${u.charCount} car. · ${u.conceptsCount} notion(s)`
                              }
                              className={`rounded-lg border px-2 py-1 font-mono text-[10px] ${
                                u.status === 'done'
                                  ? 'border-emerald-400/30 bg-emerald-500/15 text-emerald-300'
                                  : u.status === 'error'
                                    ? 'border-red-400/40 bg-red-500/15 text-red-300'
                                    : u.status === 'processing'
                                      ? 'animate-pulse border-[#FFD700]/50 bg-[#FFD700]/15 text-[#FFD700]'
                                      : 'border-white/10 bg-white/[0.03] text-[#9FB3D1]'
                              }`}
                            >
                              p.{u.pageLabel}
                              {u.status === 'done' ? ` (${u.conceptsCount})` : u.status === 'error' ? ' !' : ''}
                            </div>
                          ))}
                        </div>
                      </details>
                    )}

                    {/* Warnings */}
                    {(doc.extractionWarnings?.length ?? 0) > 0 && (
                      <div className="space-y-1 rounded-xl border border-amber-400/30 bg-amber-500/10 p-3 text-xs text-amber-100">
                        <div className="flex items-center gap-1.5 font-semibold text-[#FFD700]">
                          <AlertTriangle className="h-3.5 w-3.5" />
                          <span>Points d’attention lors de l’extraction</span>
                        </div>
                        <ul className="list-disc space-y-0.5 pl-4">
                          {doc.extractionWarnings!.map((w, i) => (
                            <li key={i}>{w}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {/* Chapters */}
                    {(doc.chapters?.length ?? 0) > 0 && (
                      <div className="space-y-2">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-[#C3D1E6]">
                          Chapitres détectés ({doc.chapters!.length})
                        </h4>
                        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                          {doc.chapters!.map((ch) => (
                            <div
                              key={ch.id}
                              className="rounded-xl border border-white/[0.08] bg-[#061735]/80 p-3 text-xs"
                            >
                              <div className="font-semibold text-white">{ch.title}</div>
                              {ch.pageStart && (
                                <div className="mt-0.5 font-mono text-[11px] text-[#FFD700]">
                                  p. {ch.pageStart}
                                  {ch.pageEnd && ch.pageEnd !== ch.pageStart ? `–${ch.pageEnd}` : ''}
                                </div>
                              )}
                              <p className="mt-1 text-[#9FB3D1]">{ch.summary}</p>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* Extracted Tables */}
                    {(doc.extractedTables?.length ?? 0) > 0 && (
                      <details className="rounded-xl border border-white/[0.08] bg-[#061735]/70 p-3">
                        <summary className="cursor-pointer text-xs font-medium text-[#C3D1E6]">
                          Tableaux extraits ({doc.extractedTables!.length})
                        </summary>
                        <div className="mt-2 space-y-3">
                          {doc.extractedTables!.map((tbl) => (
                            <div key={tbl.id}>
                              <div className="mb-1 text-[11px] font-semibold text-[#FFD700]">
                                {tbl.title}
                                {tbl.page ? ` — p. ${tbl.page}` : ''}
                              </div>
                              <pre className="scrollbar-navy overflow-auto whitespace-pre rounded-lg bg-[#041025] p-2.5 font-mono text-[11px] text-[#C3D1E6]">
                                {tbl.markdown}
                              </pre>
                            </div>
                          ))}
                        </div>
                      </details>
                    )}

                    {/* Processing History */}
                    {(doc.processingLogs?.length ?? 0) > 0 && (
                      <details className="rounded-xl border border-white/[0.08] bg-[#061735]/70 p-3">
                        <summary className="flex cursor-pointer items-center gap-1.5 text-xs font-medium text-[#C3D1E6]">
                          <History className="h-3.5 w-3.5 text-[#FFD700]" />
                          <span>Historique des traitements ({doc.processingLogs!.length})</span>
                        </summary>
                        <ul className="mt-2 max-h-56 space-y-1 overflow-auto text-[11px]">
                          {doc.processingLogs!.map((log) => (
                            <li key={log.id} className="flex flex-wrap gap-x-2 text-[#9FB3D1]">
                              <span className="font-mono text-[#C3D1E6]">
                                {new Date(log.timestamp).toLocaleTimeString('fr-FR')}
                              </span>
                              <span
                                className={
                                  log.status === 'error'
                                    ? 'text-red-300'
                                    : log.status === 'warning'
                                      ? 'text-[#FFD700]'
                                      : 'text-emerald-300'
                                }
                              >
                                [{log.step}]
                              </span>
                              <span>{log.message}</span>
                            </li>
                          ))}
                        </ul>
                      </details>
                    )}

                    {/* Extracted Notions Verification & Validation Panel (Steps C→F) */}
                    <div className="space-y-3 border-t border-white/[0.08] pt-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-semibold text-[#FFD700]">
                            Vérification & validation des notions extraites ({doc.proposedConcepts.length})
                          </span>
                          {canEditDoc && doc.proposedConcepts.length > 0 && (
                            <button
                              type="button"
                              onClick={() => selectAllDrafts(doc)}
                              className="text-[11px] text-[#9FB3D1] underline hover:text-white"
                            >
                              Tout sélectionner / désélectionner
                            </button>
                          )}
                        </div>
                        {canEditDoc && (
                          <button
                            type="button"
                            onClick={() =>
                              setAddingForDocId(addingForDocId === doc.id ? null : doc.id)
                            }
                            className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-white/[0.14] bg-[#061735] px-3 text-[11px] font-medium text-white hover:border-[#FFD700]"
                          >
                            <Plus className="h-3.5 w-3.5 text-[#FFD700]" />
                            <span>Ajouter une notion</span>
                          </button>
                        )}
                      </div>

                      {/* Batch Toolbar */}
                      {selected.length > 0 && canEditDoc && (
                        <div className="space-y-2 rounded-xl border border-[#FFD700]/40 bg-[#FFD700]/10 px-3 py-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <span className="text-xs font-medium text-white">
                              {selected.length} notion(s) sélectionnée(s)
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {selected.length >= 2 && (
                                <button
                                  type="button"
                                  disabled={isBusy}
                                  onClick={() => void handleMergeSelected(doc.id)}
                                  className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-white/20 bg-[#061735] px-2.5 text-[11px] font-medium text-white hover:border-[#FFD700]"
                                >
                                  <GitMerge className="h-3.5 w-3.5" />
                                  <span>Fusionner doublons</span>
                                </button>
                              )}
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleBatch(doc.id, 'draft')}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-white/20 bg-[#061735] px-2.5 text-[11px] font-medium text-white hover:border-[#FFD700]"
                              >
                                <span>Lot → Brouillons</span>
                              </button>
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleBatch(doc.id, 'submit')}
                                className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-[#FFD700]/40 bg-[#061735] px-2.5 text-[11px] font-semibold text-[#FFD700] hover:bg-[#FFD700]/10"
                              >
                                <Send className="h-3.5 w-3.5" />
                                <span>Soumettre le lot</span>
                              </button>
                              {isAdmin && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => void handleBatch(doc.id, 'publish')}
                                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl bg-emerald-500 px-3 text-[11px] font-semibold text-[#061735] hover:bg-emerald-400"
                                  >
                                    <CheckCircle2 className="h-3.5 w-3.5" />
                                    <span>Valider et publier le lot</span>
                                  </button>
                                  <button
                                    type="button"
                                    disabled={isBusy}
                                    onClick={() => {
                                      setRejectingBatchDocId(
                                        rejectingBatchDocId === doc.id ? null : doc.id,
                                      );
                                      setRejectReason('');
                                    }}
                                    className="inline-flex min-h-[36px] items-center gap-1 rounded-xl border border-red-400/40 bg-red-500/15 px-2.5 text-[11px] font-medium text-red-200 hover:bg-red-500/25"
                                  >
                                    <XCircle className="h-3.5 w-3.5" />
                                    <span>Refuser le lot</span>
                                  </button>
                                </>
                              )}
                            </div>
                          </div>

                          {isAdmin && rejectingBatchDocId === doc.id && (
                            <div className="space-y-2 rounded-lg border border-red-400/30 bg-[#061735] p-2.5">
                              <input
                                value={rejectReason}
                                onChange={(e) => setRejectReason(e.target.value)}
                                placeholder="Motif obligatoire du refus pour ce lot..."
                                className={inputCls}
                              />
                              <div className="flex gap-2">
                                <button
                                  type="button"
                                  disabled={!rejectReason.trim() || isBusy}
                                  onClick={() =>
                                    void handleBatch(doc.id, 'reject', rejectReason.trim())
                                  }
                                  className="min-h-[36px] rounded-lg bg-red-500 px-3 text-xs font-semibold text-white disabled:opacity-50"
                                >
                                  Confirmer le refus du lot
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setRejectingBatchDocId(null)}
                                  className="min-h-[36px] px-3 text-xs text-[#9FB3D1]"
                                >
                                  Annuler
                                </button>
                              </div>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Add missed notion form */}
                      {addingForDocId === doc.id && (
                        <form
                          onSubmit={(e) => void handleAddMissedConcept(e, doc)}
                          className="space-y-2.5 rounded-xl border border-[#FFD700]/30 bg-[#061735] p-3.5"
                        >
                          <div className="text-xs font-semibold text-white">
                            Ajouter une notion manquante extraite du document
                          </div>
                          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                            <input
                              required
                              value={newConceptTitle}
                              onChange={(e) => setNewConceptTitle(e.target.value)}
                              placeholder="Titre de la notion"
                              className={inputCls}
                            />
                            <input
                              value={newConceptChapter}
                              onChange={(e) => setNewConceptChapter(e.target.value)}
                              placeholder={`Chapitre (${doc.chapter})`}
                              className={inputCls}
                            />
                            <input
                              value={newConceptPage}
                              onChange={(e) => setNewConceptPage(e.target.value)}
                              placeholder="Page d’origine (ex. 4)"
                              className={inputCls}
                            />
                          </div>
                          <textarea
                            rows={2}
                            value={newConceptDef}
                            onChange={(e) => setNewConceptDef(e.target.value)}
                            placeholder="Définition issue du document..."
                            className={inputCls}
                          />
                          <textarea
                            rows={2}
                            value={newConceptExp}
                            onChange={(e) => setNewConceptExp(e.target.value)}
                            placeholder="Explication détaillée..."
                            className={inputCls}
                          />
                          <input
                            value={newConceptFormula}
                            onChange={(e) => setNewConceptFormula(e.target.value)}
                            placeholder="Formule LaTeX (optionnelle)"
                            className={inputCls}
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setAddingForDocId(null)}
                              className="min-h-[38px] rounded-xl border border-white/15 px-3 text-xs text-[#C3D1E6]"
                            >
                              Annuler
                            </button>
                            <button
                              type="submit"
                              disabled={isBusy}
                              className="min-h-[38px] rounded-xl bg-[#FFD700] px-4 text-xs font-semibold text-[#061735]"
                            >
                              Ajouter
                            </button>
                          </div>
                        </form>
                      )}

                      {doc.proposedConcepts.length === 0 ? (
                        <p className="text-xs text-[#9FB3D1]">
                          {isRunning
                            ? 'Extraction des notions en cours sur les premières pages...'
                            : 'Aucune notion extraite pour l’instant. Lance ou reprends l’analyse.'}
                        </p>
                      ) : (
                        <div className="space-y-2.5">
                          {doc.proposedConcepts.map((concept) => {
                            const status = getConceptStatus(concept);
                            const statusMeta = CONCEPT_STATUS_META[status];
                            const isPublished = status === 'published';
                            const isArchived = status === 'archived';
                            const isSelected = selected.includes(concept.id);
                            const isRejecting =
                              rejectingConcept?.docId === doc.id &&
                              rejectingConcept?.conceptId === concept.id;

                            return (
                              <div
                                key={concept.id}
                                className={`space-y-2 rounded-xl border p-3.5 ${
                                  isSelected
                                    ? 'border-[#FFD700]/60 bg-[#061735]'
                                    : 'border-white/[0.08] bg-[#061735]/80'
                                }`}
                              >
                                <div className="flex flex-wrap items-start justify-between gap-2">
                                  <div className="flex min-w-0 flex-1 items-start gap-2.5">
                                    {!isPublished && !isArchived && canEditDoc && (
                                      <input
                                        type="checkbox"
                                        checked={isSelected}
                                        onChange={() => toggleConceptSelection(doc.id, concept.id)}
                                        className="mt-1 h-4 w-4 accent-[#FFD700]"
                                        aria-label={`Sélectionner ${concept.title}`}
                                      />
                                    )}
                                    <div className="min-w-0 flex-1">
                                      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                        <span className="text-sm font-semibold text-white">
                                          {concept.title}
                                        </span>
                                        {concept.sourcePage && (
                                          <span className="font-mono text-[11px] text-[#FFD700]">
                                            p. {concept.sourcePage}
                                          </span>
                                        )}
                                        <span
                                          className={`rounded-md border px-1.5 py-0.5 text-[10px] font-semibold ${statusMeta.badgeCls}`}
                                        >
                                          {statusMeta.label}
                                        </span>
                                        <span className={`text-[11px] ${confidenceStyle(concept.confidence)}`}>
                                          {confidenceLabel(concept.confidence)}
                                        </span>
                                      </div>
                                      <p className="mt-0.5 text-[11px] text-[#9FB3D1]">
                                        {concept.chapter}
                                        {(concept.formulas?.length ?? 0) > 0 && (
                                          <span> · {concept.formulas!.length} formule(s)</span>
                                        )}
                                        {(concept.variables?.length ?? 0) > 0 && (
                                          <span> · {concept.variables!.length} variable(s)</span>
                                        )}
                                        {(concept.examples?.length ?? 0) > 0 && (
                                          <span> · {concept.examples!.length} exemple(s)</span>
                                        )}
                                        {(concept.exercises?.length ?? 0) > 0 && (
                                          <span> · {concept.exercises!.length} exercice(s)</span>
                                        )}
                                        {concept.moderatorName && isPublished && (
                                          <span className="text-emerald-300">
                                            {' '}· mod/{concept.moderatorName}
                                          </span>
                                        )}
                                      </p>
                                      {concept.definition && (
                                        <p className="mt-1.5 text-xs leading-relaxed text-[#E8EEF7]">
                                          {concept.definition}
                                        </p>
                                      )}
                                      {concept.detailedExplanation && (
                                        <p className="mt-1 text-xs leading-relaxed text-[#9FB3D1]">
                                          {concept.detailedExplanation}
                                        </p>
                                      )}
                                      {status === 'rejected' && concept.rejectionReason && (
                                        <div className="mt-2 rounded-lg border border-red-400/25 bg-red-500/10 px-2.5 py-1.5 text-[11px] text-red-200">
                                          <strong>Motif du refus :</strong> {concept.rejectionReason}
                                        </div>
                                      )}
                                      {(concept.formulas?.length ?? 0) > 0 ? (
                                        <div className="mt-1.5 space-y-0.5 font-mono text-[11px] text-[#FFD700]">
                                          {concept.formulas!.map((f, idx) => (
                                            <div key={idx}>
                                              {f.label} : {f.latex}
                                            </div>
                                          ))}
                                        </div>
                                      ) : (
                                        concept.formulaLatex && (
                                          <div className="mt-1.5 font-mono text-[11px] text-[#FFD700]">
                                            {concept.formulaLatex}
                                          </div>
                                        )
                                      )}
                                      {(concept.warnings?.length ?? 0) > 0 && (
                                        <p className="mt-1 text-[11px] text-amber-200">
                                          Attention : {concept.warnings!.join(' · ')}
                                        </p>
                                      )}
                                      {concept.mergedFromTitles && concept.mergedFromTitles.length > 0 && (
                                        <p className="mt-1 text-[11px] text-[#9FB3D1]">
                                          Fusionnée depuis : {concept.mergedFromTitles.join(', ')}
                                        </p>
                                      )}
                                    </div>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-end gap-1.5 border-t border-white/[0.06] pt-2">
                                  {isPublished ? (
                                    <>
                                      <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-300">
                                        <CheckCircle2 className="h-3.5 w-3.5" />
                                        <span>Accessible au chat</span>
                                      </span>
                                      {isAdmin && (
                                        <button
                                          type="button"
                                          disabled={isBusy}
                                          onClick={() =>
                                            void handleReviewConcept(doc.id, concept.id, 'archive')
                                          }
                                          className="inline-flex min-h-[34px] items-center gap-1 rounded-lg border border-white/15 px-2.5 text-[11px] text-[#9FB3D1] hover:text-white"
                                        >
                                          <Archive className="h-3 w-3" />
                                          <span>Archiver</span>
                                        </button>
                                      )}
                                    </>
                                  ) : (
                                    <>
                                      {canEditDoc && !isArchived && (
                                        <>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              setEditingConcept({
                                                docId: doc.id,
                                                concept: { ...concept },
                                              })
                                            }
                                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/[0.12] px-2.5 text-[11px] text-[#C3D1E6] hover:text-white"
                                          >
                                            <Pencil className="h-3 w-3" />
                                            <span>Modifier</span>
                                          </button>
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() => void handleSplitConcept(doc.id, concept.id)}
                                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/[0.12] px-2.5 text-[11px] text-[#C3D1E6] hover:text-white"
                                          >
                                            <Scissors className="h-3 w-3" />
                                            <span>Scinder</span>
                                          </button>
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() => void handleDeleteConcept(doc.id, concept.id)}
                                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-400/25 px-2.5 text-[11px] text-red-200 hover:bg-red-500/10"
                                          >
                                            <Trash2 className="h-3 w-3" />
                                            <span>Supprimer</span>
                                          </button>
                                          <button
                                            type="button"
                                            onClick={() => handleOpenInForm(doc, concept)}
                                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/[0.14] px-2.5 text-[11px] text-white hover:border-[#FFD700]"
                                          >
                                            <span>Formulaire</span>
                                            <ArrowRight className="h-3 w-3" />
                                          </button>
                                          {!concept.convertedKnowledgeId && (
                                            <button
                                              type="button"
                                              disabled={isBusy}
                                              onClick={() =>
                                                void handleDirectConvert(doc.id, concept.id, false)
                                              }
                                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-white/20 bg-white/[0.04] px-2.5 text-[11px] font-medium text-white hover:border-[#FFD700]"
                                            >
                                              <span>Brouillon</span>
                                            </button>
                                          )}
                                          {(status === 'draft' || status === 'rejected') && (
                                            <button
                                              type="button"
                                              disabled={isBusy}
                                              onClick={() =>
                                                void handleSubmitConcept(doc.id, concept.id)
                                              }
                                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-[#FFD700] px-3 text-[11px] font-semibold text-[#061735] hover:bg-[#FFE44D]"
                                            >
                                              <Send className="h-3 w-3" />
                                              <span>Soumettre</span>
                                            </button>
                                          )}
                                        </>
                                      )}

                                      {/* Moderator-only Validation & Rejection */}
                                      {isAdmin && !isArchived && (
                                        <>
                                          <button
                                            type="button"
                                            disabled={isBusy}
                                            onClick={() =>
                                              void handleReviewConcept(doc.id, concept.id, 'publish')
                                            }
                                            className="inline-flex min-h-[36px] items-center gap-1 rounded-lg bg-emerald-500 px-3 text-[11px] font-semibold text-[#061735] hover:bg-emerald-400"
                                          >
                                            <CheckCircle2 className="h-3 w-3" />
                                            <span>Valider et publier</span>
                                          </button>
                                          {status !== 'rejected' && (
                                            <button
                                              type="button"
                                              disabled={isBusy}
                                              onClick={() => {
                                                setRejectingConcept(
                                                  isRejecting
                                                    ? null
                                                    : { docId: doc.id, conceptId: concept.id },
                                                );
                                                setRejectReason('');
                                              }}
                                              className="inline-flex min-h-[36px] items-center gap-1 rounded-lg border border-red-400/35 bg-red-500/10 px-2.5 text-[11px] font-medium text-red-200 hover:bg-red-500/20"
                                            >
                                              <XCircle className="h-3 w-3" />
                                              <span>Refuser</span>
                                            </button>
                                          )}
                                        </>
                                      )}
                                    </>
                                  )}
                                </div>

                                {isAdmin && isRejecting && (
                                  <div className="space-y-2 rounded-lg border border-red-400/25 bg-[#0B2348] p-2.5">
                                    <input
                                      value={rejectReason}
                                      onChange={(e) => setRejectReason(e.target.value)}
                                      placeholder="Motif obligatoire du refus..."
                                      className={inputCls}
                                    />
                                    <div className="flex gap-2">
                                      <button
                                        type="button"
                                        disabled={!rejectReason.trim() || isBusy}
                                        onClick={() =>
                                          void handleReviewConcept(
                                            doc.id,
                                            concept.id,
                                            'reject',
                                            rejectReason.trim(),
                                          )
                                        }
                                        className="min-h-[36px] rounded-lg bg-red-500 px-3 text-xs font-semibold text-white disabled:opacity-50"
                                      >
                                        Confirmer le refus
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => setRejectingConcept(null)}
                                        className="min-h-[36px] px-3 text-xs text-[#9FB3D1]"
                                      >
                                        Annuler
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}

      {/* Concept Editor Modal */}
      {editingConcept && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-3 backdrop-blur-sm sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label="Corriger la notion extraite"
        >
          <form
            onSubmit={(e) => void handleSaveEditedConcept(e)}
            className="scrollbar-navy max-h-[90vh] w-full max-w-2xl space-y-3 overflow-y-auto rounded-2xl border border-[#FFD700]/30 bg-[#0B2348] p-5 shadow-2xl"
          >
            <h3 className="text-base font-bold text-white">Corriger la notion extraite</h3>

            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs text-[#C3D1E6]">Titre</label>
                <input
                  required
                  value={editingConcept.concept.title}
                  onChange={(e) =>
                    setEditingConcept({
                      ...editingConcept,
                      concept: { ...editingConcept.concept, title: e.target.value },
                    })
                  }
                  className={inputCls}
                />
              </div>
              <div>
                <label className="mb-1 block text-xs text-[#C3D1E6]">Domaine</label>
                <select
                  value={editingConcept.concept.domainId || domains[0]?.id}
                  onChange={(e) =>
                    setEditingConcept({
                      ...editingConcept,
                      concept: { ...editingConcept.concept, domainId: e.target.value },
                    })
                  }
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
                <label className="mb-1 block text-xs text-[#C3D1E6]">Page d’origine</label>
                <input
                  value={editingConcept.concept.sourcePage ?? ''}
                  onChange={(e) =>
                    setEditingConcept({
                      ...editingConcept,
                      concept: { ...editingConcept.concept, sourcePage: e.target.value },
                    })
                  }
                  placeholder="Ex. : 3"
                  className={inputCls}
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1 block text-xs text-[#C3D1E6]">Chapitre associé</label>
                <input
                  value={editingConcept.concept.chapter}
                  onChange={(e) =>
                    setEditingConcept({
                      ...editingConcept,
                      concept: { ...editingConcept.concept, chapter: e.target.value },
                    })
                  }
                  className={inputCls}
                />
              </div>
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#C3D1E6]">Définition</label>
              <textarea
                rows={3}
                value={editingConcept.concept.definition}
                onChange={(e) =>
                  setEditingConcept({
                    ...editingConcept,
                    concept: { ...editingConcept.concept, definition: e.target.value },
                  })
                }
                className={inputCls}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#C3D1E6]">Explications détaillées</label>
              <textarea
                rows={5}
                value={editingConcept.concept.detailedExplanation}
                onChange={(e) =>
                  setEditingConcept({
                    ...editingConcept,
                    concept: { ...editingConcept.concept, detailedExplanation: e.target.value },
                  })
                }
                className={inputCls}
              />
            </div>

            <div>
              <label className="mb-1 block text-xs text-[#C3D1E6]">Formule principale (LaTeX)</label>
              <input
                value={editingConcept.concept.formulaLatex ?? ''}
                onChange={(e) =>
                  setEditingConcept({
                    ...editingConcept,
                    concept: { ...editingConcept.concept, formulaLatex: e.target.value },
                  })
                }
                placeholder="Ex. : Prime = Taux \times Capital"
                className={inputCls}
              />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingConcept(null)}
                className="min-h-[42px] rounded-xl border border-white/15 px-4 text-xs text-[#C3D1E6] hover:text-white"
              >
                Annuler
              </button>
              <button
                type="submit"
                disabled={busyDocId === editingConcept.docId}
                className="min-h-[42px] rounded-xl bg-[#FFD700] px-5 text-xs font-semibold text-[#061735] hover:bg-[#FFE44D]"
              >
                Enregistrer les corrections
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
