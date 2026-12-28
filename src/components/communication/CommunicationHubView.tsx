import React, { useState, useEffect } from 'react';
import { communicationClient } from '../../services/communicationClient';
import { teacherClient } from '../../services/teacherClient';
import type {
  ConversationRecord,
  MessageRecord,
  MessageReportRecord,
  ModerationActionRecord,
  NotificationRecord,
  PedagogicalQuestionRecord,
  TeacherUser,
  MessageAttachment,
} from '../../types';

interface CommunicationHubViewProps {
  currentUser: TeacherUser | null;
  domains: Array<{ id: string; name: string }>;
}

export const CommunicationHubView: React.FC<CommunicationHubViewProps> = ({ currentUser, domains }) => {
  const [activeTab, setActiveTab] = useState<'messages' | 'class_disc' | 'questions' | 'notifications' | 'moderation'>('messages');
  const [conversations, setConversations] = useState<ConversationRecord[]>([]);
  const [selectedConversation, setSelectedConversation] = useState<ConversationRecord | null>(null);
  const [messages, setMessages] = useState<MessageRecord[]>([]);
  const [newMessageText, setNewMessageText] = useState('');
  const [attachment, setAttachment] = useState<MessageAttachment | null>(null);
  
  const [questions, setQuestions] = useState<PedagogicalQuestionRecord[]>([]);
  const [newQuestionDomainId, setNewQuestionDomainId] = useState('');
  const [newQuestionChapter, setNewQuestionChapter] = useState('');
  const [newQuestionText, setNewQuestionText] = useState('');
  const [selectedQuestion, setSelectedQuestion] = useState<PedagogicalQuestionRecord | null>(null);
  const [questionReplyText, setQuestionReplyText] = useState('');
  
  const [notifications, setNotifications] = useState<NotificationRecord[]>([]);
  const [reports, setReports] = useState<MessageReportRecord[]>([]);
  const [moderationActions, setModerationActions] = useState<ModerationActionRecord[]>([]);
  
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    loadInitialData();
  }, []);

  async function loadInitialData() {
    setLoading(true);
    setErrorMsg(null);
    try {
      const [convRes, qRes, notifRes] = await Promise.all([
        communicationClient.getConversations(),
        communicationClient.getPedagogicalQuestions(),
        communicationClient.getNotifications(),
      ]);
      setConversations(convRes.conversations);
      setQuestions(qRes.questions);
      setNotifications(notifRes.notifications);

      if (currentUser?.role === 'admin_principal' || currentUser?.role === 'enseignant') {
        const modRes = await communicationClient.getModerationReports().catch(() => ({ reports: [], actions: [] }));
        setReports(modRes.reports);
        setModerationActions(modRes.actions);
      }
    } catch (err: any) {
      setErrorMsg(err.message || 'Impossible de charger les données de communication.');
    } finally {
      setLoading(false);
    }
  }

  async function handleSelectConversation(conv: ConversationRecord) {
    setSelectedConversation(conv);
    try {
      const res = await communicationClient.getMessages(conv.id);
      setMessages(res.messages);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  async function handleSendMessage(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedConversation || (!newMessageText.trim() && !attachment)) return;
    try {
      const res = await communicationClient.sendMessage(selectedConversation.id, newMessageText, attachment ? [attachment] : undefined);
      setMessages((prev) => [...prev, res.message]);
      setNewMessageText('');
      setAttachment(null);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  async function handleFileAttachment(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 5 * 1024 * 1024) {
      setErrorMsg('Le fichier dépasse 5 Mo.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const base64 = (reader.result as string)?.split(',')[1] ?? '';
      setAttachment({
        id: `att-${Date.now()}`,
        name: file.name,
        fileType: file.name.split('.').pop() || 'pdf',
        sizeBytes: file.size,
        urlOrKey: `data:${file.type};base64,${base64}`,
        mimeType: file.type,
      });
    };
    reader.readAsDataURL(file);
  }

  async function handleCreateQuestion(e: React.FormEvent) {
    e.preventDefault();
    const domain = domains.find((d) => d.id === newQuestionDomainId);
    if (!newQuestionDomainId || !newQuestionText.trim()) {
      setErrorMsg('Veuillez sélectionner un domaine et rédiger votre question.');
      return;
    }
    try {
      await communicationClient.createPedagogicalQuestion({
        domainId: newQuestionDomainId,
        domainName: domain?.name ?? 'Domaine',
        chapter: newQuestionChapter.trim() || 'Général',
        question: newQuestionText,
        attachments: attachment ? [attachment] : undefined,
      });
      setSuccessMsg('Question transmise avec succès à l’équipe pédagogique.');
      setNewQuestionText('');
      setNewQuestionChapter('');
      setAttachment(null);
      const qRes = await communicationClient.getPedagogicalQuestions();
      setQuestions(qRes.questions);
      setActiveTab('questions');
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  async function handleReplyQuestion(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedQuestion || !questionReplyText.trim()) return;
    try {
      const res = await communicationClient.replyPedagogicalQuestion(
        selectedQuestion.id,
        questionReplyText,
        attachment ? [attachment] : undefined,
        currentUser?.role === 'enseignant' || currentUser?.role === 'admin_principal'
      );
      setSelectedQuestion(res.question);
      setQuestionReplyText('');
      setAttachment(null);
      const qRes = await communicationClient.getPedagogicalQuestions();
      setQuestions(qRes.questions);
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  async function handleMarkNotificationRead(id: string) {
    try {
      await communicationClient.markNotificationRead(id);
      setNotifications((prev) => prev.map((n) => (n.id === id ? { ...n, read: true } : n)));
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  async function handleReportMessage(msgId: string) {
    const reason = prompt('Motif du signalement (ex: contenu inapproprié, spam) :');
    if (!reason) return;
    try {
      await communicationClient.reportMessage(msgId, reason);
      setSuccessMsg('Message signalé aux modérateurs.');
    } catch (err: any) {
      setErrorMsg(err.message);
    }
  }

  const unreadNotifsCount = notifications.filter((n) => !n.read).length;

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="bg-slate-900/90 border border-amber-500/30 rounded-2xl p-6 text-white shadow-xl backdrop-blur-md">
        <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
          <div>
            <div className="text-amber-400 font-semibold text-sm tracking-wide uppercase">Communication & Collaboration</div>
            <h1 className="text-2xl font-bold font-serif text-amber-100">Espace d’Échange Pédagogique</h1>
            <p className="text-slate-300 text-sm mt-1">
              Messagerie privée, discussions de classes, groupes de travail et questions aux enseignants.
            </p>
          </div>
          {/* Tabs Navigation */}
          <div className="flex flex-wrap gap-2">
            <button
              onClick={() => setActiveTab('messages')}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition ${
                activeTab === 'messages'
                  ? 'bg-amber-500 text-slate-950 font-bold shadow-lg shadow-amber-500/20'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Messagerie
            </button>
            <button
              onClick={() => setActiveTab('questions')}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition ${
                activeTab === 'questions'
                  ? 'bg-amber-500 text-slate-950 font-bold shadow-lg shadow-amber-500/20'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Questions Pédagogiques
            </button>
            <button
              onClick={() => setActiveTab('notifications')}
              className={`px-4 py-2 rounded-xl text-sm font-medium transition relative ${
                activeTab === 'notifications'
                  ? 'bg-amber-500 text-slate-950 font-bold shadow-lg shadow-amber-500/20'
                  : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
              }`}
            >
              Notifications
              {unreadNotifsCount > 0 && (
                <span className="absolute -top-1 -right-1 bg-red-500 text-white text-xs w-5 h-5 rounded-full flex items-center justify-center font-bold">
                  {unreadNotifsCount}
                </span>
              )}
            </button>
            {(currentUser?.role === 'admin_principal' || currentUser?.role === 'enseignant') && (
              <button
                onClick={() => setActiveTab('moderation')}
                className={`px-4 py-2 rounded-xl text-sm font-medium transition ${
                  activeTab === 'moderation'
                    ? 'bg-amber-500 text-slate-950 font-bold shadow-lg shadow-amber-500/20'
                    : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                }`}
              >
                Modération
              </button>
            )}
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

      {/* TAB 1: MESSAGING */}
      {activeTab === 'messages' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Conversations List */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex flex-col h-[600px] shadow-lg">
            <h2 className="text-lg font-bold text-amber-200 mb-4 px-2">Conversations</h2>
            <div className="flex-1 overflow-y-auto space-y-2 pr-1">
              {conversations.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm">Aucune conversation active.</div>
              ) : (
                conversations.map((conv) => {
                  const isSelected = selectedConversation?.id === conv.id;
                  return (
                    <button
                      key={conv.id}
                      onClick={() => handleSelectConversation(conv)}
                      className={`w-full text-left p-3 rounded-xl transition flex flex-col gap-1 ${
                        isSelected ? 'bg-amber-500/20 border border-amber-500/40 text-white' : 'bg-slate-800/60 hover:bg-slate-800 text-slate-300'
                      }`}
                    >
                      <div className="flex justify-between items-center">
                        <span className="font-semibold text-sm text-amber-100">
                          {conv.title || (conv.type === 'private' ? 'Discussion privée' : 'Groupe de travail')}
                        </span>
                        <span className="text-xs text-slate-400">
                          {new Date(conv.updatedAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </div>
                      <span className="text-xs text-slate-400 uppercase tracking-wider">{conv.type}</span>
                    </button>
                  );
                })
              )}
            </div>
          </div>

          {/* Active Conversation Chat Window */}
          <div className="lg:col-span-2 bg-slate-900/80 border border-slate-800 rounded-2xl p-4 flex flex-col h-[600px] shadow-lg">
            {selectedConversation ? (
              <>
                <div className="border-b border-slate-800 pb-3 mb-4 flex justify-between items-center">
                  <div>
                    <h3 className="font-bold text-white text-base">
                      {selectedConversation.title || 'Conversation'}
                    </h3>
                    <span className="text-xs text-slate-400 uppercase tracking-wider">{selectedConversation.type}</span>
                  </div>
                </div>

                <div className="flex-1 overflow-y-auto space-y-4 pr-2 mb-4">
                  {messages.length === 0 ? (
                    <div className="text-center py-20 text-slate-400 text-sm">Envoyez votre premier message dans cette conversation.</div>
                  ) : (
                    messages.map((m) => {
                      const isMe = m.senderId === currentUser?.id;
                      return (
                        <div key={m.id} className={`flex flex-col ${isMe ? 'items-end' : 'items-start'}`}>
                          <div className="flex items-center gap-2 mb-1">
                            <span className="text-xs font-semibold text-slate-400">{m.senderName}</span>
                            <span className="text-[10px] text-slate-500">
                              {new Date(m.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>
                          <div
                            className={`max-w-[80%] rounded-2xl p-3 text-sm shadow-md ${
                              isMe ? 'bg-amber-500 text-slate-950 font-medium' : 'bg-slate-800 text-slate-200 border border-slate-700'
                            }`}
                          >
                            <p className="whitespace-pre-wrap">{m.content}</p>
                            {m.attachments && m.attachments.map((att) => (
                              <div key={att.id} className="mt-2 pt-2 border-t border-slate-700/40 text-xs">
                                <a href={att.urlOrKey} download={att.name} className="underline text-amber-200 hover:text-white flex items-center gap-1">
                                  📎 {att.name} ({(att.sizeBytes / 1024).toFixed(1)} Ko)
                                </a>
                              </div>
                            ))}
                          </div>
                          {!isMe && (
                            <button
                              onClick={() => handleReportMessage(m.id)}
                              className="text-[10px] text-slate-500 hover:text-red-400 mt-1"
                            >
                              Signaler
                            </button>
                          )}
                        </div>
                      );
                    })
                  )}
                </div>

                {attachment && (
                  <div className="bg-slate-800/80 p-2 rounded-xl mb-2 flex justify-between items-center text-xs text-amber-200">
                    <span>Fichiers joints: {attachment.name}</span>
                    <button onClick={() => setAttachment(null)} className="text-red-400 hover:text-red-300 font-bold">&times;</button>
                  </div>
                )}

                <form onSubmit={handleSendMessage} className="flex gap-2">
                  <input
                    type="text"
                    value={newMessageText}
                    onChange={(e) => setNewMessageText(e.target.value)}
                    placeholder="Écrivez votre message..."
                    className="flex-1 bg-slate-800 border border-slate-700 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-amber-500"
                  />
                  <label className="cursor-pointer bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-300 px-4 py-2.5 rounded-xl text-sm flex items-center justify-center transition">
                    📎
                    <input type="file" onChange={handleFileAttachment} className="hidden" />
                  </label>
                  <button
                    type="submit"
                    className="bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold px-5 py-2.5 rounded-xl text-sm transition shadow-lg shadow-amber-500/20"
                  >
                    Envoyer
                  </button>
                </form>
              </>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-slate-400 text-sm">
                Sélectionnez une conversation dans la liste pour commencer à échanger.
              </div>
            )}
          </div>
        </div>
      )}

      {/* TAB 2: QUESTIONS TO TEACHERS */}
      {activeTab === 'questions' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {currentUser?.role === 'etudiant' && (
            <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg">
              <h2 className="text-lg font-bold text-amber-200 mb-4">Poser une question pédagogique</h2>
              <form onSubmit={handleCreateQuestion} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Domaine d'étude</label>
                  <select
                    value={newQuestionDomainId}
                    onChange={(e) => setNewQuestionDomainId(e.target.value)}
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm"
                  >
                    <option value="">Sélectionnez un domaine...</option>
                    {domains.map((d) => (
                      <option key={d.id} value={d.id}>{d.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Chapitre ou notion (facultatif)</label>
                  <input
                    type="text"
                    value={newQuestionChapter}
                    onChange={(e) => setNewQuestionChapter(e.target.value)}
                    placeholder="Ex: Chapitre 2 - Équations différentielles"
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-white text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Votre question</label>
                  <textarea
                    rows={4}
                    value={newQuestionText}
                    onChange={(e) => setNewQuestionText(e.target.value)}
                    placeholder="Précisez votre interrogation..."
                    className="w-full bg-slate-800 border border-slate-700 rounded-xl p-3 text-white text-sm"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold py-2.5 rounded-xl text-sm transition shadow-lg shadow-amber-500/20"
                >
                  Envoyer la question
                </button>
              </form>
            </div>
          )}

          <div className={`${currentUser?.role === 'etudiant' ? 'lg:col-span-2' : 'lg:col-span-3'} bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg`}>
            <h2 className="text-lg font-bold text-amber-200 mb-4">Questions et Réponses Pédagogiques</h2>
            <div className="space-y-4 max-h-[500px] overflow-y-auto pr-2">
              {questions.length === 0 ? (
                <div className="text-center py-12 text-slate-400 text-sm">Aucune question enregistrée.</div>
              ) : (
                questions.map((q) => (
                  <div key={q.id} className="bg-slate-800/60 border border-slate-700/60 rounded-xl p-4 space-y-3">
                    <div className="flex justify-between items-start">
                      <div>
                        <span className="text-xs bg-amber-500/20 text-amber-300 px-2.5 py-1 rounded-lg font-semibold">
                          {q.domainName} {q.chapter && `• ${q.chapter}`}
                        </span>
                        <h4 className="font-bold text-white text-base mt-2">{q.question}</h4>
                        <span className="text-xs text-slate-400">Par {q.studentName} le {new Date(q.createdAt).toLocaleDateString()}</span>
                      </div>
                      <span className={`text-xs px-2.5 py-1 rounded-full font-bold ${
                        q.status === 'resolue' ? 'bg-emerald-500/20 text-emerald-300' : 'bg-amber-500/20 text-amber-300'
                      }`}>
                        {q.status}
                      </span>
                    </div>

                    {/* Replies */}
                    {q.replies.length > 0 && (
                      <div className="pl-4 border-l-2 border-amber-500/40 space-y-2 mt-3">
                        {q.replies.map((r) => (
                          <div key={r.id} className="bg-slate-900/60 p-3 rounded-xl text-sm text-slate-200">
                            <div className="flex justify-between text-xs text-slate-400 mb-1">
                              <span className="font-semibold text-amber-200">{r.authorName} ({r.authorRole})</span>
                              <span>{new Date(r.createdAt).toLocaleString()}</span>
                            </div>
                            <p>{r.content}</p>
                          </div>
                        ))}
                      </div>
                    )}

                    {q.status !== 'resolue' && (
                      <div className="mt-3 pt-3 border-t border-slate-700 flex gap-2">
                        <input
                          type="text"
                          placeholder="Écrire une réponse..."
                          onKeyDown={async (e) => {
                            if (e.key === 'Enter' && e.currentTarget.value.trim()) {
                              const val = e.currentTarget.value;
                              e.currentTarget.value = '';
                              await communicationClient.replyPedagogicalQuestion(q.id, val, undefined, currentUser?.role !== 'etudiant');
                              const qRes = await communicationClient.getPedagogicalQuestions();
                              setQuestions(qRes.questions);
                            }
                          }}
                          className="flex-1 bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-white text-xs"
                        />
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: NOTIFICATIONS */}
      {activeTab === 'notifications' && (
        <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg max-w-3xl mx-auto">
          <div className="flex justify-between items-center mb-6">
            <h2 className="text-lg font-bold text-amber-200">Notifications</h2>
            {notifications.length > 0 && (
              <button
                onClick={async () => {
                  await communicationClient.markAllNotificationsRead();
                  setNotifications((prev) => prev.map((n) => ({ ...n, read: true })));
                }}
                className="text-xs bg-slate-800 hover:bg-slate-700 text-amber-300 px-3 py-1.5 rounded-xl transition"
              >
                Tout marquer comme lu
              </button>
            )}
          </div>
          <div className="space-y-3">
            {notifications.length === 0 ? (
              <div className="text-center py-12 text-slate-400 text-sm">Aucune notification.</div>
            ) : (
              notifications.map((n) => (
                <div
                  key={n.id}
                  onClick={() => handleMarkNotificationRead(n.id)}
                  className={`p-4 rounded-xl transition flex justify-between items-start cursor-pointer border ${
                    n.read ? 'bg-slate-900/40 border-slate-800 text-slate-400' : 'bg-slate-800/80 border-amber-500/30 text-white'
                  }`}
                >
                  <div className="space-y-1">
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-amber-200">{n.title}</span>
                      {!n.read && <span className="w-2 h-2 rounded-full bg-amber-500"></span>}
                    </div>
                    <p className="text-xs text-slate-300">{n.message}</p>
                    <span className="text-[10px] text-slate-500">{new Date(n.createdAt).toLocaleString()}</span>
                  </div>
                </div>
              ))
            )}
          </div>
        </div>
      )}

      {/* TAB 4: MODERATION */}
      {activeTab === 'moderation' && (currentUser?.role === 'admin_principal' || currentUser?.role === 'enseignant') && (
        <div className="space-y-6">
          <div className="bg-slate-900/80 border border-slate-800 rounded-2xl p-6 shadow-lg">
            <h2 className="text-lg font-bold text-amber-200 mb-4">Signalements de messages</h2>
            <div className="space-y-3">
              {reports.length === 0 ? (
                <div className="text-center py-8 text-slate-400 text-sm">Aucun signalement en attente.</div>
              ) : (
                reports.map((rep) => (
                  <div key={rep.id} className="bg-slate-800/80 border border-slate-700 p-4 rounded-xl flex justify-between items-center">
                    <div>
                      <span className="text-xs text-red-400 font-bold uppercase tracking-wider">Signalé par {rep.reporterName}</span>
                      <p className="text-sm text-white font-medium mt-1">Motif : {rep.reason}</p>
                      <span className="text-xs text-slate-400">Statut : {rep.status}</span>
                    </div>
                    {rep.status === 'pending' && (
                      <div className="flex gap-2">
                        <button
                          onClick={async () => {
                            await communicationClient.resolveReport(rep.id, 'resolve');
                            const modRes = await communicationClient.getModerationReports();
                            setReports(modRes.reports);
                            setModerationActions(modRes.actions);
                          }}
                          className="bg-red-500 hover:bg-red-400 text-white text-xs px-3 py-1.5 rounded-xl font-bold transition"
                        >
                          Supprimer le message
                        </button>
                        <button
                          onClick={async () => {
                            await communicationClient.resolveReport(rep.id, 'dismiss');
                            const modRes = await communicationClient.getModerationReports();
                            setReports(modRes.reports);
                          }}
                          className="bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs px-3 py-1.5 rounded-xl transition"
                        >
                          Ignorer
                        </button>
                      </div>
                    )}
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
