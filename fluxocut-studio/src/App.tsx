
import { useEffect, useMemo, useRef, useState } from 'react'
import type { CSSProperties, DragEvent } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowDownRight, ArrowRight, AudioLines, Bell, Captions, Check,
  ChevronDown, CircleHelp, Film, HardDrive, Layers3,
  LayoutDashboard, Menu, MoreHorizontal, Plus, Search, Settings2,
  Trash2, Upload, WandSparkles, X, Pencil, Play, Languages
} from 'lucide-react'
import type { Project, Preset } from './types'

type UploadResponse = {
  success: boolean
  video_id: string
  original_filename: string
  stored_filename: string
  file_size_bytes: number
  message: string
}

type TranscriptWord = {
  word: string
  start: number
  end: number
  probability: number | null
}

type TranscriptSegment = {
  id: number
  start: number
  end: number
  text: string
  words: TranscriptWord[]
}

type TranscriptResponse = {
  success: boolean
  video_id: string
  filename: string
  model: string
  device: string
  language: string
  language_probability: number
  duration_seconds: number
  segment_count: number
  word_count: number
  segments: TranscriptSegment[]
  words: TranscriptWord[]
  transcript_file: string
  message: string
}

const API_URL = 'http://127.0.0.1:8000'

const starterPresets: Preset[] = [
  { id: 'p1', name: 'Studio clean', description: 'Quiet, editorial subtitles', color: '#e8e9ee' },
  { id: 'p2', name: 'Electric focus', description: 'High-contrast keyword emphasis', color: '#d7ff4f' },
  { id: 'p3', name: 'Warm storyteller', description: 'Soft, cinematic typography', color: '#f2b98b' },
]

const templateGroups = [
  { name: 'Viral punch', category: 'Trending', tag: 'TRENDING', style: 'punch', sample: 'MAKE IT\\nCOUNT.', detail: 'Kinetic word emphasis' },
  { name: 'Studio mono', category: 'Minimal', tag: 'CLEAN', style: 'mono', sample: 'the story\\nstarts here', detail: 'Minimal, crisp subtitles' },
  { name: 'Golden hour', category: 'Cinematic', tag: 'CINEMATIC', style: 'gold', sample: 'A moment\\nto remember', detail: 'Warm film-like treatment' },
  { name: 'Level up', category: 'Gaming', tag: 'GAMING', style: 'game', sample: 'LEVEL\\nUP!', detail: 'Neon glow and impact' },
  { name: 'Deep focus', category: 'Podcast', tag: 'PODCAST', style: 'pod', sample: 'LET’S TALK\\nABOUT IT', detail: 'Centre-stage word focus' },
  { name: 'Momentum', category: 'Motivation', tag: 'MOTIVATION', style: 'motive', sample: 'KEEP\\nMOVING.', detail: 'Bold, uplifting emphasis' },
]

const nav = [
  { label: 'Workspace', items: [{ label: 'Overview', icon: LayoutDashboard }, { label: 'All projects', icon: Film }] },
  { label: 'Your library', items: [{ label: 'Caption styles', icon: Captions }, { label: 'Templates', icon: Layers3 }] },
]

const initialProjects: Project[] = []

function readStored<T,>(key: string, fallback: T): T {
  try {
    const raw = localStorage.getItem(key)
    return raw ? JSON.parse(raw) as T : fallback
  } catch {
    return fallback
  }
}

function dateLabel(value: string) {
  return new Intl.DateTimeFormat('en', {
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  }).format(new Date(value))
}

