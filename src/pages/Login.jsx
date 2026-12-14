import { useState } from 'react'
import { Link, useNavigate, Navigate, useLocation } from 'react-router-dom'
import { useAuth } from '../context/AuthContext'
import { FiMail, FiLock } from 'react-icons/fi'
import Input from '../components/ui/Input'
import Button from '../components/ui/Button'
import { useToast } from '../components/ui/Toast'
import { sendPasswordResetEmail } from 'firebase/auth'
import { auth } from '../firebase/config'
import './Auth.css'

const Login = () => {
  const [formData, setFormData] = useState({
    email: '',
    password: ''
  })
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  // Password recovery: Firebase Auth emails a reset link to the address.
  const [resetMode, setResetMode] = useState(false)
  const [resetSent, setResetSent] = useState(false)
  const { login, currentUser, userProfile } = useAuth()
  const navigate = useNavigate()
  const location = useLocation()
  const toast = useToast()

  // Where the user was trying to go before being asked to log in. Organizers
  // never return to a user-only destination; they always land on their dashboard.
  const from = location.state?.from?.pathname

  if (currentUser) {
    const dest = userProfile?.role === 'organizer' ? '/organizer/dashboard' : (from || '/events')
    return <Navigate to={dest} replace />
  }

  const handleChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)

    try {
      const user = await login(formData.email, formData.password)
      toast.success('¡Bienvenido de vuelta!')
      navigate(user.role === 'organizer' ? '/organizer/dashboard' : (from || '/events'))
    } catch (error) {
      setError('Correo o contraseña incorrectos. Intenta de nuevo.')
      console.error(error)
    } finally {
      setLoading(false)
    }
  }

  const handleReset = async (e) => {
    e.preventDefault()
    setError('')
    setLoading(true)
    try {
      auth.languageCode = 'es'
      await sendPasswordResetEmail(auth, formData.email.trim())
      setResetSent(true)
    } catch (err) {
      // Same answer whether or not the account exists, so the form can't be
      // used to find out which emails are registered.
      if (err.code === 'auth/invalid-email') setError('Ese correo no es válido.')
      else if (err.code === 'auth/too-many-requests') setError('Demasiados intentos. Espera unos minutos.')
      else if (err.code === 'auth/network-request-failed') setError('Sin conexión. Revisa tu internet e intenta de nuevo.')
      else setResetSent(true)
    } finally {
      setLoading(false)
    }
  }
  const toggleReset = (on) => { setResetMode(on); setResetSent(false); setError('') }
  if (resetMode) {
    return (
      <div className="auth-page">
        <div className="auth-bg"></div>
        <div className="container">
          <div className="auth-container">
            <div className="auth-card">
              <div className="auth-header">
                <h1 className="auth-title">
                  Recupera tu <span className="text-gradient">contraseña</span>
                </h1>
                <p className="auth-subtitle">Te enviaremos un enlace para crear una contraseña nueva</p>
              </div>
              {error && <div className="error-alert">{error}</div>}
              {resetSent ? (
                <div className="auth-form">
                  <p style={{ color: 'rgba(255,255,255,0.75)', lineHeight: 1.5 }}>
                    Si existe una cuenta con <strong style={{ color: '#fff' }}>{formData.email.trim()}</strong>, te enviamos un correo con el enlace para restablecer tu contraseña. Revisa también la carpeta de spam.
                  </p>
                  <Button type="button" fullWidth size="lg" onClick={() => toggleReset(false)}>Volver a iniciar sesión</Button>
                </div>
              ) : (
                <form onSubmit={handleReset} className="auth-form">
                  <Input label="Correo Electrónico" type="email" name="email"
                    value={formData.email}
                    onChange={handleChange}
                    placeholder="your@email.com"
                    icon={<FiMail />}
                    required
                  />
                  <Button type="submit" fullWidth size="lg" disabled={loading}>
                    {loading ? 'Enviando...' : 'Enviar enlace'}
                  </Button>
                </form>
              )}
              <div className="auth-footer">
                <button type="button" className="auth-link" onClick={() => toggleReset(false)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit' }}>
                  ← Volver a iniciar sesión
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>
    )
  }
  return (
    <div className="auth-page">
      <div className="auth-bg"></div>
      <div className="container">
        <div className="auth-container">
          <div className="auth-card">
            <div className="auth-header">
              <h1 className="auth-title">
                Bienvenido <span className="text-gradient">de Vuelta</span>
              </h1>
              <p className="auth-subtitle">Inicia sesión para acceder a tu cuenta</p>
            </div>

            {error && (
              <div className="error-alert">
                {error}
              </div>
            )}

            <form onSubmit={handleSubmit} className="auth-form">
              <Input label="Correo Electrónico" type="email" name="email"
                value={formData.email}
                onChange={handleChange}
                placeholder="your@email.com"
                icon={<FiMail />}
                required
              />

              <Input label="Contraseña" type="password" name="password"
                value={formData.password}
                onChange={handleChange}
                placeholder="••••••••"
                icon={<FiLock />}
                required
              />
              <div style={{ textAlign: 'right', marginTop: '-0.5rem' }}>
                <button type="button" className="auth-link" onClick={() => toggleReset(true)}
                  style={{ background: 'none', border: 'none', cursor: 'pointer', padding: 0, font: 'inherit', fontSize: '0.85rem' }}>
                  ¿Olvidaste tu contraseña?
                </button>
              </div>

              <Button 
                type="submit" 
                fullWidth 
                size="lg"
                disabled={loading}
              >
                {loading ? 'Iniciando sesión...' : 'Iniciar Sesión'}
              </Button>
            </form>

            <div className="auth-footer">
              <p>¿No tienes cuenta?</p>
              <Link to="/register" className="auth-link">Regístrate aquí</Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default Login
