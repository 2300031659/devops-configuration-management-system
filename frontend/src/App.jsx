import { useState, useEffect } from 'react'
import { getEnvironments, getHealth } from './services/api'
import {
  getConfiguration,
  updateConfiguration,
  validateConfiguration,
  getConfigurationVersions,
  getConfigurationVersion,
  rollbackConfiguration
} from './services/configurationApi'

import {
  LayoutDashboard,
  Settings,
  Server,
  FileCode,
  History,
  Activity,
  GitBranch,
  ShieldCheck,
  Bell,
  Search,
  CircleCheck,
  Clock,
  AlertTriangle,
  Menu
} from 'lucide-react'

import './App.css'

function App() {
  const [activePage, setActivePage] = useState('Dashboard')
  const [environments, setEnvironments] = useState([])
  const [apiStatus, setApiStatus] = useState('Checking...')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  const [selectedEnvironment, setSelectedEnvironment] = useState('development')
  const [configuration, setConfiguration] = useState(null)
  const [configLoading, setConfigLoading] = useState(false)
  const [configError, setConfigError] = useState('')

  const [saving, setSaving] = useState(false)
  const [validating, setValidating] = useState(false)
  const [successMessage, setSuccessMessage] = useState('')
  const [validationErrors, setValidationErrors] = useState([])
  const [validationStatus, setValidationStatus] = useState(null)

  // Version history state
  const [versions, setVersions] = useState([])
  const [versionsLoading, setVersionsLoading] = useState(false)
  const [versionsError, setVersionsError] = useState('')
  const [selectedVersion, setSelectedVersion] = useState(null)
  const [versionDetails, setVersionDetails] = useState(null)
  const [versionDetailsLoading, setVersionDetailsLoading] = useState(false)
  const [rollingBack, setRollingBack] = useState(false)
  const [historyMessage, setHistoryMessage] = useState('')

  const menuItems = [
    { name: 'Dashboard', icon: LayoutDashboard },
    { name: 'Environments', icon: Server },
    { name: 'Configurations', icon: FileCode },
    { name: 'Validation', icon: ShieldCheck },
    { name: 'Version History', icon: History },
    { name: 'CI/CD Pipeline', icon: GitBranch },
    { name: 'Monitoring', icon: Activity },
    { name: 'Settings', icon: Settings }
  ]

  // Load backend health and environment information.
  useEffect(() => {
    const loadData = async () => {
      try {
        const health = await getHealth()
        setApiStatus(health.status)

        const data = await getEnvironments()
        setEnvironments(data)
        setError('')
      } catch (err) {
        console.error(err)
        setApiStatus('Disconnected')
        setError('Unable to connect to backend. Check whether FastAPI is running.')
      } finally {
        setLoading(false)
      }
    }

    loadData()
  }, [])

  // Load the selected environment's YAML configuration.
  useEffect(() => {
    if (activePage !== 'Configurations') return

    let cancelled = false

    const loadConfiguration = async () => {
      setConfigLoading(true)
      setConfigError('')
      setConfiguration(null)
      setSuccessMessage('')
      setValidationErrors([])
      setValidationStatus(null)

      try {
        const data = await getConfiguration(selectedEnvironment)
        if (!cancelled) setConfiguration(data)
      } catch (err) {
        console.error(err)
        if (!cancelled) {
          setConfigError(
            err.response?.data?.detail || 'Unable to load configuration.'
          )
        }
      } finally {
        if (!cancelled) setConfigLoading(false)
      }
    }

    loadConfiguration()

    return () => {
      cancelled = true
    }
  }, [activePage, selectedEnvironment])

  // Load saved versions when the Version History page is opened.
  useEffect(() => {
    if (activePage !== 'Version History') return

    let cancelled = false
    const loadVersions = async () => {
      setVersionsLoading(true)
      setVersionsError('')
      setHistoryMessage('')
      setSelectedVersion(null)
      setVersionDetails(null)

      try {
        const data = await getConfigurationVersions(selectedEnvironment)
        if (!cancelled) setVersions(Array.isArray(data) ? data : [])
      } catch (err) {
        console.error(err)
        if (!cancelled) {
          setVersionsError(err.response?.data?.detail || 'Unable to load version history.')
        }
      } finally {
        if (!cancelled) setVersionsLoading(false)
      }
    }

    loadVersions()
    return () => { cancelled = true }
  }, [activePage, selectedEnvironment])

  const handleViewVersion = async version => {
    setSelectedVersion(version)
    setVersionDetails(null)
    setVersionDetailsLoading(true)
    setVersionsError('')

    try {
      const data = await getConfigurationVersion(selectedEnvironment, version)
      setVersionDetails(data)
    } catch (err) {
      console.error(err)
      setVersionsError(err.response?.data?.detail || 'Unable to load this version.')
    } finally {
      setVersionDetailsLoading(false)
    }
  }

  const handleRollback = async version => {
    const confirmed = window.confirm(
      `Are you sure you want to roll back ${selectedEnvironment} to Version ${version}?`
    )
    if (!confirmed) return

    setRollingBack(true)
    setVersionsError('')
    setHistoryMessage('')

    try {
      const result = await rollbackConfiguration(selectedEnvironment, version)
      setHistoryMessage(result.message || `Rolled back to Version ${version}.`)
      const updatedVersions = await getConfigurationVersions(selectedEnvironment)
      setVersions(Array.isArray(updatedVersions) ? updatedVersions : [])
      setSelectedVersion(null)
      setVersionDetails(null)
      setEnvironments(await getEnvironments())
    } catch (err) {
      console.error(err)
      const detail = err.response?.data?.detail
      setVersionsError(typeof detail === 'string' ? detail : 'Rollback failed.')
    } finally {
      setRollingBack(false)
    }
  }

  // Update one value in a configuration section.
  const handleConfigChange = (section, key, value) => {
    setConfiguration(previous => ({
      ...previous,
      [section]: {
        ...previous[section],
        [key]: value
      }
    }))

    setSuccessMessage('')
    setValidationStatus(null)
    setValidationErrors([])
  }

  // Validate the current editor draft before saving.
  const handleValidate = async () => {
    if (!configuration) return

    setValidating(true)
    setSuccessMessage('')
    setValidationErrors([])
    setValidationStatus(null)

    try {
      const result = await validateConfiguration(
        selectedEnvironment,
        configuration
      )

      setValidationStatus(result.valid)
      setValidationErrors(result.errors || [])

      if (result.valid) {
        setSuccessMessage('Configuration validation successful. You can now save it.')
      }
    } catch (err) {
      console.error(err)
      setValidationStatus(false)

      const detail = err.response?.data?.detail
      setValidationErrors(
        Array.isArray(detail)
          ? detail.map(item => item.msg || JSON.stringify(item))
          : [typeof detail === 'string' ? detail : 'Unable to validate configuration.']
      )
    } finally {
      setValidating(false)
    }
  }

  // Save the current editor draft to the environment YAML file.
  const handleSave = async () => {
    if (!configuration) return

    setSaving(true)
    setSuccessMessage('')
    setValidationErrors([])

    try {
      const result = await updateConfiguration(
        selectedEnvironment,
        configuration
      )

      const updatedConfig = await getConfiguration(selectedEnvironment)
      setConfiguration(updatedConfig)

      const updatedEnvironments = await getEnvironments()
      setEnvironments(updatedEnvironments)

      setValidationStatus(null)
      setSuccessMessage(result.message || 'Configuration saved successfully.')
    } catch (err) {
      console.error(err)

      const detail = err.response?.data?.detail
      setValidationErrors([
        typeof detail === 'string' ? detail : 'Unable to save configuration.'
      ])
    } finally {
      setSaving(false)
    }
  }

  const totalEnvironments = environments.length

  const activeEnvironments = environments.filter(
    env => env.status === 'Active'
  ).length

  const pendingDeployments = environments.filter(
    env => env.status === 'Pending'
  ).length

  // Render editable controls for each YAML section.
  const renderConfiguration = data => {
    if (!data || typeof data !== 'object') return null

    return Object.entries(data).map(([section, values]) => (
      <section className="panel config-editor-panel" key={section}>
        <h3
          style={{
            marginBottom: '18px',
            textTransform: 'capitalize'
          }}
        >
          {section.replaceAll('_', ' ')}
        </h3>

        {values && typeof values === 'object' && !Array.isArray(values) ? (
          Object.entries(values).map(([key, value]) => (
            <div className="config-field" key={key}>
              <label htmlFor={`${section}-${key}`}>
                {key.replaceAll('_', ' ')}
              </label>

              {typeof value === 'boolean' ? (
                <input
                  id={`${section}-${key}`}
                  type="checkbox"
                  checked={value}
                  onChange={event =>
                    handleConfigChange(section, key, event.target.checked)
                  }
                />
              ) : (
                <input
                  id={`${section}-${key}`}
                  type={typeof value === 'number' ? 'number' : 'text'}
                  value={value ?? ''}
                  onChange={event =>
                    handleConfigChange(
                      section,
                      key,
                      typeof value === 'number'
                        ? (event.target.value === '' ? '' : Number(event.target.value))
                        : event.target.value
                    )
                  }
                />
              )}
            </div>
          ))
        ) : (
          <p>{String(values)}</p>
        )}
      </section>
    ))
  }

  const openConfiguration = environment => {
    setSelectedEnvironment(environment.toLowerCase())
    setActivePage('Configurations')
  }

  return (
    <div className="dashboard">
      {/* SIDEBAR */}
      <aside className="sidebar">
        <div className="brand">
          <div className="brand-icon">D</div>
          <div>
            <h2>DevOps Manager</h2>
            <span>Configuration System</span>
          </div>
        </div>

        <p className="menu-title">MAIN MENU</p>

        <nav>
          {menuItems.map(item => {
            const Icon = item.icon

            return (
              <button
                key={item.name}
                className={`nav-item ${activePage === item.name ? 'active' : ''}`}
                onClick={() => setActivePage(item.name)}
              >
                <Icon size={19} />
                <span>{item.name}</span>
              </button>
            )
          })}
        </nav>

        <div className="sidebar-footer">
          <div className="user-avatar">CK</div>
          <div>
            <strong>Project Admin</strong>
            <small>Administrator</small>
          </div>
        </div>
      </aside>

      {/* MAIN CONTENT */}
      <main className="main-content">
        <header className="topbar">
          <div className="mobile-brand">
            <Menu size={22} />
            <strong>DevOps Manager</strong>
          </div>

          <div className="breadcrumb">
            Project / <strong>{activePage}</strong>
          </div>

          <div className="top-actions">
            <button className="search-button" aria-label="Search">
              <Search size={18} />
            </button>

            <button className="notification-button" aria-label="Notifications">
              <Bell size={19} />
            </button>

            <div className="profile-avatar">CK</div>
          </div>
        </header>

        <div className="content">
          {/* PAGE HEADING */}
          <div className="welcome-section">
            <div>
              <h1>{activePage}</h1>
              <p>Welcome to your DevOps Configuration Management System.</p>
            </div>

            <span className="system-status">
              <span className="status-dot"></span>
              {apiStatus === 'healthy' ? 'Backend Connected' : apiStatus}
            </span>
          </div>

          {error && (
            <div className="error-message">
              <AlertTriangle size={18} />
              {error}
            </div>
          )}

          {/* DASHBOARD PAGE */}
          {activePage === 'Dashboard' && (
            <>
              <section className="stats-grid">
                <div className="stat-card">
                  <div className="stat-icon blue"><Server /></div>
                  <p>Total Environments</p>
                  <h2>{loading ? '...' : totalEnvironments}</h2>
                  <small>Development, Testing, Production</small>
                </div>

                <div className="stat-card">
                  <div className="stat-icon purple"><FileCode /></div>
                  <p>Configurations</p>
                  <h2>{loading ? '...' : totalEnvironments}</h2>
                  <small>Environment configuration files</small>
                </div>

                <div className="stat-card">
                  <div className="stat-icon green"><CircleCheck /></div>
                  <p>Active Environments</p>
                  <h2>{loading ? '...' : activeEnvironments}</h2>
                  <small>Currently marked active</small>
                </div>

                <div className="stat-card">
                  <div className="stat-icon orange"><Clock /></div>
                  <p>Pending Deployments</p>
                  <h2>{loading ? '...' : pendingDeployments}</h2>
                  <small>Awaiting deployment</small>
                </div>
              </section>

              <section className="panel">
                <div className="section-heading">
                  <div>
                    <h2>Environment Overview</h2>
                    <p>Manage your application environments</p>
                  </div>

                  <button
                    className="view-button"
                    onClick={() => setActivePage('Environments')}
                  >
                    View All
                  </button>
                </div>

                {loading ? (
                  <p>Loading environments...</p>
                ) : (
                  <div className="environment-grid">
                    {environments.map(env => (
                      <div className="environment-card" key={env.name}>
                        <div className="env-header">
                          <Server size={22} />
                          <span className={`badge ${env.status === 'Active' ? 'green' : 'orange'}`}>
                            {env.status}
                          </span>
                        </div>

                        <h3>{env.name}</h3>
                        <p>Server: {env.host}</p>
                        <p>Port: {env.port}</p>

                        <button
                          className="manage-button"
                          onClick={() => openConfiguration(env.name)}
                        >
                          Manage Configuration
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              <section className="bottom-grid">
                <div className="panel">
                  <h2>Recent Activity</h2>
                  <p>Latest system activities</p>

                  <div className="activity-item">
                    <CircleCheck className="activity-green" />
                    <div>
                      <strong>Backend connection</strong>
                      <p>Backend connection status: {apiStatus}</p>
                    </div>
                  </div>

                  <div className="activity-item">
                    <AlertTriangle className="activity-orange" />
                    <div>
                      <strong>Pending deployments</strong>
                      <p>{pendingDeployments} environment(s) awaiting deployment</p>
                    </div>
                  </div>

                  <div className="activity-item">
                    <FileCode className="activity-blue" />
                    <div>
                      <strong>Configuration files</strong>
                      <p>{totalEnvironments} environments retrieved from API</p>
                    </div>
                  </div>
                </div>

                <div className="panel">
                  <h2>System Information</h2>
                  <p>Project technology stack</p>

                  <div className="technology-list">
                    <div><span>Frontend</span><strong>React.js</strong></div>
                    <div><span>Backend</span><strong>FastAPI</strong></div>
                    <div><span>Configuration</span><strong>YAML</strong></div>
                    <div><span>Version Control</span><strong>Git</strong></div>
                    <div><span>Containerization</span><strong>Docker</strong></div>
                  </div>
                </div>
              </section>
            </>
          )}

          {/* ENVIRONMENTS PAGE */}
          {activePage === 'Environments' && (
            <section className="panel">
              <h2>All Environments</h2>
              <p>Environment details retrieved from FastAPI.</p>

              {loading ? (
                <p>Loading environments...</p>
              ) : (
                <div className="environment-grid">
                  {environments.map(env => (
                    <div className="environment-card" key={env.name}>
                      <Server size={25} />
                      <h3>{env.name}</h3>
                      <p>Status: {env.status}</p>
                      <p>Host: {env.host}</p>
                      <p>Port: {env.port}</p>

                      <button
                        className="manage-button"
                        onClick={() => openConfiguration(env.name)}
                      >
                        Manage Configuration
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* CONFIGURATIONS PAGE */}
          {activePage === 'Configurations' && (
            <>
              <section className="panel">
                <div className="section-heading">
                  <div>
                    <h2>Configuration Management</h2>
                    <p>Edit, validate and save environment configurations.</p>
                  </div>
                </div>

                <div className="environment-tabs">
                  {['development', 'testing', 'production'].map(env => (
                    <button
                      key={env}
                      className={`view-button ${selectedEnvironment === env ? 'selected-environment' : ''}`}
                      onClick={() => setSelectedEnvironment(env)}
                    >
                      {env.charAt(0).toUpperCase() + env.slice(1)}
                    </button>
                  ))}
                </div>
              </section>

              {configLoading && (
                <section className="panel">
                  <p>Loading configuration...</p>
                </section>
              )}

              {configError && (
                <section className="panel error-message">
                  {configError}
                </section>
              )}

              {configuration && !configLoading && (
                <>
                  <section className="panel">
                    <h2>
                      {selectedEnvironment.charAt(0).toUpperCase() +
                        selectedEnvironment.slice(1)} Configuration
                    </h2>
                    <p>
                      Edit the values below. Validate your changes before saving.
                    </p>
                  </section>

                  {renderConfiguration(configuration)}

                  {successMessage && (
                    <div className="success-message" role="status">
                      <CircleCheck size={18} />
                      <span>{successMessage}</span>
                    </div>
                  )}

                  {validationStatus === false && validationErrors.length > 0 && (
                    <section className="panel validation-error-panel">
                      <h3>Validation or Save Errors</h3>
                      <ul>
                        {validationErrors.map((item, index) => (
                          <li key={index}>{String(item)}</li>
                        ))}
                      </ul>
                    </section>
                  )}

                  {validationStatus === true && (
                    <div className="validation-passed">
                      <CircleCheck size={18} />
                      Configuration is valid.
                    </div>
                  )}

                  <section className="panel config-actions">
                    <button
                      className="view-button"
                      onClick={handleValidate}
                      disabled={validating || saving}
                    >
                      {validating ? 'Validating...' : 'Validate Configuration'}
                    </button>

                    <button
                      className="manage-button"
                      onClick={handleSave}
                      disabled={saving || validating}
                    >
                      {saving ? 'Saving...' : 'Save Configuration'}
                    </button>
                  </section>
                </>
              )}
            </>
          )}

          {/* VERSION HISTORY PAGE */}
          {activePage === 'Version History' && (
            <>
              <section className="panel">
                <div className="section-heading">
                  <div>
                    <h2>Configuration Version History</h2>
                    <p>Review saved snapshots and restore an earlier configuration.</p>
                  </div>
                </div>
                <div className="environment-tabs">
                  {['development', 'testing', 'production'].map(env => (
                    <button
                      key={env}
                      className={`view-button ${selectedEnvironment === env ? 'selected-environment' : ''}`}
                      onClick={() => setSelectedEnvironment(env)}
                    >
                      {env.charAt(0).toUpperCase() + env.slice(1)}
                    </button>
                  ))}
                </div>
              </section>

              {historyMessage && (
                <div className="success-message" role="status">
                  <CircleCheck size={18} /><span>{historyMessage}</span>
                </div>
              )}

              {versionsError && (
                <div className="error-message" role="alert">
                  <AlertTriangle size={18} /><span>{String(versionsError)}</span>
                </div>
              )}

              <section className="panel">
                <div className="section-heading">
                  <div>
                    <h2>{selectedEnvironment.charAt(0).toUpperCase() + selectedEnvironment.slice(1)} Versions</h2>
                    <p>Every saved update or rollback is recorded as a version.</p>
                  </div>
                  <button className="view-button" onClick={() => setActivePage('Configurations')}>
                    Open Configuration Editor
                  </button>
                </div>

                {versionsLoading ? (
                  <p>Loading version history...</p>
                ) : versions.length === 0 ? (
                  <p>No versions were returned for this environment.</p>
                ) : (
                  <div className="version-list">
                    {versions.map(item => (
                      <div className="version-row" key={item.version}>
                        <div className="version-main">
                          <div className="version-number">V{item.version}</div>
                          <div>
                            <strong>{item.note || 'Configuration snapshot'}</strong>
                            <p>{item.created_at ? new Date(item.created_at).toLocaleString() : 'Date not available'}</p>
                          </div>
                        </div>
                        <div className="version-actions">
                          <button
                            className="view-button"
                            onClick={() => handleViewVersion(item.version)}
                            disabled={versionDetailsLoading || rollingBack}
                          >View</button>
                          <button
                            className="manage-button"
                            onClick={() => handleRollback(item.version)}
                            disabled={rollingBack || versionsLoading}
                          >{rollingBack ? 'Rolling back...' : `Rollback to V${item.version}`}</button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </section>

              {versionDetailsLoading && (
                <section className="panel"><p>Loading Version {selectedVersion} details...</p></section>
              )}

              {versionDetails && !versionDetailsLoading && (
                <section className="panel">
                  <div className="section-heading">
                    <div>
                      <h2>Version {selectedVersion} Details</h2>
                      <p>Saved configuration snapshot.</p>
                    </div>
                    <button className="view-button" onClick={() => {
                      setSelectedVersion(null)
                      setVersionDetails(null)
                    }}>Close Details</button>
                  </div>
                  <pre className="version-json">
                    {JSON.stringify(
                      versionDetails.config || versionDetails.configuration || versionDetails,
                      null,
                      2
                    )}
                  </pre>
                </section>
              )}
            </>
          )}

          {/* OTHER PAGES */}
          {![
            'Dashboard',
            'Environments',
            'Configurations',
            'Version History'
          ].includes(activePage) && (
            <section className="panel">
              <h2>{activePage}</h2>
              <p>This module will be implemented in the next development step.</p>
            </section>
          )}

          <footer>
            DevOps-Based Configuration Management System © 2026
          </footer>
        </div>
      </main>
    </div>
  )
}

export default App
