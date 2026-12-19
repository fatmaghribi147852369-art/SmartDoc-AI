import { useState, useRef, useEffect } from 'react'
import './App.css'

const API = 'http://localhost:5000/api'

const AUDIO_FORMATS = /\.(mp3|wav|m4a|ogg|webm)$/i

function formatValue(value) {
  if (value === null || value === undefined) {
    return 'Non renseigné'
  }

  if (Array.isArray(value)) {
    return value.map(formatValue).join(' • ')
  }

  if (typeof value === 'object') {
    return Object.entries(value)
      .map(([key, val]) => `${key} : ${formatValue(val)}`)
      .join(' | ')
  }

  return String(value)
}

function Language({audio, value, change, disabled}) {
  return <label style={{display:'inline-flex', alignItems:'center', gap:10, flexWrap:'wrap'}}>
    {audio ? 'Langue de l’enregistrement' : 'Langue de réponse'}
    <select value={value} disabled={disabled} onChange={e => change(e.target.value)}
      style={{padding:10, borderRadius:8, border:'1px solid #c7d2fe', background:'white', color:'#334155'}}>
      {audio && <option value="auto">Détection automatique</option>}
      <option value="fr">Français</option>
      <option value="en">English</option>
      <option value="ar">Arabe</option>
    </select>
  </label>
}

function Player({file, player}) {
  useEffect(() => {
    const audio = player.current
    const url = URL.createObjectURL(file)
    audio.src = url
    return () => URL.revokeObjectURL(url)
  }, [file, player])
  return <audio ref={player} controls style={{width:'100%',maxWidth:550}} />
}

