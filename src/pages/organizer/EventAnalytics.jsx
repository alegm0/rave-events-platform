import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { getEvent, getTicketsByEvent, getEventAttendees, deleteEvent, getReviewsByEvent, sumRevenue, hasTiers, getTierStatus } from '../../lib/db'
import { useAuth } from '../../context/AuthContext'
import { FiUsers, FiDollarSign, FiCheckCircle, FiClock, FiTrash2, FiEdit, FiCrosshair, FiXCircle, FiActivity } from 'react-icons/fi'
import Button from '../../components/ui/Button'
import Modal from '../../components/ui/Modal'
import { useToast } from '../../components/ui/Toast'
import DynamicPricing from '../../components/ai/DynamicPricing'
import SentimentPanel from '../../components/ai/SentimentPanel'
import FraudDetection from '../../components/ai/FraudDetection'
import './Dashboard.css'
import './EventAnalytics.css'

const EventAnalytics = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const { currentUser } = useAuth()
  const toast = useToast()
  const [event, setEvent] = useState(null)
  const [tickets, setTickets] = useState([])
  const [stats, setStats] = useState({ total: 0, revenue: 0, checkedIn: 0, pending: 0 })
  const [attendees, setAttendees] = useState([])
  const [reviews, setReviews] = useState([])
  const [showDelete, setShowDelete] = useState(false)
  const [denied, setDenied] = useState(false)

  useEffect(() => {
    const load = async () => {
      const e = await getEvent(id)
      // Authorization by ownership: only the event's organizer sees its analytics
      if (e && currentUser && e.organizerId !== currentUser.id) {
        setDenied(true)
        return
      }
      if (e) {
        setEvent(e)
        const tix = await getTicketsByEvent(id)
        setTickets(tix)
        setStats({
          total: tix.length,
          // Sum of what attendees actually paid, not tickets × current price
          revenue: sumRevenue(tix, e),
          checkedIn: tix.filter(t => t.status === 'used').length,
          pending: tix.filter(t => t.status === 'valid').length,
        })
        // Show the list right away with the tickets already loaded; names fill
        // in when the user profiles arrive. Reviews load at the same time.
        setAttendees(tix.map(t => ({ ...t, user: null })))
        const [att, revs] = await Promise.all([getEventAttendees(id), getReviewsByEvent(id)])
        setAttendees(att)
        setReviews(revs)
      }
    }
    load()
  }, [id, currentUser])

  const handleDelete = async () => {
    await deleteEvent(id)
    toast.success('Evento eliminado')
    navigate('/organizer/my-events')
  }

  if (denied) return (
    <div className="dash-page">
      <div className="container" style={{ padding: '4rem 1rem', textAlign: 'center' }}>
        <FiXCircle size={48} style={{ color: '#ff3d00' }} />
        <h1 style={{ color: '#fff', marginTop: '1rem' }}>Acceso denegado</h1>
        <p style={{ color: 'rgba(255,255,255,0.5)', marginTop: '0.5rem' }}>
          Solo el organizador de este evento puede ver sus analíticas.
        </p>
        <div style={{ marginTop: '1.5rem' }}>
          <Button onClick={() => navigate('/organizer/dashboard')}>Volver al dashboard</Button>
        </div>
      </div>
    </div>
  )

  if (!event) return <div className="loading-container"><div className="loader"></div></div>

  const pct = event.capacity ? Math.round((stats.total / event.capacity) * 100) : 0

  // Has the event already finished? (start + duration in the past)
  const eventEnded = (() => {
    if (!event?.date) return false
    const [h, m] = (event.time || '23:00').split(':').map((n) => parseInt(n, 10) || 0)
    const start = new Date(`${event.date}T00:00:00`)
    start.setHours(h, m, 0, 0)
    const end = new Date(start.getTime() + (event.duration || 6) * 3600000)
    return end < new Date()
  })()
  // Scanner only within the check-in window (2h before start → end).
  const canScan = (() => {
    if (!event?.date) return false
    const [h, m] = (event.time || '23:00').split(':').map((n) => parseInt(n, 10) || 0)
    const start = new Date(`${event.date}T00:00:00`)
    start.setHours(h, m, 0, 0)
    const now = new Date()
    const end = new Date(start.getTime() + (event.duration || 6) * 3600000)
    return now >= new Date(start.getTime() - 2 * 60 * 60 * 1000) && now <= end
  })()

  return (
    <div className="dash-page">
      <div className="container">
        <div className="dash-welcome">
          <div>
            <span className="dash-tag">Analytics</span>
            <h1 className="dash-title">{event.title}</h1>
          </div>
          <div className="ea-actions">
            {/* Edit/live/scanner only make sense before the event is over */}
            {!eventEnded && <Link to={`/organizer/edit-event/${id}`}><Button variant="ghost" icon={<FiEdit />}>Editar</Button></Link>}
            {!eventEnded && <Link to={`/organizer/event/${id}/live`}><Button variant="ghost" icon={<FiActivity />}>En vivo</Button></Link>}
            {canScan && <Link to={`/organizer/scanner/${id}`}><Button icon={<FiCrosshair />}>Scanner</Button></Link>}
            <Button variant="ghost" onClick={() => setShowDelete(true)} icon={<FiTrash2 />} className="btn-danger-ghost">Eliminar</Button>
          </div>
        </div>

        <div className="dash-stats">
          {[
            { icon: <FiUsers />, value: stats.total, label: 'Tickets vendidos', color: '#4caf50' },
            { icon: <FiDollarSign />, value: `AUD $${(stats.revenue || 0).toLocaleString()}`, label: 'Ingresos', color: '#ff9800' },
            { icon: <FiCheckCircle />, value: stats.checkedIn, label: eventEnded ? 'Asistieron' : 'Check-in', color: '#2196f3' },
            { icon: <FiClock />, value: stats.pending, label: eventEnded ? 'No asistieron' : 'Tickets válidos', color: '#ff3d00' },
          ].map((s, i) => (
            <div key={i} className="dash-stat-card">
              <div className="dash-stat-top">
                <div className="dash-stat-icon" style={{ color: s.color, background: `${s.color}15` }}>{s.icon}</div>
                <span className="dash-stat-label">{s.label}</span>
              </div>
              <div className="dash-stat-val">{s.value}</div>
            </div>
          ))}
        </div>

        {/* Capacity bar */}
        <div style={{ background: '#141414', padding: '1.5rem', marginBottom: '2px' }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.5rem' }}>
            <span style={{ color: 'rgba(255,255,255,0.5)', fontSize: '0.8rem' }}>Capacidad</span>
            <span style={{ color: '#fff', fontSize: '0.8rem', fontWeight: 600 }}>{stats.total} / {event.capacity || 120}</span>
          </div>
          <div style={{ height: '6px', background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
            <div style={{ height: '100%', width: `${Math.min(pct, 100)}%`, background: pct > 80 ? '#ff3d00' : pct > 50 ? '#ff9800' : '#4caf50', transition: 'width 0.5s ease' }}></div>
          </div>
          <span style={{ color: 'rgba(255,255,255,0.3)', fontSize: '0.7rem', marginTop: '0.4rem', display: 'block' }}>{pct}% vendido</span>
        </div>

        {/* Sales by pricing phase — only when the organizer configured tiers */}
        {hasTiers(event) && (
          <div className="dash-section" style={{ marginTop: '2rem' }}>
            <h2 className="dash-section-title">Ventas por fase</h2>
            <div className="dash-events">
              <div className="dash-event-row" style={{ gridTemplateColumns: '1fr auto auto auto', background: '#1a1a1a', fontWeight: 600, fontSize: '0.7rem', color: 'rgba(255,255,255,0.5)', textTransform: 'uppercase', letterSpacing: '0.1em' }}>
                <span>Fase</span><span>Precio</span><span>Vendidos</span><span>Estado</span>
              </div>
              {getTierStatus(event, tickets).map(t => (
                <div key={t.name} className="dash-event-row" style={{ gridTemplateColumns: '1fr auto auto auto' }}>
                  <span style={{ color: '#fff', fontSize: '0.85rem' }}>{t.name}</span>
                  <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.8rem' }}>${t.price}</span>
                  <span style={{ color: 'rgba(255,255,255,0.7)', fontSize: '0.8rem' }}>
                    {t.sold}{t.qty > 0 ? ` / ${t.qty}` : ''}
                  </span>
                  <span style={{
                    padding: '0.2rem 0.6rem', fontSize: '0.6rem', fontWeight: 700, textTransform: 'uppercase',
                    background: t.active ? 'rgba(255,61,0,0.15)' : t.soldOut ? 'rgba(76,175,80,0.15)' : 'rgba(255,255,255,0.06)',
                    color: t.active ? '#ff6d3a' : t.soldOut ? '#4caf50' : 'rgba(255,255,255,0.4)',
                  }}>{t.active ? 'En venta' : t.soldOut ? 'Agotada' : 'Pendiente'}</span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Attendees list */}
        <div className="dash-section" style={{ marginTop: '2rem' }}>
          <h2 className="dash-section-title">Lista de asistentes ({attendees.length})</h2>
          {attendees.length > 0 ? (
            <div className="ea-attendees">
              <div className="ea-att-row ea-att-head">
                <span>Nombre</span><span>Email</span><span>Estado</span><span>Compra</span><span>Ingreso</span>
              </div>
              {attendees.map(a => (
                <div key={a.id} className="ea-att-row">
                  <span className="ea-att-name" data-label="Nombre">{a.user?.displayName || 'Usuario'}</span>
                  <span className="ea-att-email" data-label="Email">{a.user?.email || '—'}</span>
                  <span className="ea-att-status" data-label="Estado">
                    {/* "Pendiente" only makes sense for a finished event (no-show).
                        For an upcoming event an unused ticket is simply valid. */}
                    <span className={`ea-att-badge ${a.status === 'used' ? 'is-in' : eventEnded ? 'is-pending' : 'is-valid'}`}>
                      {a.status === 'used' ? 'Check-in' : eventEnded ? 'No asistió' : 'Válido'}
                    </span>
                  </span>
                  <span className="ea-att-date" data-label="Compra">
                    {new Date(a.purchaseDate).toLocaleDateString('es', { day: 'numeric', month: 'short' })}
                  </span>
                  {/* When the ticket was scanned at the door (only for check-ins). */}
                  <span className="ea-att-date" data-label="Ingreso">
                    {a.usedAt
                      ? new Date(a.usedAt).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
                      : '—'}
                  </span>
                </div>
              ))}
            </div>
          ) : (
            <div className="dash-empty"><p>Aún no hay asistentes</p></div>
          )}
        </div>
        {/* Reviews: the same comments the Sentiment Analysis below is computed
            from. Only attendees (ticket scanned at the door) can write them. */}
        {(eventEnded || reviews.length > 0) && (
          <div className="dash-section" style={{ marginTop: '2rem' }}>
            <h2 className="dash-section-title">
              Reviews de asistentes ({reviews.length})
              {reviews.length > 0 && ` · ${(reviews.reduce((s, r) => s + (r.rating || 0), 0) / reviews.length).toFixed(1)}/5`}
            </h2>
            <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.8rem', margin: '0 0 1rem' }}>
              Solo pueden opinar quienes hicieron check-in. {reviews.length} de {stats.checkedIn} asistentes dejaron su review.
              {reviews.length > 0 && ' El análisis de sentimiento de abajo se calcula con estos comentarios.'}
            </p>
            {reviews.length > 0 ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '1px', background: 'rgba(255,255,255,0.04)' }}>
                {reviews.map(r => (
                  <div key={r.id} style={{ background: '#141414', padding: '0.9rem 1.1rem' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '1rem', marginBottom: '0.35rem' }}>
                      <strong style={{ color: '#fff', fontSize: '0.85rem' }}>{r.userName || 'Asistente'}</strong>
                      <span style={{ color: 'rgba(255,255,255,0.45)', fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                        {'⭐'.repeat(r.rating || 0)} · {new Date(r.createdAt).toLocaleDateString('es', { day: 'numeric', month: 'short' })}
                      </span>
                    </div>
                    <p style={{ color: 'rgba(255,255,255,0.6)', fontSize: '0.85rem', lineHeight: 1.5, margin: 0 }}>{r.text}</p>
                  </div>
                ))}
              </div>
            ) : (
              <div className="dash-empty"><p>Aún no hay reviews</p></div>
            )}
          </div>
        )}
        {/* AI-Powered Analytics.
            Pricing & demand forecast only make sense while tickets are still on
            sale — hide them once the event is over. Sentiment (reviews) and
            fraud (retrospective) stay relevant for past events. */}
        {!eventEnded && <DynamicPricing event={event} tickets={tickets} />}
        <SentimentPanel reviews={reviews} />
        <FraudDetection tickets={tickets} allTickets={tickets} />
      </div>

      {/* Delete confirmation */}
      <Modal isOpen={showDelete} onClose={() => setShowDelete(false)} title="Eliminar evento" size="sm">
        <p style={{ color: 'rgba(255,255,255,0.6)', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
          ¿Estás seguro de eliminar <strong style={{ color: '#fff' }}>{event.title}</strong>? Esta acción no se puede deshacer. Se eliminarán todos los tickets asociados.
        </p>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <Button variant="ghost" fullWidth onClick={() => setShowDelete(false)}>Cancelar</Button>
          <Button variant="danger" fullWidth onClick={handleDelete}>Eliminar Evento</Button>
        </div>
      </Modal>
    </div>
  )
}

export default EventAnalytics
