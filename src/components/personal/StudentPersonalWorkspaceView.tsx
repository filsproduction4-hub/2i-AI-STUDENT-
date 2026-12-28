import React, { useState, useEffect, useMemo } from 'react';
import { personalClient, type StudentWorkspacePayload } from '../../services/personalClient';
import type {
  StudentNoteRecord,
  StudentSheetRecord,
  StudentPersonalDocumentRecord,
  StudentFolderRecord,
  StudentFavoriteRecord,
  StudentCalendarEventRecord,
  StudentTaskRecord,
  TeacherUser,
} from '../../types';

interface StudentPersonalWorkspaceViewProps {
  currentUser: TeacherUser | null;
  domains: Array<{ id: string; name: string }>;
  activeTab?: 'library' | 'notes' | 'sheets' | 'docs' | 'planning' | 'tasks';
  onSelectTab?: (tab: 'library' | 'notes' | 'sheets' | 'docs' | 'planning' | 'tasks') => void;
}

export const StudentPersonalWorkspaceView: React.FC<StudentPersonalWorkspaceViewProps> = ({
  currentUser,
  domains,
  activeTab = 'library',
  onSelectTab,
}) => {
  const [currentTab, setCurrentTab] = useState<'library' | 'notes' | 'sheets' | 'docs' | 'planning' | 'tasks'>(activeTab);
  const [workspace, setWorkspace] = useState<StudentWorkspacePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  // Note editor state
  const [selectedNote, setSelectedNote] = useState<StudentNoteRecord | null>(null);
  const [noteTitle, setNoteTitle] = useState('');
  const [noteContent, setNoteContent] = useState('');
  const [noteDomainId, setNoteDomainId] = useState('');
  const [noteChapter, setNoteChapter] = useState('');
  const [saveStatus, setSaveStatus] = useState<'saved' | 'saving' | 'unsaved'>('saved');

  // Sheet editor state
  const [selectedSheet, setSelectedSheet] = useState<StudentSheetRecord | null>(null);
  const [sheetTitle, setSheetTitle] = useState('');
  const [sheetDef, setSheetDef] = useState('');
  const [sheetExpl, setSheetExpl] = useState('');
  const [sheetFormulas, setSheetFormulas] = useState('');
  const [sheetExamples, setSheetExamples] = useState('');
  const [sheetDomainId, setSheetDomainId] = useState('');
  const [sheetChapter, setSheetChapter] = useState('');

  // Task state
  const [newTaskTitle, setNewTaskTitle] = useState('');
  const [newTaskDueDate, setNewTaskDueDate] = useState('');
  const [newTaskPriority, setNewTaskPriority] = useState<'basse' | 'moyenne' | 'haute'>('moyenne');
  const [newTaskDomainId, setNewTaskDomainId] = useState('');

  // Calendar event state
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDesc, setNewEventDesc] = useState('');
  const [newEventType, setNewEventType] = useState<'revision' | 'homework' | 'exam' | 'study' | 'deadline'>('study');
  const [newEventStart, setNewEventStart] = useState('');

  // Folder & Doc upload state
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderType, setNewFolderType] = useState<'document' | 'note' | 'sheet'>('document');

  useEffect(() => {
    loadWorkspace();
  }, []);

  async function loadWorkspace() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const data = await personalClient.getWorkspace();
      setWorkspace(data);
    } catch (err: any) {
      setErrorMsg(err.message || 'Impossible de charger l’espace personnel.');
    } finally {
      setLoading(false);
    }
  }

  // Auto-save note effect
  useEffect(() => {
    if (!selectedNote) return;
    setSaveStatus('unsaved');
    const timer = setTimeout(async () => {
      setSaveStatus('saving');
      try {
        const dom = domains.find((d) => d.id === noteDomainId);
        const res = await personalClient.saveNote({
          id: selectedNote.id,
          title: noteTitle || 'Sans titre',
          content: noteContent,
          domainId: noteDomainId,
          domainName: dom?.name || 'Général',
          chapter: noteChapter || 'Général',
        });
        setSelectedNote(res.note);
        setSaveStatus('saved');
        loadWorkspace();
      } catch {
        setSaveStatus('unsaved');
      }
    }, 1000);
    return () => clearTimeout(timer);
  }, [noteTitle, noteContent, noteDomainId, noteChapter]);

  function handleSelectNote(note: StudentNoteRecord) {
    setSelectedNote(note);
    setNoteTitle(note.title);
    setNoteContent(note.content);
    setNoteDomainId(note.domainId);
    setNoteChapter(note.chapter);
    setSaveStatus('saved');
  }

  async function handleCreateNewNote() {
    try {
      const res = await personalClient.saveNote({
        title: 'Nouvelle note',
        content: '',
        domainId: domains[0]?.id || '',
        domainName: domains[0]?.name || 'Général',
        chapter: 'Général',
      });
      await loadWorkspace();
      handleSelectNote(res.note);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeleteNote(id: string) {
    try {
      await personalClient.deleteNote(id);
      if (selectedNote?.id === id) setSelectedNote(null);
      loadWorkspace();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  // Sheet handlers
  async function handleSaveSheet(e: React.FormEvent) {
    e.preventDefault();
    const dom = domains.find((d) => d.id === sheetDomainId);
    if (!sheetTitle.trim()) {
      setErrorMsg('Le titre de la fiche est requis.');
      return;
    }
    try {
      await personalClient.saveSheet({
        id: selectedSheet?.id,
        title: sheetTitle,
        definition: sheetDef,
        explanations: sheetExpl,
        formulas: sheetFormulas,
        examples: sheetExamples,
        domainId: sheetDomainId,
        domainName: dom?.name || 'Général',
        chapter: sheetChapter || 'Général',
      });
      setSuccessMsg('Fiche de révision enregistrée.');
      setSelectedSheet(null);
      setSheetTitle('');
      setSheetDef('');
      setSheetExpl('');
      setSheetFormulas('');
      setSheetExamples('');
      loadWorkspace();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeleteSheet(id: string) {
    try {
      await personalClient.deleteSheet(id);
      loadWorkspace();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  // File upload handler
  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      setErrorMsg('Le fichier dépasse la limite de 10 Mo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = async () => {
      const base64 = (reader.result as string)?.split(',')[1] ?? '';
      try {
        await personalClient.uploadDoc({
          name: file.name,
          fileType: file.name.split('.').pop() || 'pdf',
          mimeType: file.type || 'application/octet-stream',
          dataBase64: base64,
          sizeBytes: file.size,
        });
        setSuccessMsg('Document personnel importé avec succès.');
        loadWorkspace();
      } catch (err: any) {
        setErrorMsg(err.message);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleDeleteDoc(id: string) {
    try {
      await personalClient.deleteDoc(id);
      loadWorkspace();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  // Folder handlers
  async function handleCreateFolder(e: React.FormEvent) {
    e.preventDefault();
    if (!newFolderName.trim()) return;
    try {
      await personalClient.createFolder({ name: newFolderName, type: newFolderType });
      setNewFolderName('');
      loadWorkspace();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  // Task handlers
  async function handleCreateTask(e: React.FormEvent) {
    e.preventDefault();
    if (!newTaskTitle.trim()) return;
    const dom = domains.find((d) => d.id === newTaskDomainId);
    try {
      await personalClient.saveTask({
        title: newTaskTitle,
        dueDate: newTaskDueDate || undefined,
        priority: newTaskPriority,
        domainId: newTaskDomainId || undefined,
        domainName: dom?.name || undefined,
        completed: false,
      });
      setNewTaskTitle('');
      setNewTaskDueDate('');
      loadWorkspace();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  async function handleToggleTask(task: StudentTaskRecord) {
    try {
      await personalClient.saveTask({
        id: task.id,
        title: task.title,
        dueDate: task.dueDate,
        priority: task.priority,
        domainId: task.domainId,
        domainName: task.domainName,
        completed: !task.completed,
      });
      loadWorkspace();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeleteTask(id: string) {
    try {
      await personalClient.deleteTask(id);
      loadWorkspace();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  // Calendar event handlers
  async function handleCreateEvent(e: React.FormEvent) {
    e.preventDefault();
    if (!newEventTitle.trim() || !newEventStart) return;
    try {
      await personalClient.saveCalendarEvent({
        title: newEventTitle,
        description: newEventDesc,
        eventType: newEventType,
        startAt: newEventStart,
        reminder: true,
      });
      setNewEventTitle('');
      setNewEventDesc('');
      setNewEventStart('');
      loadWorkspace();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  async function handleDeleteEvent(id: string) {
    try {
      await personalClient.deleteCalendarEvent(id);
      loadWorkspace();
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  const allCalendarItems = useMemo(() => {
    if (!workspace) return [];
    return [...workspace.calendarEvents, ...workspace.officialExams].sort((a, b) => a.startAt.localeCompare(b.startAt));
  }, [workspace]);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900/90 border border-amber-500/30 rounded-2xl p-6 text-white shadow-xl backdrop-blur-md">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="text-amber-400 font-semibold text-sm tracking-wide uppercase">Mon Espace Personnel</div>
            <h1 className="text-2xl font-bold font-serif text-amber-100">Bibliothèque et Espace de Travail</h1>
            <p className="text-slate-300 text-sm mt-1">
              Notes, fiches de révision, documents personnels, favoris, planning et tâches académiques.
            </p>
          </div>
          {/* Navigation Tabs */}
          <div className="flex flex-wrap gap-2">
            {[
              { id: 'library', label: 'Favoris & Biblio' },
              { id: 'notes', label: 'Mes Notes' },
              { id: 'sheets', label: 'Mes Fiches' },
              { id: 'docs', label: 'Mes Documents' },
              { id: 'planning', label: 'Planning' },
              { id: 'tasks', label: 'Mes Tâches' },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => {
                  setCurrentTab(tab.id as any);
                  onSelectTab?.(tab.id as any);
                }}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition ${
                  currentTab === tab.id
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-lg shadow-amber-500/20'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {errorMsg && (
        <div className="bg-red-500/10 border border-red-500/30 text-red-300 px-4 py-3 rounded-xl text-sm flex justify-between items-center">
          <span>{errorMsg}</span>
          <button onClick={() => setErrorMsg(null)} className="text-red-400 hover:text-red-200">&times;</button>
        </div>
      )}

      {successMsg && (
        <div className="bg-emerald-500/10 border border-emerald-500/30 text-emerald-300 px-4 py-3 rounded-xl text-sm flex justify-between items-center">
          <span>{successMsg}</span>
          <button onClick={() => setSuccessMsg(null)} className="text-emerald-400 hover:text-emerald-200">&times;</button>
        </div>
      )}

      {/* TAB 1: LIBRARY & FAVORITES */}
      {currentTab === 'library' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg">
            <h2 className="text-lg font-bold text-amber-200 mb-4">Mes Favoris Enregistrés</h2>
            <div className="space-y-3 max-h-[450px] overflow-y-auto pr-1">
              {workspace?.favorites.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm">Aucun favori enregistré. Ajoutez des cours ou notions depuis la bibliothèque officielle.</div>
              ) : (
                workspace?.favorites.map((fav) => (
                  <div key={fav.id} className="bg-slate-800/80 border border-slate-700 p-4 rounded-xl flex justify-between items-center">
                    <div>
                      <span className="text-xs bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded font-semibold uppercase">{fav.targetType}</span>
                      <h4 className="font-bold text-white text-base mt-1">{fav.title}</h4>
                      <span className="text-xs text-slate-400">{fav.domainName}</span>
                    </div>
                    <button
                      onClick={async () => {
                        await personalClient.deleteFavorite(fav.id);
                        loadWorkspace();
                      }}
                      className="text-xs text-red-400 hover:text-red-300 font-bold"
                    >
                      Retirer
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>

          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg">
            <h2 className="text-lg font-bold text-amber-200 mb-4">Mes Fichiers Personnels & Dossiers</h2>
            <div className="space-y-4">
              <form onSubmit={handleCreateFolder} className="flex gap-2">
                <input
                  type="text"
                  placeholder="Nom du nouveau dossier..."
                  value={newFolderName}
                  onChange={(e) => setNewFolderName(e.target.value)}
                  className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm"
                />
                <button type="submit" className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2 rounded-xl text-sm transition">
                  Créer Dossier
                </button>
              </form>
              <div className="space-y-2">
                {workspace?.folders.map((f) => (
                  <div key={f.id} className="bg-slate-800/50 p-3 rounded-xl flex justify-between items-center text-sm text-white">
                    <span>📁 {f.name}</span>
                    <button
                      onClick={async () => {
                        await personalClient.deleteFolder(f.id);
                        loadWorkspace();
                      }}
                      className="text-xs text-red-400 hover:text-red-300"
                    >
                      Supprimer
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: NOTES */}
      {currentTab === 'notes' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Notes list */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex flex-col h-[600px] shadow-lg">
            <div className="flex justify-between items-center mb-4 px-2">
              <h2 className="text-lg font-bold text-amber-200">Mes Notes</h2>
              <button
                onClick={handleCreateNewNote}
                className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-3 py-1.5 rounded-xl text-xs transition"
              >
                + Nouvelle Note
              </button>
            </div>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {workspace?.notes.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm">Aucune note personnelle.</div>
              ) : (
                workspace?.notes.map((n) => (
                  <button
                    key={n.id}
                    onClick={() => handleSelectNote(n)}
                    className={`w-full text-left p-3 rounded-xl transition flex flex-col gap-1 ${
                      selectedNote?.id === n.id ? 'bg-amber-500/20 border border-amber-500/40 text-white' : 'bg-slate-800/60 hover:bg-slate-800 text-slate-300'
                    }`}
                  >
                    <span className="font-semibold text-sm text-amber-100 truncate">{n.title}</span>
                    <div className="flex justify-between text-xs text-slate-400">
                      <span>{n.domainName}</span>
                      <span>{new Date(n.updatedAt).toLocaleDateString()}</span>
                    </div>
                  </button>
                ))
              )}
            </div>
          </div>

          {/* Note Editor */}
          <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 flex flex-col h-[600px] shadow-lg">
            {selectedNote ? (
              <>
                <div className="flex justify-between items-center mb-4 pb-3 border-b border-slate-800">
                  <input
                    type="text"
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    placeholder="Titre de la note..."
                    className="bg-transparent text-xl font-bold text-white focus:outline-none flex-1 mr-4"
                  />
                  <div className="flex items-center gap-3">
                    <span className={`text-xs px-2.5 py-1 rounded-full font-semibold ${
                      saveStatus === 'saved' ? 'bg-emerald-500/20 text-emerald-300' : saveStatus === 'saving' ? 'bg-amber-500/20 text-amber-300' : 'bg-slate-700 text-slate-300'
                    }`}>
                      {saveStatus === 'saved' ? 'Enregistré' : saveStatus === 'saving' ? 'Enregistrement...' : 'Modifié'}
                    </span>
                    <button
                      onClick={() => handleDeleteNote(selectedNote.id)}
                      className="text-red-400 hover:text-red-300 text-xs font-bold"
                    >
                      Supprimer
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4 mb-4">
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Domaine</label>
                    <select
                      value={noteDomainId}
                      onChange={(e) => setNoteDomainId(e.target.value)}
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-white text-xs"
                    >
                      <option value="">Sélectionner...</option>
                      {domains.map((d) => (
                        <option key={d.id} value={d.id}>{d.name}</option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block text-xs text-slate-400 mb-1">Chapitre / Notion</label>
                    <input
                      type="text"
                      value={noteChapter}
                      onChange={(e) => setNoteChapter(e.target.value)}
                      placeholder="Chapitre..."
                      className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-1.5 text-white text-xs"
                    />
                  </div>
                </div>

                <textarea
                  value={noteContent}
                  onChange={(e) => setNoteContent(e.target.value)}
                  placeholder="Rédigez votre note ici..."
                  className="flex-1 bg-slate-800/60 border border-slate-700 rounded-xl p-4 text-white text-sm resize-none focus:outline-none focus:border-amber-500"
                />
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-sm">
                Sélectionnez une note ou créez-en une nouvelle pour commencer.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 3: REVISION SHEETS */}
      {currentTab === 'sheets' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg">
            <h2 className="text-lg font-bold text-amber-200 mb-4">Créer une Fiche de Révision</h2>
            <form onSubmit={handleSaveSheet} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Titre de la fiche</label>
                <input
                  type="text"
                  value={sheetTitle}
                  onChange={(e) => setSheetTitle(e.target.value)}
                  placeholder="Ex: Les ratios de liquidité"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Domaine</label>
                <select
                  value={sheetDomainId}
                  onChange={(e) => setSheetDomainId(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm"
                >
                  <option value="">Sélectionner un domaine...</option>
                  {domains.map((d) => (
                    <option key={d.id} value={d.id}>{d.name}</option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Définition</label>
                <textarea
                  rows={2}
                  value={sheetDef}
                  onChange={(e) => setSheetDef(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2 text-white text-xs"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Formules & Exemples</label>
                <textarea
                  rows={2}
                  value={sheetFormulas}
                  onChange={(e) => setSheetFormulas(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl p-2 text-white text-xs"
                />
              </div>
              <button
                type="submit"
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 rounded-xl text-sm transition shadow-lg shadow-amber-500/20"
              >
                Enregistrer la fiche
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg">
            <h2 className="text-lg font-bold text-amber-200 mb-4">Mes Fiches de Révision Personnelles</h2>
            <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
              {workspace?.sheets.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm">Aucune fiche de révision créée.</div>
              ) : (
                workspace?.sheets.map((s) => (
                  <div key={s.id} className="bg-slate-800/80 border border-slate-700 p-4 rounded-xl space-y-2">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="text-xs bg-amber-500/20 text-amber-300 px-2.5 py-1 rounded font-semibold">{s.domainName}</span>
                        <h3 className="text-lg font-bold text-white mt-1">{s.title}</h3>
                      </div>
                      <button
                        onClick={() => handleDeleteSheet(s.id)}
                        className="text-red-400 hover:text-red-300 text-xs font-bold"
                      >
                        Supprimer
                      </button>
                    </div>
                    {s.definition && <p className="text-sm text-slate-200"><strong className="text-amber-200">Définition :</strong> {s.definition}</p>}
                    {s.formulas && <p className="text-sm text-slate-200"><strong className="text-amber-200">Formules :</strong> {s.formulas}</p>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 4: PERSONAL DOCUMENTS */}
      {currentTab === 'docs' && (
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg space-y-6">
          <div className="flex justify-between items-center">
            <h2 className="text-lg font-bold text-amber-200">Mes Documents Personnels (PDF, DOCX, PPTX, Images)</h2>
            <label className="cursor-pointer bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-4 py-2.5 rounded-xl text-sm transition shadow-lg shadow-amber-500/20">
              Importer un document
              <input type="file" onChange={handleFileUpload} className="hidden" />
            </label>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {workspace?.docs.length === 0 ? (
              <div className="col-span-full text-center py-12 text-slate-400 text-sm">Aucun document personnel importé.</div>
            ) : (
              workspace?.docs.map((doc) => (
                <div key={doc.id} className="bg-slate-800/80 border border-slate-700 p-4 rounded-xl flex flex-col justify-between space-y-3">
                  <div>
                    <span className="text-xs uppercase bg-slate-700 text-amber-300 px-2 py-0.5 rounded font-bold">{doc.fileType}</span>
                    <h4 className="font-bold text-white text-base mt-2 truncate">{doc.name}</h4>
                    <span className="text-xs text-slate-400">{(doc.sizeBytes / 1024).toFixed(1)} Ko • {new Date(doc.createdAt).toLocaleDateString()}</span>
                  </div>
                  <div className="flex justify-between items-center pt-2 border-t border-slate-700">
                    <a href={doc.urlOrKey} download={doc.name} className="text-xs text-amber-200 underline hover:text-white">
                      Télécharger
                    </a>
                    <button
                      onClick={() => handleDeleteDoc(doc.id)}
                      className="text-xs text-red-400 hover:text-red-300 font-bold"
                    >
                      Supprimer
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 5: PLANNING */}
      {currentTab === 'planning' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg">
            <h2 className="text-lg font-bold text-amber-200 mb-4">Planifier un Événement</h2>
            <form onSubmit={handleCreateEvent} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Titre</label>
                <input
                  type="text"
                  value={newEventTitle}
                  onChange={(e) => setNewEventTitle(e.target.value)}
                  placeholder="Ex: Révision Comptabilité"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Type</label>
                <select
                  value={newEventType}
                  onChange={(e) => setNewEventType(e.target.value as any)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm"
                >
                  <option value="study">Séance de travail</option>
                  <option value="revision">Révision</option>
                  <option value="homework">Devoir</option>
                  <option value="exam">Examen</option>
                  <option value="deadline">Échéance</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Date et heure</label>
                <input
                  type="datetime-local"
                  value={newEventStart}
                  onChange={(e) => setNewEventStart(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 rounded-xl text-sm transition shadow-lg shadow-amber-500/20"
              >
                Ajouter au planning
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg">
            <h2 className="text-lg font-bold text-amber-200 mb-4">Mon Planning & Examens Officiels</h2>
            <div className="space-y-3 max-h-[500px] overflow-y-auto pr-2">
              {allCalendarItems.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm">Aucun événement planifié.</div>
              ) : (
                allCalendarItems.map((ev) => (
                  <div key={ev.id} className="bg-slate-800/80 border border-slate-700 p-4 rounded-xl flex justify-between items-center">
                    <div>
                      <span className="text-xs bg-amber-500/20 text-amber-300 px-2 py-0.5 rounded font-semibold uppercase">{ev.eventType}</span>
                      <h4 className="font-bold text-white text-base mt-1">{ev.title}</h4>
                      <span className="text-xs text-slate-400">{new Date(ev.startAt).toLocaleString()}</span>
                    </div>
                    {!ev.sourceExamId && (
                      <button
                        onClick={() => handleDeleteEvent(ev.id)}
                        className="text-xs text-red-400 hover:text-red-300 font-bold"
                      >
                        Supprimer
                      </button>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 6: TASKS */}
      {currentTab === 'tasks' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg">
            <h2 className="text-lg font-bold text-amber-200 mb-4">Nouvelle Tâche</h2>
            <form onSubmit={handleCreateTask} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Intitulé</label>
                <input
                  type="text"
                  value={newTaskTitle}
                  onChange={(e) => setNewTaskTitle(e.target.value)}
                  placeholder="Ex: Finir l'exercice de finance"
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Priorité</label>
                <select
                  value={newTaskPriority}
                  onChange={(e) => setNewTaskPriority(e.target.value as any)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm"
                >
                  <option value="basse">Basse</option>
                  <option value="moyenne">Moyenne</option>
                  <option value="haute">Haute</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Échéance</label>
                <input
                  type="date"
                  value={newTaskDueDate}
                  onChange={(e) => setNewTaskDueDate(e.target.value)}
                  className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm"
                />
              </div>
              <button
                type="submit"
                className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 rounded-xl text-sm transition shadow-lg shadow-amber-500/20"
              >
                Ajouter la tâche
              </button>
            </form>
          </div>

          <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg">
            <h2 className="text-lg font-bold text-amber-200 mb-4">Gestion des Tâches</h2>
            <div className="space-y-3 max-h-[500px] overflow-y-auto pr-2">
              {workspace?.tasks.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm">Aucune tâche enregistrée.</div>
              ) : (
                workspace?.tasks.map((t) => (
                  <div key={t.id} className="bg-slate-800/80 border border-slate-700 p-4 rounded-xl flex justify-between items-center">
                    <div className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={t.completed}
                        onChange={() => handleToggleTask(t)}
                        className="w-4 h-4 accent-amber-500 rounded"
                      />
                      <div>
                        <h4 className={`font-bold text-base ${t.completed ? 'line-through text-slate-400' : 'text-white'}`}>{t.title}</h4>
                        <span className="text-xs text-slate-400">Priorité : {t.priority} {t.dueDate && `• Échéance : ${t.dueDate}`}</span>
                      </div>
                    </div>
                    <button
                      onClick={() => handleDeleteTask(t.id)}
                      className="text-xs text-red-400 hover:text-red-300 font-bold"
                    >
                      Supprimer
                    </button>
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