function App() {
  const [file, setFile] = useState(null)
  const [result, setResult] = useState(null)
  const [loading, setLoading] = useState(false)
  const [asking, setAsking] = useState(false)
  const [question, setQuestion] = useState('')
  const [messages, setMessages] = useState([])
  const [error, setError] = useState('')
  const [activeTab, setActiveTab] = useState('analysis')

  const isAudio = AUDIO_FORMATS.test(result?.filename || '')
  const selectedAudio = AUDIO_FORMATS.test(file?.name || '')

  const [language,setLanguage] = useState('auto')
  const [reply,setReply] = useState('fr')
  const [drag,setDrag] = useState(false)
  const [notice,setNotice] = useState('')
  const player = useRef(null)
  const picker = useRef(null)
  const results = useRef(null)
  const busy = loading || asking
  const tools = {display:'flex',flexWrap:'wrap',gap:10,margin:'14px 0',alignItems:'center'}
  const suggestions = /contrat/i.test(result?.analysis?.type_document)
    ? ['Quelles sont les obligations des parties ?', 'Quels sont les montants et les délais ?']
    : ['Quels sont les points essentiels ?', 'Quelles dates sont mentionnées ?', 'Explique les termes importants.']

  function selectFile(files) {
    if (busy || !files.length) return
    const next = files[0]
    setResult(null)
    setMessages([])
    setQuestion('')
    setNotice('')
    setActiveTab('analysis')
    setFile(null)
    if (files.length !== 1) return setError('Choisissez un seul fichier.')
    if (!/\.(pdf|png|jpg|jpeg|webp|mp3|wav|m4a|ogg|webm)$/i.test(next.name))
      return setError('Format non pris en charge.')
    if (!next.size || next.size > 20*1024*1024) return setError('Fichier vide ou supérieur à 20 Mo.')
    setLanguage('auto')
    setError('')
    setFile(next)
  }

  function openTab(tab) {
    if (!result) return setError('Importez et analysez d’abord un fichier.')
    setActiveTab(tab)
    results.current?.scrollIntoView({behavior:'smooth'})
  }

  function downloadText() {
    const url = URL.createObjectURL(new Blob([result.text], {type:'text/plain;charset=utf-8'}))
    const a = document.createElement('a')
    a.href = url
    a.download = result.filename + '.txt'
    a.click()
    setTimeout(() => URL.revokeObjectURL(url),1000)
  }

  async function copyText() {
    try {
      await navigator.clipboard.writeText(result.text)
      setNotice('Texte copié.')
    } catch {
      setNotice('Copie indisponible. Sélectionnez le texte puis utilisez Ctrl+C.')
    }
  }

  async function analyzeDocument() {
    if (!file || loading || asking) return

    if (file.size > 20 * 1024 * 1024) {
      setError('Le fichier dépasse la taille maximale de 20 Mo.')
      return
    }

    setLoading(true)
    setError('')
    setResult(null)
    setMessages([])
    setActiveTab('analysis')

    const formData = new FormData()
    formData.append('file', file)
    formData.append('language', selectedAudio ? language : 'auto')

    try {
      const response = await fetch(`${API}/analyze`, {
        method: 'POST',
        body: formData
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          formatValue(data.error || data.detail || 'Erreur pendant l’analyse')
        )
      }

      setResult(data)
      requestAnimationFrame(() => results.current?.scrollIntoView({behavior:'smooth'}))

      if (AUDIO_FORMATS.test(data.filename || '')) {
        setActiveTab('text')
      }

    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }

  async function askQuestion(event) {
    event.preventDefault()

    if (!question.trim() || !result || asking || loading) return

    const currentQuestion = question.trim()

    setMessages(previous => [
      ...previous,
      { role: 'user', content: currentQuestion }
    ])

    setQuestion('')
    setAsking(true)
    setError('')

    try {
      const response = await fetch(`${API}/chat`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          document_id: result.document_id,
          language: reply,
          question: currentQuestion
        })
      })

      const data = await response.json()

      if (!response.ok) {
        throw new Error(
          formatValue(data.error || data.detail || 'Erreur du chatbot')
        )
      }

      setMessages(previous => [
        ...previous,
        {
          role: 'assistant',
          content: data.answer,
          sources: data.sources || []
        }
      ])

    } catch (err) {
      setError(err.message)
    } finally {
      setAsking(false)
    }
  }

  function downloadJSON() {
    if (!result) return

    const blob = new Blob(
      [JSON.stringify(result.analysis, null, 2)],
      { type: 'application/json' }
    )

    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')

    link.href = url
    link.download = 'smartdoc_analysis.json'
    link.click()

    URL.revokeObjectURL(url)
  }

  return (
    <div className="app">

      <aside className="sidebar">

        <div className="brand">
          <div className="brand-icon">S</div>

          <div>
            <h2>SmartDoc AI</h2>
            <span>Intelligent Document Assistant</span>
          </div>
        </div>

        <div className="nav-label">WORKSPACE</div>

        <button
          className={`nav-item ${activeTab === 'analysis' ? 'active' : ''}`}
          onClick={() => openTab('analysis')}
        >
          ▤ Analyse de documents
        </button>

        <button
          className={`nav-item ${activeTab === 'text' ? 'active' : ''}`}
          onClick={() => openTab('text')}
        >
          ≡ Texte et transcription
        </button>

        <button
          className={`nav-item ${activeTab === 'chat' ? 'active' : ''}`}
          onClick={() => openTab('chat')}
        >
          ◇ Assistant IA
        </button>

        <div className="sidebar-bottom">
          <p>Intelligence artificielle locale</p>
          <span>Qwen · LangChain · RAG · Whisper</span>
        </div>

      </aside>

      <main className="main-content">

        <header className="topbar">
          <span>Espace de travail / Documents</span>
          <span className="status">● IA locale</span>
        </header>

        <section className="welcome">

          <div className="eyebrow">
            ANALYSE MULTIMODALE
          </div>

          <h1>
            Comprenez vos documents
            <br />
            et vos enregistrements.
          </h1>

          <p>
            Importez un PDF, une image ou un fichier audio,
            extrayez les informations essentielles et
            interrogez son contenu grâce à l'IA.
          </p>

        </section>

        <section className="upload-card"
          style={drag ? {background:'#eef2ff',borderColor:'#4338ca'} : {}}
          onDragOver={e => {e.preventDefault(); if (!busy) setDrag(true)}}
          onDragLeave={() => setDrag(false)}
          onDrop={e => {e.preventDefault(); setDrag(false); selectFile(e.dataTransfer.files)}}>

          <div className="upload-icon">↑</div>

          <h2>Importer un document ou un audio</h2>

          <p>
            PDF, PNG, JPG, JPEG, WEBP
          </p>

          <p>
            MP3, WAV, M4A, OGG, WEBM — 20 Mo maximum
          </p>

          <p>Déposez votre fichier ici ou utilisez le bouton ci-dessous.</p>
          <button className="file-label" style={{border:0}} disabled={busy}
            onClick={() => picker.current.click()}>Choisir un fichier</button>
          <input hidden ref={picker} type="file" disabled={busy}
            accept=".pdf,.png,.jpg,.jpeg,.webp,.mp3,.wav,.m4a,.ogg,.webm"
            onChange={e => {selectFile(e.target.files); e.target.value = ''}} />
          {selectedAudio && <div style={{...tools, flexDirection:'column'}}>
            <Player file={file} player={player}/>
            <Language audio value={language} disabled={busy}
              change={v => {setLanguage(v); setResult(null); setMessages([]); setQuestion(''); setNotice('')}}/>
          </div>}

          {file && (
            <div className="selected-file">
              {selectedAudio ? '♫ ' : '▤ '}
              {file.name}
            </div>
          )}

          <button
            className="primary-button"
            disabled={!file || loading || asking}
            onClick={analyzeDocument}
          >
            {loading
              ? selectedAudio
                ? 'Transcription et analyse en cours...'
                : 'Analyse intelligente en cours...'
              : selectedAudio
                ? '✦ Transcrire et analyser'
                : '✦ Analyser le document'}
          </button>

          {loading && (
            <p className="loading-text">

              {selectedAudio
                ? 'Transcription Whisper, indexation et analyse IA...'
                : 'Extraction du texte, indexation et analyse IA...'}

              {' '}Veuillez patienter.

            </p>
          )}

        </section>

        {error && (
          <div className="error-message" role="alert">
            {error}
          </div>
        )}

        {result && (

          <section ref={results} className="results">

            <div className="result-header">

              <div>
                <h2>Résultats de l'analyse</h2>
                <p>{result.filename}</p>
              </div>

              <button
                className="secondary-button"
                onClick={downloadJSON}
              >
                ↓ Exporter JSON
              </button>

            </div>

            <div className="stats-grid">

              <div className="stat-card">

                <span>Type de document</span>

                <strong>
                  {isAudio
                    ? 'Audio'
                    : formatValue(result.analysis.type_document)}
                </strong>

              </div>

              <div className="stat-card">

                <span>Fragments indexés</span>

                <strong>{result.chunks}</strong>

              </div>

              <div className="stat-card">

                <span>Analyse</span>

                <strong>Terminée ✓</strong>

              </div>

            </div>

            <div className="tabs">

              <button
                className={activeTab === 'analysis' ? 'selected' : ''}
                onClick={() => openTab('analysis')}
              >
                Analyse intelligente
              </button>

              <button
                className={activeTab === 'text' ? 'selected' : ''}
                onClick={() => openTab('text')}
              >
                {isAudio ? 'Transcription audio' : 'Texte extrait'}
              </button>

              <button
                className={activeTab === 'chat' ? 'selected' : ''}
                onClick={() => openTab('chat')}
              >
                Assistant RAG
              </button>

            </div>

            {activeTab === 'analysis' && (

              <div className="analysis-grid">

                {Object.entries(result.analysis)
                  .filter(([,v]) => v != null && String(v).trim() && (!Array.isArray(v) || v.length))
                  .map(
                  ([key, value]) => (

                    <div className="info-card" key={key}>

                      <h3>
                        {({resume:'Résumé',titre:'Titre',type_document:'Type de document'})[key] || key.replaceAll('_', ' ')}
                      </h3>

                      <p dir="auto">
                        {formatValue(value)}
                      </p>

                    </div>

                  )
                )}

              </div>

            )}

            {activeTab === 'text' && (

              <div className="text-card">

                <h3>
                  {isAudio
                    ? 'Transcription audio — Whisper'
                    : 'Texte original extrait'}
                </h3>

                {isAudio && (
                  <p>
                    Langue utilisée — {result.language || 'auto'}. Réécoutez les noms, dates et montants avant de vous fier au résumé.
                  </p>
                )}

                <div style={tools}>
                  <button className="secondary-button" onClick={copyText}>Copier le texte</button>
                  <button className="secondary-button" onClick={downloadText}>Télécharger le TXT</button>
                  <span role="status">{notice}</span>
                </div>
                {isAudio && result.segments?.length > 0 && <details>
                  <summary>Réécouter par segment</summary>
                  {result.segments.map((seg,i) => <div key={i} style={tools}>
                    <button className="secondary-button" onClick={() => {
                      player.current.currentTime = seg.start
                      player.current.play().catch(() => setNotice('Utilisez le lecteur en haut de la page.'))
                    }}>▶ {seg.start} s</button>
                    <span dir="auto" style={{flex:1}}>{seg.text}</span>
                  </div>)}
                </details>}
                <pre
                  dir="auto"
                  style={{
                    whiteSpace: 'pre-wrap',
                    unicodeBidi: 'plaintext',
                    overflowWrap: 'anywhere'
                  }}
                >
                  {result.text}
                </pre>

              </div>

            )}

            {activeTab === 'chat' && (

              <div className="chat-card">

                <h3>Assistant intelligent RAG</h3>

                <Language value={reply} change={setReply} disabled={busy}/>
                <div style={tools}>
                  {suggestions.map(q => <button key={q} className="secondary-button"
                    disabled={busy} onClick={() => setQuestion(q)}>{q}</button>)}
                </div>
                <div className="chat-messages">

                  {messages.length === 0 && (

                    <p className="empty-chat">
                      {isAudio
                        ? 'Posez une question sur votre audio.'
                        : 'Posez une question sur votre document.'}
                    </p>

                  )}

                  {messages.map((message, index) => (

                    <div
                      key={index}
                      className={`message ${message.role}`}
                    >

                      <strong>
                        {message.role === 'user'
                          ? 'Vous'
                          : 'SmartDoc AI'}
                      </strong>

                      <p dir="auto">
                        {message.content}
                      </p>

                      {message.sources?.map((source, i) => (

                        <details className="source" key={i}>

                          <summary>

                            Extrait retrouvé — {source.source} —{' '}

                            {source.location ||
                              (source.type === 'audio'
                                ? `Segment ${source.page}`
                                : `Page ${source.page}`)}

                          </summary>

                          <p dir="auto">
                            {source.text}
                          </p>

                        </details>

                      ))}

                    </div>

                  ))}

                  {asking && (

                    <p className="loading-text">
                      L'assistant recherche la réponse...
                    </p>

                  )}

                </div>

                <form
                  className="chat-form"
                  onSubmit={askQuestion}
                >

                  <input
                    dir="auto"
                    value={question}
                    onChange={event =>
                      setQuestion(event.target.value)
                    }
                    placeholder="Posez votre question..."
                  />

                  <button
                    className="primary-button"
                    disabled={asking || !question.trim()}
                  >
                    Envoyer →
                  </button>

                </form>

              </div>

            )}

          </section>

        )}

        <footer>
          SmartDoc AI — Projet Intelligence Artificielle Avancée
          · ENSTAB
        </footer>

      </main>

    </div>
  )
}

export default App
