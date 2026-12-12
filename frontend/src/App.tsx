import { useEffect, useState, type DragEvent } from 'react'
import {
  Activity,
  ArrowRight,
  CheckCircle2,
  CircleAlert,
  Image as ImageIcon,
  LayoutDashboard,
  LoaderCircle,
  Server,
  ShieldCheck,
  Trash2,
  Upload,
} from 'lucide-react'
import './App.css'

const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? 'http://127.0.0.1:8000'
const acceptedImageTypes = ['image/jpeg', 'image/png', 'image/webp']
const maxImageSize = 10 * 1024 * 1024

type View = 'overview' | 'inspection'
type ApiStatus = 'checking' | 'online' | 'offline'
type VisionResult = {
  detections: Array<{
    class_name: string
    confidence: number
    box: [number, number, number, number]
  }>
  model_version: string
}

function App() {
  const [activeView, setActiveView] = useState<View>('overview')
  const [apiStatus, setApiStatus] = useState<ApiStatus>('checking')
  const [imageFile, setImageFile] = useState<File | null>(null)
  const [previewUrl, setPreviewUrl] = useState('')
  const [imageDimensions, setImageDimensions] = useState<{ width: number; height: number } | null>(null)
  const [visionResult, setVisionResult] = useState<VisionResult | null>(null)
  const [analyzing, setAnalyzing] = useState(false)
  const [visionError, setVisionError] = useState('')

  useEffect(() => {
    let active = true
    fetch(`${apiBaseUrl}/api/health`)
      .then((response) => {
        if (!response.ok) throw new Error('Backend health check failed')
        return response.json()
      })
      .then(() => {
        if (active) setApiStatus('online')
      })
      .catch(() => {
        if (active) setApiStatus('offline')
      })
    return () => {
      active = false
    }
  }, [])

  useEffect(() => {
    if (!previewUrl) return
    return () => URL.revokeObjectURL(previewUrl)
  }, [previewUrl])

  const selectImage = (file?: File) => {
    if (!file) return
    if (!acceptedImageTypes.includes(file.type)) {
      setVisionError('Choose a JPEG, PNG, or WebP image.')
      return
    }
    if (file.size > maxImageSize) {
      setVisionError('Image must be 10 MB or smaller.')
      return
    }
    setImageFile(file)
    setPreviewUrl(URL.createObjectURL(file))
    setImageDimensions(null)
    setVisionResult(null)
    setVisionError('')
  }

  const clearImage = () => {
    setImageFile(null)
    setPreviewUrl('')
    setImageDimensions(null)
    setVisionResult(null)
    setVisionError('')
  }

  const analyzeImage = async () => {
    if (!imageFile || analyzing) return
    setAnalyzing(true)
    setVisionResult(null)
    setVisionError('')
    const formData = new FormData()
    formData.append('file', imageFile)
    try {
      const response = await fetch(`${apiBaseUrl}/api/vision/analyze`, {
        method: 'POST',
        body: formData,
      })
      if (!response.ok) {
        const body = await response.json().catch(() => null)
        throw new Error(body?.detail ?? `Image analysis failed (${response.status}).`)
      }
      setVisionResult(await response.json() as VisionResult)
    } catch (error) {
      setVisionError(error instanceof Error ? error.message : 'Image analysis failed.')
    } finally {
      setAnalyzing(false)
    }
  }

  const handleDrop = (event: DragEvent<HTMLLabelElement>) => {
    event.preventDefault()
    selectImage(event.dataTransfer.files.item(0) ?? undefined)
  }

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <button className="brand" onClick={() => setActiveView('overview')}>
          <span className="brand-mark"><ShieldCheck size={21} /></span>
          <span><strong>RackSight</strong><small>Data Center AI</small></span>
        </button>

        <nav className="nav" aria-label="Main navigation">
          <button
            className={activeView === 'overview' ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveView('overview')}
          >
            <LayoutDashboard size={18} />
            <span>Overview</span>
          </button>
          <button
            className={activeView === 'inspection' ? 'nav-item active' : 'nav-item'}
            onClick={() => setActiveView('inspection')}
          >
            <Activity size={18} />
            <span>Visual Inspection</span>
          </button>
        </nav>

        <div className={`system-status ${apiStatus}`}>
          {apiStatus === 'online' ? <CheckCircle2 size={16} /> : <CircleAlert size={16} />}
          <span>
            <strong>{apiStatus === 'checking' ? 'Checking API' : apiStatus === 'online' ? 'API connected' : 'API offline'}</strong>
            <small>{apiStatus === 'online' ? 'Ready for image analysis' : 'Image analysis unavailable'}</small>
          </span>
        </div>
      </aside>

      <main className="main">
        <header className="topbar">
          <div>
            <p className="eyebrow">RACKSIGHT · DATA-CENTER INTELLIGENCE</p>
            <h1>{activeView === 'overview' ? 'Monitoring Overview' : 'Visual Inspection'}</h1>
          </div>
          <div className={`connection-pill ${apiStatus}`}>
            <span />
            {apiStatus === 'checking' ? 'Checking connection' : apiStatus === 'online' ? 'Backend connected' : 'Backend offline'}
          </div>
        </header>

        {activeView === 'overview' ? (
          <section className="overview-page">
            <div className="welcome-panel">
              <div>
                <p className="eyebrow">MONITORING WORKSPACE</p>
                <h2>Infrastructure insights, grounded in your data.</h2>
                <p>Review the trained temperature forecast or detect components in a data-center image.</p>
                <button className="primary-button" onClick={() => setActiveView('inspection')}>
                  Open visual inspection <ArrowRight size={16} />
                </button>
              </div>
              <div className="welcome-art"><Server size={64} strokeWidth={1.2} /><Activity size={25} /></div>
            </div>

            <div className="overview-cards">
              <article className="info-card">
                <div className="info-card-icon telemetry"><Activity size={19} /></div>
                <p className="eyebrow">TELEMETRY MODEL</p>
                <h3>Temperature forecast</h3>
                <div className="model-metric"><strong>0.564°C</strong><span>test MAE · persistence baseline 0.590°C</span></div>
                <small className="scope-note">Aggregate site forecast—not a server-failure diagnosis.</small>
              </article>

              <article className="info-card">
                <div className="info-card-icon vision"><ImageIcon size={19} /></div>
                <p className="eyebrow">IMAGE ANALYSIS</p>
                <h3>Component detection</h3>
                <p>Upload a data-center image to locate the server and infrastructure components represented in the training dataset.</p>
                <button className="secondary-button" onClick={() => setActiveView('inspection')}>
                  Open component detection <ArrowRight size={15} />
                </button>
                
              </article>
            </div>
          </section>
        ) : (
          <section className="vision-page">
            <article className="card upload-card">
              <div className="card-header">
                <div><p className="eyebrow">COMPUTER VISION</p><h2>Data-center Component Detection</h2></div>
              </div>
              <label
                className={previewUrl ? 'upload-zone with-preview' : 'upload-zone'}
                onDragOver={(event) => event.preventDefault()}
                onDrop={handleDrop}
              >
                <input
                  type="file"
                  accept={acceptedImageTypes.join(',')}
                  onChange={(event) => {
                    selectImage(event.currentTarget.files?.[0])
                    event.currentTarget.value = ''
                  }}
                  aria-label="Choose data-center image"
                />
                {previewUrl ? (
                  <span className="image-preview-stage">
                    <img
                      src={previewUrl}
                      alt={`Preview of ${imageFile?.name ?? 'selected data-center image'}`}
                      onLoad={(event) => setImageDimensions({
                        width: event.currentTarget.naturalWidth,
                        height: event.currentTarget.naturalHeight,
                      })}
                    />
                    {visionResult && imageDimensions && (
                      <svg
                        className="detection-overlay"
                        width={imageDimensions.width}
                        height={imageDimensions.height}
                        viewBox={`0 0 ${imageDimensions.width} ${imageDimensions.height}`}
                        role="img"
                        aria-label="Detected components marked on the image"
                      >
                        {visionResult.detections.map((detection, index) => {
                          const [x1, y1, x2, y2] = detection.box
                          const marker = String(index + 1)
                          return (
                            <g className="detection-mark" key={`${detection.class_name}-${index}`}>
                              <rect
                                className="detection-box"
                                x={x1}
                                y={y1}
                                width={Math.max(0, x2 - x1)}
                                height={Math.max(0, y2 - y1)}
                              />
                              <rect
                                className="detection-label-bg"
                                x={x1}
                                y={Math.max(0, y1 - 22)}
                                width={24}
                                height={22}
                              />
                              <text className="detection-label" x={x1 + 8} y={Math.max(15, y1 - 7)}>
                                {marker}
                              </text>
                            </g>
                          )
                        })}
                      </svg>
                    )}
                  </span>
                ) : (
                  <span className="upload-empty">
                    <span className="upload-icon"><Upload size={22} /></span>
                    <strong>Drop a data-center image here or click to browse</strong>
                    <small>JPEG, PNG or WebP · Up to 10 MB</small>
                  </span>
                )}
              </label>
              {imageFile && <p className="file-name">{imageFile.name}</p>}
              <div className="upload-actions">
                {imageFile && (
                  <button className="secondary-button" onClick={clearImage}>
                    <Trash2 size={15} /> Clear image
                  </button>
                )}
                <button
                  className="primary-button"
                  disabled={!imageFile || analyzing}
                  onClick={analyzeImage}
                >
                  {analyzing ? <LoaderCircle className="spinner" size={16} /> : <Activity size={16} />}
                  {analyzing ? 'Analyzing...' : 'Detect components'}
                </button>
              </div>
            </article>

            <article className="card result-card">
              <div className="card-header">
                <div><p className="eyebrow">DETECTION RESULT</p><h2>Detected Components</h2></div>
              </div>
              {visionError ? (
                <div className="vision-placeholder vision-error" role="alert">
                  <CircleAlert size={30} />
                  <strong>Detection unavailable</strong>
                  <span>{visionError}</span>
                </div>
              ) : visionResult ? (
                <div className="vision-result" aria-live="polite">
                  <p className="model-warning">
                    Experimental model; verify each box. False detections are possible.
                  </p>
                  <strong className="detection-count">
                    {visionResult.detections.length} component{visionResult.detections.length === 1 ? '' : 's'} found
                  </strong>
                  {visionResult.detections.length > 0 ? (
                    <ul className="detection-list">
                      {visionResult.detections.map((detection, index) => (
                        <li key={`${detection.class_name}-${index}`}>
                          <span className="detection-index">{index + 1}</span>
                          <span>{detection.class_name}</span>
                          <strong>{Math.round(detection.confidence * 100)}%</strong>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <span className="no-detections">
                      No components were detected confidently. Try a clear, close-up data-center image.
                    </span>
                  )}
                 
                </div>
              ) : (
                <div className="vision-placeholder">
                  <ImageIcon size={30} />
                  <strong>No image analyzed</strong>
                  <span>Choose a data-center image, then select Detect components.</span>
                </div>
              )}
            </article>
          </section>
        )}
      </main>
    </div>
  )
}

export default App