function App() {
  const [projects, setProjects] = useState<Project[]>(() => readStored('fluxo-projects', initialProjects))
  const [presets, setPresets] = useState<Preset[]>(() => readStored('fluxo-presets', starterPresets))
  const [query, setQuery] = useState('')
  const [activeNav, setActiveNav] = useState('Overview')
  const [activeCategory, setActiveCategory] = useState('All styles')
  const [modal, setModal] = useState<'project' | 'preset' | null>(null)
  const [projectName, setProjectName] = useState('')
  const [presetName, setPresetName] = useState('')
  const [menuFor, setMenuFor] = useState<string | null>(null)
  const [editing, setEditing] = useState<string | null>(null)
  const [mobileNav, setMobileNav] = useState(false)
  const [toast, setToast] = useState('')
  const [selectedProject, setSelectedProject] = useState<Project | null>(null)

  const fileInputRef = useRef<HTMLInputElement>(null)
  const videoElementRef = useRef<HTMLVideoElement>(null)

  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState(0)
  const [uploadedVideo, setUploadedVideo] = useState<UploadResponse | null>(null)
  const [videoPreview, setVideoPreview] = useState('')
  const [videoDuration, setVideoDuration] = useState(0)
  const [videoResolution, setVideoResolution] = useState('')
  const [isDragging, setIsDragging] = useState(false)

  const [transcribing, setTranscribing] = useState(false)
  const [transcript, setTranscript] = useState<TranscriptResponse | null>(null)
  const [transcriptError, setTranscriptError] = useState('')
  const [editingSegment, setEditingSegment] = useState<number | null>(null)

  useEffect(() => {
    localStorage.setItem('fluxo-projects', JSON.stringify(projects))
  }, [projects])

  useEffect(() => {
    localStorage.setItem('fluxo-presets', JSON.stringify(presets))
  }, [presets])

  useEffect(() => {
    if (!toast) return
    const timer = window.setTimeout(() => setToast(''), 2600)
    return () => window.clearTimeout(timer)
  }, [toast])

  useEffect(() => {
    return () => {
      if (videoPreview) URL.revokeObjectURL(videoPreview)
    }
  }, [videoPreview])

  const filteredProjects = useMemo(
    () => projects.filter(p => p.name.toLowerCase().includes(query.toLowerCase())),
    [projects, query]
  )

  const filteredTemplates = templateGroups.filter(
    t => activeCategory === 'All styles' || t.category === activeCategory
  )

  const categories = ['All styles', 'Trending', 'Podcast', 'Cinematic', 'Minimal', 'Gaming', 'Motivation']

  function createProject() {
    const name = projectName.trim() || `Untitled project ${projects.length + 1}`
    const now = new Date().toISOString()

    const project: Project = {
      id: crypto.randomUUID(),
      name,
      createdAt: now,
      updatedAt: now,
      status: 'Draft',
      accent: ['#d7ff4f', '#a99bff', '#ff9e75'][projects.length % 3]
    }

    setProjects(current => [project, ...current])
    setProjectName('')
    setModal(null)
    setSelectedProject(project)
    setToast('Project created.')
  }

  function renameProject(id: string, name: string) {
    if (!name.trim()) return

    setProjects(current => current.map(p =>
      p.id === id ? { ...p, name: name.trim(), updatedAt: new Date().toISOString() } : p
    ))

    setEditing(null)
    setToast('Project renamed.')
  }

  function deleteProject(id: string) {
    setProjects(current => current.filter(p => p.id !== id))
    setMenuFor(null)

    if (selectedProject?.id === id) {
      setSelectedProject(null)
      setVideoPreview('')
      setUploadedVideo(null)
      setTranscript(null)
      setTranscriptError('')
    }

    setToast('Project deleted.')
  }

  function createPreset() {
    if (!presetName.trim()) return

    setPresets(current => [
      ...current,
      {
        id: crypto.randomUUID(),
        name: presetName.trim(),
        description: 'Custom style preset',
        color: '#d7ff4f'
      }
    ])

    setPresetName('')
    setModal(null)
    setToast('Preset saved locally.')
  }

  function handleVideoUpload(file: File) {
    const allowedExtensions = ['.mp4', '.mov', '.mkv', '.webm', '.avi']
    const extension = file.name.substring(file.name.lastIndexOf('.')).toLowerCase()

    if (!allowedExtensions.includes(extension)) {
      setToast('Unsupported video format. Please select MP4, MOV, MKV, WEBM or AVI.')
      return
    }

    if (uploading || transcribing) {
      setToast('Please wait for the current operation to finish.')
      return
    }

    if (!selectedProject) {
      const now = new Date().toISOString()

      const project: Project = {
        id: crypto.randomUUID(),
        name: file.name.replace(/\.[^/.]+$/, ''),
        createdAt: now,
        updatedAt: now,
        status: 'Draft',
        accent: '#d7ff4f'
      }

      setProjects(current => [project, ...current])
      setSelectedProject(project)
    }

    const previewURL = URL.createObjectURL(file)

    setVideoPreview(previewURL)
    setUploadedVideo(null)
    setTranscript(null)
    setTranscriptError('')
    setUploadProgress(0)
    setVideoDuration(0)
    setVideoResolution('')
    setUploading(true)

    const formData = new FormData()
    formData.append('file', file)

    const xhr = new XMLHttpRequest()
    xhr.open('POST', `${API_URL}/api/upload`)

    xhr.upload.onprogress = event => {
      if (event.lengthComputable) {
        setUploadProgress(Math.round((event.loaded / event.total) * 100))
      }
    }

    xhr.onload = () => {
      setUploading(false)

      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const response: UploadResponse = JSON.parse(xhr.responseText)
          setUploadedVideo(response)
          setUploadProgress(100)
          setToast('Video uploaded successfully!')
        } catch {
          setToast('The server returned an invalid response.')
        }
      } else {
        let message = 'Upload failed. Please try again.'
        try {
          const response = JSON.parse(xhr.responseText)
          if (response.detail) message = response.detail
        } catch {
          // Keep the default error message.
        }
        setToast(message)
      }
    }

    xhr.onerror = () => {
      setUploading(false)
      setToast('Cannot connect to the backend. Check whether FastAPI is running.')
    }

    xhr.onabort = () => {
      setUploading(false)
      setToast('Upload cancelled.')
    }

    xhr.send(formData)
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault()
    setIsDragging(false)

    const file = event.dataTransfer.files[0]
    if (file) handleVideoUpload(file)
  }

  async function generateCaptions() {
    if (!uploadedVideo || uploading || transcribing) return

    setTranscribing(true)
    setTranscriptError('')
    setTranscript(null)

    try {
      const response = await fetch(
        `${API_URL}/api/videos/${uploadedVideo.video_id}/transcribe`,
        { method: 'POST' }
      )

      const data = await response.json()

      if (!response.ok) {
        throw new Error(data.detail || 'Transcription failed. Please try again.')
      }

      setTranscript(data as TranscriptResponse)
      setToast('Captions generated successfully!')
    } catch (error) {
      setTranscriptError(
        error instanceof Error ? error.message : 'Unable to generate captions.'
      )
    } finally {
      setTranscribing(false)
    }
  }

  function updateTranscriptSegment(segmentId: number, text: string) {
    setTranscript(current => {
      if (!current) return current

      return {
        ...current,
        segments: current.segments.map(segment =>
          segment.id === segmentId ? { ...segment, text } : segment
        )
      }
    })
  }

  function seekToTimestamp(seconds: number) {
    if (!videoElementRef.current) return

    videoElementRef.current.currentTime = seconds
    void videoElementRef.current.play()
  }

  function formatTimestamp(seconds: number) {
    const minutes = Math.floor(seconds / 60)
    const remaining = (seconds % 60).toFixed(1).padStart(4, '0')
    return `${String(minutes).padStart(2, '0')}:${remaining}`
  }

  function formatFileSize(bytes: number) {
    return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
  }

  return (
    <div className="app-shell">
      <aside className={`sidebar ${mobileNav ? 'sidebar-open' : ''}`}>
        <div className="brand-lockup">
          <div className="brand-mark"><AudioLines size={20} strokeWidth={2.4}/></div>
          <div>
            <div className="brand-name">fluxo<span>.</span></div>
            <div className="brand-sub">CREATOR STUDIO</div>
          </div>
          <button className="icon-button mobile-close" onClick={() => setMobileNav(false)} aria-label="Close menu">
            <X size={18}/>
          </button>
        </div>

        <button className="workspace-switch">
          <div className="workspace-avatar">M</div>
          <div className="workspace-copy">
            <strong>My workspace</strong>
            <span>Local workspace</span>
          </div>
          <ChevronDown size={15}/>
        </button>

        <div className="nav-groups">
          {nav.map(group => (
            <div className="nav-group" key={group.label}>
              <div className="nav-caption">{group.label}</div>
              {group.items.map(item => {
                const Icon = item.icon

                return (
                  <button
                    key={item.label}
                    onClick={() => {
                      setActiveNav(item.label)
                      setMobileNav(false)
                      setSelectedProject(null)
                    }}
                    className={`nav-link ${activeNav === item.label ? 'active' : ''}`}
                  >
                    <Icon size={17}/>
                    <span>{item.label}</span>
                    {item.label === 'All projects' && <span className="nav-count">{projects.length}</span>}
                  </button>
                )
              })}
            </div>
          ))}
        </div>

        <div className="sidebar-bottom">
          <div className="local-card">
            <div className="local-icon"><HardDrive size={16}/></div>
            <div>
              <strong>Private by default</strong>
              <span>Your files stay on this device.</span>
            </div>
            <Check size={14} className="local-check"/>
          </div>

          <button className="nav-link"><Settings2 size={17}/><span>Settings</span></button>
          <button className="nav-link"><CircleHelp size={17}/><span>Help centre</span><ArrowUpRightIcon/></button>

          <div className="profile-row">
            <div className="profile-avatar">P</div>
            <div className="profile-copy">
              <strong>Creator</strong>
              <span>Free · Local edition</span>
            </div>
            <MoreHorizontal size={18}/>
          </div>
        </div>
      </aside>

      <main className="main-area">
        <header className="topbar">
          <div className="breadcrumb">
            <button className="icon-button menu-trigger" onClick={() => setMobileNav(true)}>
              <Menu size={19}/>
            </button>
            <span>Workspace</span>
            <span className="crumb-slash">/</span>
            <strong>{activeNav}</strong>
          </div>

          <div className="top-actions">
            <div className="system-status"><span className="status-dot"/><span>LOCAL MODE</span></div>
            <button className="icon-button notification" aria-label="Notifications"><Bell size={17}/></button>
            <div className="top-avatar">P</div>
          </div>
        </header>

        <div className="page-content">
          <input
            ref={fileInputRef}
            type="file"
            accept=".mp4,.mov,.mkv,.webm,.avi,video/*"
            hidden
            onChange={event => {
              const file = event.target.files?.[0]
              if (file) handleVideoUpload(file)
              event.target.value = ''
            }}
          />

          {selectedProject ? (
            <section className="project-open">
              <button className="back-link" onClick={() => setSelectedProject(null)}>
                ← Back to workspace
              </button>

              <div className="project-open-head">
                <div>
                  <div className="eyebrow">PROJECT WORKSPACE</div>
                  <h1>{selectedProject.name}</h1>
                  <p className="muted">
                    Upload your video and prepare it for caption editing.
                  </p>
                </div>
                <span className="status-pill"><span/> Draft</span>
              </div>

              <div
                className="coming-canvas"
                onDragOver={event => {
                  event.preventDefault()
                  setIsDragging(true)
                }}
                onDragLeave={event => {
                  if (!event.currentTarget.contains(event.relatedTarget as Node)) {
                    setIsDragging(false)
                  }
                }}
                onDrop={handleDrop}
                style={{
                  border: isDragging ? '2px dashed #d7ff4f' : '1px dashed #454653',
                  background: isDragging ? '#20251b' : undefined,
                  padding: '32px',
                  borderRadius: '16px',
                  transition: 'all 0.2s ease'
                }}
              >
                {!videoPreview ? (
                  <>
                    <div className="canvas-orbit"><Upload size={28}/></div>
                    <h2>Bring your video into the studio.</h2>
                    <p>
                      Drag and drop your video here, or browse your device.
                      MP4, MOV, MKV, WEBM and AVI supported.
                    </p>
                    <button className="primary-button" onClick={() => fileInputRef.current?.click()}>
                      <Upload size={16}/> Choose video
                    </button>
                  </>
                ) : (
                  <>
                    <h2>Your video</h2>

                    <video
                      ref={videoElementRef}
                      src={videoPreview}
                      controls
                      onLoadedMetadata={event => {
                        const video = event.currentTarget
                        setVideoDuration(video.duration)
                        setVideoResolution(`${video.videoWidth} × ${video.videoHeight}`)
                      }}
                      style={{
                        width: '100%',
                        maxHeight: '480px',
                        background: '#000',
                        borderRadius: '12px',
                        margin: '20px 0'
                      }}
                    />

                    <p>{uploadedVideo?.original_filename || 'Preparing upload...'}</p>

                    {uploading && (
                      <div style={{ width: '100%', margin: '16px 0' }}>
                        <p>Uploading video: {uploadProgress}%</p>
                        <div style={{
                          height: '7px',
                          background: '#292b34',
                          borderRadius: '10px',
                          overflow: 'hidden'
                        }}>
                          <div style={{
                            width: `${uploadProgress}%`,
                            height: '100%',
                            background: '#d7ff4f',
                            transition: 'width 0.2s'
                          }}/>
                        </div>
                      </div>
                    )}

                    {uploadedVideo && (
                      <div style={{ textAlign: 'left', marginTop: '18px' }}>
                        <p><Check size={15}/> Upload completed</p>
                        <p>Size: {formatFileSize(uploadedVideo.file_size_bytes)}</p>
                        <p>Duration: {videoDuration ? `${videoDuration.toFixed(1)} seconds` : 'Reading...'}</p>
                        <p>Resolution: {videoResolution || 'Reading...'}</p>
                        <p>Video ID: {uploadedVideo.video_id}</p>
                      </div>
                    )}

                    {!uploading && (
                      <button
                        className="outline-button"
                        onClick={() => fileInputRef.current?.click()}
                      >
                        <Upload size={15}/> Choose another video
                      </button>
                    )}

                    {uploadedVideo && (
                      <section style={{ marginTop: '28px', textAlign: 'left', borderTop: '1px solid #343640', paddingTop: '24px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '16px', flexWrap: 'wrap' }}>
                          <div>
                            <div className="eyebrow">AI SPEECH RECOGNITION</div>
                            <h2 style={{ margin: '8px 0 4px' }}>Generate your captions</h2>
                            <p style={{ margin: 0, color: '#a4a5b0' }}>
                              Faster-Whisper · NVIDIA GPU · Word timestamps
                            </p>
                          </div>

                          <button
                            className="primary-button"
                            onClick={generateCaptions}
                            disabled={transcribing || uploading}
                            style={{
                              opacity: transcribing ? 0.7 : 1,
                              cursor: transcribing ? 'wait' : 'pointer'
                            }}
                          >
                            <WandSparkles size={16}/>
                            {transcribing
                              ? 'Generating captions...'
                              : transcript
                                ? 'Regenerate captions'
                                : 'Generate captions'}
                          </button>
                        </div>

                        {transcribing && (
                          <div style={{
                            marginTop: '18px',
                            padding: '14px 16px',
                            borderRadius: '10px',
                            background: '#20212a',
                            color: '#d7ff4f'
                          }}>
                            Processing your audio on the GPU. Keep this page open until transcription finishes.
                          </div>
                        )}

                        {transcriptError && (
                          <div
                            role="alert"
                            style={{
                              marginTop: '16px',
                              padding: '14px 16px',
                              borderRadius: '10px',
                              background: '#351f25',
                              color: '#ffb4bd'
                            }}
                          >
                            {transcriptError}
                          </div>
                        )}

                        {transcript && (
                          <div style={{ marginTop: '24px' }}>
                            <div style={{
                              display: 'flex',
                              gap: '18px',
                              flexWrap: 'wrap',
                              color: '#b9bac4',
                              fontSize: '13px',
                              marginBottom: '16px'
                            }}>
                              <span>
                                Language: <strong style={{ color: '#fff' }}>
                                  {transcript.language.toUpperCase()}
                                </strong>
                              </span>
                              <span>
                                Segments: <strong style={{ color: '#fff' }}>
                                  {transcript.segment_count}
                                </strong>
                              </span>
                              <span>
                                Words: <strong style={{ color: '#fff' }}>
                                  {transcript.word_count}
                                </strong>
                              </span>
                              <span>
                                Engine: <strong style={{ color: '#fff' }}>
                                  {transcript.model} / {transcript.device}
                                </strong>
                              </span>
                            </div>

                            <div style={{ display: 'grid', gap: '10px' }}>
                              {transcript.segments.map(segment => (
                                <div
                                  key={segment.id}
                                  style={{
                                    display: 'grid',
                                    gridTemplateColumns: '100px minmax(0, 1fr)',
                                    gap: '12px',
                                    padding: '14px',
                                    border: '1px solid #383a46',
                                    borderRadius: '10px',
                                    background: '#191a21'
                                  }}
                                >
                                  <button
                                    type="button"
                                    onClick={() => seekToTimestamp(segment.start)}
                                    title="Play video from this caption"
                                    style={{
                                      border: 0,
                                      borderRadius: '7px',
                                      background: '#292b35',
                                      color: '#d7ff4f',
                                      padding: '8px',
                                      height: 'fit-content',
                                      cursor: 'pointer',
                                      fontSize: '12px'
                                    }}
                                  >
                                    <Play
                                      size={12}
                                      style={{
                                        display: 'inline',
                                        verticalAlign: 'middle',
                                        marginRight: '4px'
                                      }}
                                    />
                                    {formatTimestamp(segment.start)}
                                  </button>

                                  <div>
                                    {editingSegment === segment.id ? (
                                      <textarea
                                        value={segment.text}
                                        onChange={event =>
                                          updateTranscriptSegment(segment.id, event.target.value)
                                        }
                                        onBlur={() => setEditingSegment(null)}
                                        autoFocus
                                        rows={2}
                                        style={{
                                          width: '100%',
                                          resize: 'vertical',
                                          boxSizing: 'border-box',
                                          padding: '9px',
                                          borderRadius: '7px',
                                          border: '1px solid #d7ff4f',
                                          background: '#22232c',
                                          color: '#fff',
                                          font: 'inherit'
                                        }}
                                      />
                                    ) : (
                                      <button
                                        type="button"
                                        onClick={() => setEditingSegment(segment.id)}
                                        title="Click to edit this caption"
                                        style={{
                                          display: 'block',
                                          width: '100%',
                                          textAlign: 'left',
                                          padding: 0,
                                          border: 0,
                                          background: 'transparent',
                                          color: '#f2f2f5',
                                          font: 'inherit',
                                          lineHeight: 1.6,
                                          cursor: 'text'
                                        }}
                                      >
                                        {segment.text || 'Click to add caption text'}
                                      </button>
                                    )}

                                    <div style={{
                                      marginTop: '8px',
                                      color: '#858795',
                                      fontSize: '11px'
                                    }}>
                                      {formatTimestamp(segment.start)} – {formatTimestamp(segment.end)}
                                      {' · '}{segment.words.length} words · Click text to edit
                                    </div>
                                  </div>
                                </div>
                              ))}
                            </div>

                            <p style={{
                              color: '#9294a0',
                              fontSize: '12px',
                              marginTop: '14px'
                            }}>
                              Original AI transcript is saved on the backend. Edits in this editor are currently held in this page's state; persistent caption editing and export will be added in the next phase.
                            </p>
                          </div>
                        )}
                      </section>
                    )}
                  </>
                )}
              </div>
            </section>
          ) : (
            <>
              <section className="hero-row">
                <div>
                  <div className="eyebrow">
                    <span className="eyebrow-line"/> YOUR CREATIVE WORKSPACE
                  </div>
                  <h1>Make every word<br/><span>worth watching.</span></h1>
                  <p className="hero-description">
                    Your videos. Your voice. Captions that move with the story.
                  </p>
                </div>

                <div className="hero-art" aria-hidden="true">
                  <div className="art-ring ring-one"/>
                  <div className="art-ring ring-two"/>
                  <div className="art-core"><AudioLines size={34}/></div>
                  <div className="art-chip chip-a">Aa <span>CAPTIONS</span></div>
                  <div className="art-chip chip-b"><Languages size={14}/> <span>19 LANGUAGES</span></div>
                  <div className="art-chip chip-c"><WandSparkles size={14}/> <span>WORD-LEVEL AI</span></div>
                  <div className="art-cross cross-one">✳</div>
                  <div className="art-cross cross-two">✳</div>
                </div>
              </section>

              <section className="quick-actions">
                <button className="quick-card create-card" onClick={() => setModal('project')}>
                  <div className="quick-icon lime"><Plus size={19}/></div>
                  <div>
                    <strong>Start a new project</strong>
                    <span>Bring a video to life with captions</span>
                  </div>
                  <ArrowRight size={18} className="quick-arrow"/>
                </button>

                <button className="quick-card" onClick={() => fileInputRef.current?.click()}>
                  <div className="quick-icon violet"><Upload size={18}/></div>
                  <div>
                    <strong>Upload a video</strong>
                    <span>MP4, MOV, MKV, WEBM & more</span>
                  </div>
                  <span className="soon-tag">IMPORT VIDEO</span>
                </button>
              </section>

              <section className="section-block projects-section">
                <div className="section-heading">
                  <div>
                    <div className="eyebrow">YOUR WORK</div>
                    <h2>
                      Recent projects <span className="section-count">
                        {projects.length.toString().padStart(2, '0')}
                      </span>
                    </h2>
                  </div>

                  <div className="section-tools">
                    <div className="search-box">
                      <Search size={15}/>
                      <input
                        value={query}
                        onChange={event => setQuery(event.target.value)}
                        placeholder="Search projects..."
                        aria-label="Search projects"
                      />
                      <kbd>⌘ K</kbd>
                    </div>
                    <button className="text-button" onClick={() => setActiveNav('All projects')}>
                      View all <ArrowRight size={14}/>
                    </button>
                  </div>
                </div>

                {filteredProjects.length === 0 ? (
                  <div className="empty-projects">
                    <div className="empty-icon"><Film size={22}/></div>
                    <div>
                      <strong>{query ? 'No matching projects' : 'Your next project belongs here.'}</strong>
                      <p>
                        {query
                          ? 'Try a different project name.'
                          : 'Create a workspace for your next video. Your projects are saved locally on this device.'}
                      </p>
                    </div>
                    <button
                      className="outline-button"
                      onClick={() => { setQuery(''); setModal('project') }}
                    >
                      <Plus size={15}/> New project
                    </button>
                  </div>
                ) : (
                  <div className="project-grid">
                    {filteredProjects.slice(0, 4).map((p, i) => (
                      <motion.article layout key={p.id} className="project-card">
                        <button className="project-thumb" onClick={() => setSelectedProject(p)}>
                          <div className={`thumb-art thumb-${i % 3}`}>
                            <div className="thumb-grid"/>
                            <div className="thumb-play"><Play size={15} fill="currentColor"/></div>
                            <div className="thumb-caption">YOUR STORY<br/><b>IN MOTION.</b></div>
                            <span className="thumb-duration">PROJECT</span>
                          </div>
                        </button>

                        <div className="project-info">
                          {editing === p.id ? (
                            <form onSubmit={event => {
                              event.preventDefault()
                              const data = new FormData(event.currentTarget)
                              renameProject(p.id, String(data.get('name') || ''))
                            }}>
                              <input autoFocus name="name" defaultValue={p.name} className="rename-input"/>
                            </form>
                          ) : (
                            <button className="project-title" onClick={() => setSelectedProject(p)}>
                              {p.name}
                            </button>
                          )}

                          <span>{dateLabel(p.updatedAt)}</span>

                          <button
                            className="project-menu icon-button"
                            onClick={() => setMenuFor(menuFor === p.id ? null : p.id)}
                            aria-label="Project options"
                          >
                            <MoreHorizontal size={18}/>
                          </button>

                          {menuFor === p.id && (
                            <div className="context-menu">
                              <button onClick={() => { setEditing(p.id); setMenuFor(null) }}>
                                <Pencil size={14}/> Rename
                              </button>
                              <button className="danger" onClick={() => deleteProject(p.id)}>
                                <Trash2 size={14}/> Delete
                              </button>
                            </div>
                          )}
                        </div>
                      </motion.article>
                    ))}
                  </div>
                )}
              </section>

              <section className="section-block templates-section">
                <div className="section-heading">
                  <div>
                    <div className="eyebrow">FIND YOUR LOOK</div>
                    <h2>Caption styles <span className="new-label">CURATED LIBRARY</span></h2>
                  </div>
                  <button className="text-button" onClick={() => setActiveNav('Templates')}>
                    Explore library <ArrowRight size={14}/>
                  </button>
                </div>

                <div className="filter-row">
                  {categories.map(category => (
                    <button
                      key={category}
                      onClick={() => setActiveCategory(category)}
                      className={`filter-chip ${activeCategory === category ? 'selected' : ''}`}
                    >
                      {category}
                    </button>
                  ))}
                </div>

                <div className="template-grid">
                  {filteredTemplates.map(template => (
                    <button
                      className="template-card"
                      key={template.name}
                      onClick={() => setToast(`${template.name} preview selected. Template application will be wired in the editor phase.`)}
                    >
                      <div className={`template-preview style-${template.style}`}>
                        <span className="template-tag">{template.tag}</span>
                        <div className="template-sample">
                          {template.sample.split('\\n').map((line, i) => <span key={i}>{line}</span>)}
                        </div>
                        <span className="template-preview-play">
                          <Play size={12} fill="currentColor"/>
                        </span>
                      </div>
                      <div className="template-meta">
                        <div>
                          <strong>{template.name}</strong>
                          <span>{template.detail}</span>
                        </div>
                        <ArrowUpRightIcon/>
                      </div>
                    </button>
                  ))}
                </div>
              </section>

              <section className="section-block presets-section">
                <div className="section-heading">
                  <div>
                    <div className="eyebrow">MADE BY YOU</div>
                    <h2>Your saved presets</h2>
                  </div>
                  <button className="text-button" onClick={() => setModal('preset')}>
                    <Plus size={15}/> Create preset
                  </button>
                </div>

                <div className="preset-row">
                  {presets.map(preset => (
                    <div className="preset-card" key={preset.id}>
                      <div
                        className="preset-swatch"
                        style={{ '--swatch': preset.color } as CSSProperties}
                      >
                        Aa
                      </div>
                      <div className="preset-copy">
                        <strong>{preset.name}</strong>
                        <span>{preset.description}</span>
                      </div>
                      <button
                        className="icon-button preset-delete"
                        onClick={() => {
                          setPresets(current => current.filter(item => item.id !== preset.id))
                          setToast('Preset removed.')
                        }}
                        aria-label={`Delete ${preset.name}`}
                      >
                        <Trash2 size={15}/>
                      </button>
                    </div>
                  ))}

                  {presets.length === 0 && (
                    <div className="preset-empty">
                      No saved presets yet. Create a style you can reuse across projects.
                    </div>
                  )}
                </div>
              </section>
            </>
          )}

          <footer className="footer">
            <span>FLUXO STUDIO <i>·</i> LOCAL-FIRST CREATIVE TOOLS</span>
            <span>BUILT FOR THE STORIES YOU TELL.</span>
          </footer>
        </div>
      </main>

      <AnimatePresence>
        {modal && (
          <motion.div
            className="modal-backdrop"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onMouseDown={event => {
              if (event.target === event.currentTarget) setModal(null)
            }}
          >
            <motion.div
              className="modal"
              initial={{ y: 18, opacity: 0, scale: .98 }}
              animate={{ y: 0, opacity: 1, scale: 1 }}
              exit={{ y: 12, opacity: 0 }}
            >
              <div className="modal-top">
                <div>
                  <div className="eyebrow">
                    {modal === 'project' ? 'NEW WORKSPACE' : 'YOUR STYLE LIBRARY'}
                  </div>
                  <h2>
                    {modal === 'project' ? 'Start something good.' : 'Save a caption preset.'}
                  </h2>
                </div>
                <button className="icon-button" onClick={() => setModal(null)}>
                  <X size={18}/>
                </button>
              </div>

              <p>
                {modal === 'project'
                  ? 'Give this project a name. You can upload your video after creating it.'
                  : 'Create a reusable style preset. You can fine-tune typography and animation in the editor phase.'}
              </p>

              <form onSubmit={event => {
                event.preventDefault()
                modal === 'project' ? createProject() : createPreset()
              }}>
                <label>{modal === 'project' ? 'PROJECT NAME' : 'PRESET NAME'}</label>
                <input
                  autoFocus
                  value={modal === 'project' ? projectName : presetName}
                  onChange={event => modal === 'project'
                    ? setProjectName(event.target.value)
                    : setPresetName(event.target.value)}
                  placeholder={modal === 'project'
                    ? 'e.g. Sunday film, Product launch...'
                    : 'e.g. My signature style'}
                  maxLength={64}
                />
                <div className="modal-actions">
                  <button type="button" className="outline-button" onClick={() => setModal(null)}>
                    Cancel
                  </button>
                  <button type="submit" className="primary-button">
                    <Plus size={15}/>
                    {modal === 'project' ? 'Create project' : 'Save preset'}
                  </button>
                </div>
              </form>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div
            className="toast"
            initial={{ y: 20, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={{ y: 12, opacity: 0 }}
          >
            <Check size={16}/>{toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}

function ArrowUpRightIcon() {
  return <ArrowDownRight size={15} className="subtle-arrow"/>
}

export default App
