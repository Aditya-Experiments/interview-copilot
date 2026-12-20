import {
  BookOpen,
  CheckCircle,
  FilePlus2,
  Plus,
  Search,
  Trash2,
  Upload
} from 'lucide-react'
import { useEffect, useState } from 'react'
import {
  DocumentKind,
  KnowledgeDocument,
  KnowledgeProfile,
  KnowledgeSearchResult
} from '../../../../shared/types'
import { ConfirmDialog } from '../ui/ConfirmDialog'

export function KnowledgeBaseTab(): React.JSX.Element {
  const [profiles, setProfiles] = useState<KnowledgeProfile[]>([])
  const [activeProfileId, setActiveProfileId] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [documents, setDocuments] = useState<KnowledgeDocument[]>([])

  const [newName, setNewName] = useState('')
  const [newCompany, setNewCompany] = useState('')
  const [newRole, setNewRole] = useState('')

  const [editResume, setEditResume] = useState('')
  const [editJd, setEditJd] = useState('')
  const [noteTitle, setNoteTitle] = useState('')
  const [noteKind, setNoteKind] = useState<DocumentKind>('project_note')
  const [noteText, setNoteText] = useState('')
  const [searchQuery, setSearchQuery] = useState('')
  const [searchResults, setSearchResults] = useState<KnowledgeSearchResult[]>([])
  const [savedFlag, setSavedFlag] = useState(false)
  const [deleteProfileTarget, setDeleteProfileTarget] = useState<string | null>(null)

  const selected = profiles.find((p) => p.id === selectedId) || null

  const refresh = async (): Promise<void> => {
    const [list, settings] = await Promise.all([
      window.api.listProfiles(),
      window.api.getSettings()
    ])
    setProfiles(list)
    setActiveProfileId(settings.activeProfileId || '')
    if (selectedId && !list.some((p) => p.id === selectedId)) {
      setSelectedId(list[0]?.id || null)
    } else if (!selectedId && list.length > 0) {
      setSelectedId(list[0].id)
    }
  }

  useEffect(() => {
    refresh()
    return window.api.onKbUpdated(() => {
      refresh()
    })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  useEffect(() => {
    if (!selected) {
      setDocuments([])
      setEditResume('')
      setEditJd('')
      return
    }
    setEditResume(selected.resumeText)
    setEditJd(selected.jobDescription)
    window.api.listDocuments(selected.id).then(setDocuments)
  }, [selected])

  const handleCreateProfile = async (): Promise<void> => {
    if (!newName.trim()) return
    const created = await window.api.createProfile({
      name: newName.trim(),
      company: newCompany.trim(),
      role: newRole.trim()
    })
    setNewName('')
    setNewCompany('')
    setNewRole('')
    await refresh()
    setSelectedId(created.id)
    if (!activeProfileId) {
      await window.api.updateSettings({ activeProfileId: created.id })
      setActiveProfileId(created.id)
    }
  }

  const handleSaveProfileText = async (): Promise<void> => {
    if (!selected) return
    await window.api.updateProfile(selected.id, {
      resumeText: editResume,
      jobDescription: editJd
    })
    setSavedFlag(true)
    setTimeout(() => setSavedFlag(false), 1500)
  }

  const handleSetActive = async (id: string): Promise<void> => {
    await window.api.updateSettings({ activeProfileId: id })
    setActiveProfileId(id)
  }

  const handleImportFiles = async (kind: DocumentKind): Promise<void> => {
    if (!selected) return
    await window.api.importDocuments(selected.id, kind)
    const docs = await window.api.listDocuments(selected.id)
    setDocuments(docs)
  }

  const handleAddNote = async (): Promise<void> => {
    if (!selected || !noteTitle.trim() || !noteText.trim()) return
    await window.api.addKnowledgeNote({
      profileId: selected.id,
      title: noteTitle.trim(),
      kind: noteKind,
      rawText: noteText.trim()
    })
    setNoteTitle('')
    setNoteText('')
    const docs = await window.api.listDocuments(selected.id)
    setDocuments(docs)
  }

  const handleSearch = async (): Promise<void> => {
    if (!selected || !searchQuery.trim()) return
    const res = await window.api.searchKnowledgeBase(selected.id, searchQuery.trim(), 4)
    setSearchResults(res)
  }

  const handleDeleteProfile = async (): Promise<void> => {
    if (!deleteProfileTarget) return
    await window.api.deleteProfile(deleteProfileTarget)
    setDeleteProfileTarget(null)
    await refresh()
  }

  return (
    <div className="flex h-full min-h-0">
      {/* Profiles sidebar */}
      <div className="w-72 shrink-0 border-r border-dark-800 flex flex-col bg-dark-950/60">
        <div className="p-3 border-b border-dark-800 space-y-2">
          <div className="text-xs font-semibold text-dark-300 uppercase tracking-wide">
            Role Profiles
          </div>
          <input
            type="text"
            placeholder="Profile name (e.g. Stripe SWE)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            className="w-full px-2.5 py-1.5 rounded bg-dark-900 border border-dark-700 text-xs text-dark-100"
          />
          <div className="grid grid-cols-2 gap-1.5">
            <input
              type="text"
              placeholder="Company"
              value={newCompany}
              onChange={(e) => setNewCompany(e.target.value)}
              className="px-2 py-1 rounded bg-dark-900 border border-dark-700 text-[11px] text-dark-100"
            />
            <input
              type="text"
              placeholder="Role"
              value={newRole}
              onChange={(e) => setNewRole(e.target.value)}
              className="px-2 py-1 rounded bg-dark-900 border border-dark-700 text-[11px] text-dark-100"
            />
          </div>
          <button
            onClick={handleCreateProfile}
            disabled={!newName.trim()}
            className="w-full flex items-center justify-center gap-1.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white disabled:opacity-40"
          >
            <Plus size={13} /> Create Profile
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-2 space-y-1 custom-scrollbar">
          {profiles.length === 0 ? (
            <div className="text-center py-10 px-3">
              <BookOpen className="w-8 h-8 text-dark-600 mx-auto mb-2" />
              <p className="text-xs text-dark-500">Create a profile to organize Resumes, JDs &amp; Notes locally with BM25 search.</p>
            </div>
          ) : (
            profiles.map((p) => (
              <button
                key={p.id}
                onClick={() => setSelectedId(p.id)}
                className={`w-full text-left p-2.5 rounded-lg border transition-colors ${
                  selectedId === p.id
                    ? 'bg-blue-600/15 border-blue-500/40 text-dark-100'
                    : 'bg-dark-900/40 border-transparent hover:bg-dark-800/60 text-dark-300'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-medium truncate">{p.name}</span>
                  {activeProfileId === p.id && (
                    <span className="text-[9px] px-1.5 py-0.5 rounded bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                      Active
                    </span>
                  )}
                </div>
                <div className="text-[10px] text-dark-500 truncate mt-0.5">
                  {[p.role, p.company].filter(Boolean).join(' @ ') || `${p.documentIds.length} docs`}
                </div>
              </button>
            ))
          )}
        </div>
      </div>

      {/* Main editor */}
      <div className="flex-1 overflow-y-auto p-5 space-y-5 custom-scrollbar">
        {!selected ? (
          <div className="flex items-center justify-center h-full text-sm text-dark-500">
            Select or create a Role Profile to build your local Knowledge Base.
          </div>
        ) : (
          <>
            <div className="flex items-center justify-between gap-3 flex-wrap">
              <div>
                <h2 className="text-base font-semibold text-dark-100">{selected.name}</h2>
                <p className="text-xs text-dark-400">
                  {[selected.role, selected.company].filter(Boolean).join(' at ') ||
                    '100% local BM25 indexing (no cloud upload, zero embedding download)'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {activeProfileId === selected.id ? (
                  <span className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs bg-emerald-500/15 text-emerald-300 border border-emerald-500/30">
                    <CheckCircle size={13} /> Active for Live Overlay
                  </span>
                ) : (
                  <button
                    onClick={() => handleSetActive(selected.id)}
                    className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-medium text-white"
                  >
                    Set Active Profile
                  </button>
                )}
                <button
                  onClick={() => setDeleteProfileTarget(selected.id)}
                  className="p-1.5 rounded-lg border border-dark-700 text-dark-400 hover:text-red-400 hover:bg-red-500/10"
                >
                  <Trash2 size={14} />
                </button>
              </div>
            </div>

            {/* Resume & JD inline text */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-dark-200">Resume Text</label>
                <textarea
                  value={editResume}
                  onChange={(e) => setEditResume(e.target.value)}
                  rows={6}
                  placeholder="Paste your resume text..."
                  className="w-full p-2.5 rounded-lg bg-dark-900 border border-dark-700 text-xs text-dark-100 custom-scrollbar"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-dark-200">Job Description</label>
                <textarea
                  value={editJd}
                  onChange={(e) => setEditJd(e.target.value)}
                  rows={6}
                  placeholder="Paste the target job description..."
                  className="w-full p-2.5 rounded-lg bg-dark-900 border border-dark-700 text-xs text-dark-100 custom-scrollbar"
                />
              </div>
            </div>
            <div className="flex items-center gap-3">
              <button
                onClick={handleSaveProfileText}
                className="px-3.5 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs font-medium text-white"
              >
                Save &amp; Re-Index Profile
              </button>
              {savedFlag && <span className="text-xs text-emerald-400">Indexed!</span>}
            </div>

            {/* Documents import */}
            <div className="p-4 rounded-xl border border-dark-700 bg-dark-800/40 space-y-3">
              <div className="flex items-center justify-between flex-wrap gap-2">
                <h3 className="text-xs font-semibold uppercase tracking-wide text-dark-300">
                  Attached Documents ({documents.length}) — PDF, DOCX, TXT, MD
                </h3>
                <div className="flex gap-2">
                  <button
                    onClick={() => handleImportFiles('project_note')}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-dark-800 border border-dark-600 hover:bg-dark-700 text-xs text-dark-200"
                  >
                    <Upload size={12} /> Import Files
                  </button>
                  <button
                    onClick={() => handleImportFiles('resume')}
                    className="flex items-center gap-1.5 px-2.5 py-1 rounded bg-dark-800 border border-dark-600 hover:bg-dark-700 text-xs text-dark-200"
                  >
                    <FilePlus2 size={12} /> Import Resume
                  </button>
                </div>
              </div>

              {documents.length > 0 && (
                <div className="space-y-1.5">
                  {documents.map((doc) => (
                    <div
                      key={doc.id}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-dark-900 border border-dark-700 text-xs"
                    >
                      <div className="min-w-0">
                        <span className="font-medium text-dark-100">{doc.title}</span>
                        <span className="ml-2 text-[10px] text-dark-500">
                          {doc.kind} · {doc.chunkCount} chunks · {Math.max(1, Math.round(doc.sizeBytes / 1024))} KB
                        </span>
                      </div>
                      <button
                        onClick={async () => {
                          await window.api.deleteDocument(doc.id)
                          setDocuments(await window.api.listDocuments(selected.id))
                        }}
                        className="p-1 text-dark-500 hover:text-red-400"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              {/* Quick Q&A / Note entry */}
              <div className="pt-3 border-t border-dark-700 space-y-2">
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <input
                    type="text"
                    placeholder="Note title (e.g. Payment Retry System)"
                    value={noteTitle}
                    onChange={(e) => setNoteTitle(e.target.value)}
                    className="md:col-span-2 px-2.5 py-1.5 rounded bg-dark-900 border border-dark-700 text-xs text-dark-100"
                  />
                  <select
                    value={noteKind}
                    onChange={(e) => setNoteKind(e.target.value as DocumentKind)}
                    className="px-2.5 py-1.5 rounded bg-dark-900 border border-dark-700 text-xs text-dark-100"
                  >
                    <option value="project_note">Project Note</option>
                    <option value="qa_bank">Q&amp;A Bank</option>
                    <option value="job_description">Job Description</option>
                    <option value="other">Other</option>
                  </select>
                </div>
                <textarea
                  value={noteText}
                  onChange={(e) => setNoteText(e.target.value)}
                  rows={3}
                  placeholder="Write project architecture details, metrics, or custom Q&A..."
                  className="w-full p-2.5 rounded bg-dark-900 border border-dark-700 text-xs text-dark-100"
                />
                <button
                  onClick={handleAddNote}
                  disabled={!noteTitle.trim() || !noteText.trim()}
                  className="px-3 py-1.5 rounded bg-dark-700 hover:bg-dark-600 text-xs text-dark-100 disabled:opacity-40"
                >
                  Add Note to Knowledge Base
                </button>
              </div>
            </div>

            {/* Live BM25 Retrieval Tester */}
            <div className="p-4 rounded-xl border border-dark-700 bg-dark-800/40 space-y-3">
              <div className="flex gap-2">
                <div className="relative flex-1">
                  <Search className="w-3.5 h-3.5 text-dark-500 absolute left-2.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => e.key === 'Enter' && handleSearch()}
                    placeholder="Test local BM25 retrieval (e.g. Redis caching outage)..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-dark-900 border border-dark-700 text-xs text-dark-100"
                  />
                </div>
                <button
                  onClick={handleSearch}
                  className="px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-xs text-white"
                >
                  Search
                </button>
              </div>
              {searchResults.length > 0 && (
                <div className="space-y-2">
                  {searchResults.map((r) => (
                    <div
                      key={r.chunk.id}
                      className="p-2.5 rounded-lg bg-dark-900 border border-dark-700 text-xs"
                    >
                      <div className="flex justify-between text-[10px] text-dark-400 mb-1">
                        <span className="font-semibold text-blue-300">
                          [{r.chunk.kind}] {r.chunk.documentTitle}
                        </span>
                        <span className="font-mono">score {r.score.toFixed(2)}</span>
                      </div>
                      <p className="text-dark-200 line-clamp-3">{r.chunk.content}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </>
        )}
      </div>

      <ConfirmDialog
        open={Boolean(deleteProfileTarget)}
        onOpenChange={(open) => !open && setDeleteProfileTarget(null)}
        title="Delete profile and its indexed documents?"
        description="This removes the profile, inline resume/JD, and all attached document chunks from your local Knowledge Base."
        confirmLabel="Delete Profile"
        onConfirm={handleDeleteProfile}
      />
    </div>
  )
}
