import { useState, useEffect } from 'react'
import { useParams, useNavigate, Link } from 'react-router-dom'
import { getTicket, getEvent, getUser, cancelTicket } from '../lib/db'
import { isEventLive } from '../lib/timetable'
import { QRCodeSVG } from 'qrcode.react'
import { FiCalendar, FiMapPin, FiClock, FiArrowLeft, FiUser, FiMusic, FiTrash2, FiRadio, FiCheckCircle } from 'react-icons/fi'
import Button from '../components/ui/Button'
import Modal from '../components/ui/Modal'
import { useToast } from '../components/ui/Toast'
import './TicketDetail.css'

const TicketDetail = () => {
  const { id } = useParams()
  const navigate = useNavigate()
  const toast = useToast()
  const [ticket, setTicket] = useState(null)
  const [event, setEvent] = useState(null)
  const [showCancel, setShowCancel] = useState(false)
  const [organizer, setOrganizer] = useState(null)

  useEffect(() => {
    const load = async () => {
      const t = await getTicket(id)
      if (t) {
        setTicket(t)
        const e = await getEvent(t.eventId)
        setEvent(e)
        if (e) setOrganizer(await getUser(e.organizerId))
      }
    }
    load()
  }, [id])

  const handleCancel = async () => {
    const result = await cancelTicket(id)
    if (result === true) {
      toast.success('Ticket cancelado y reembolsado')
      navigate('/my-tickets')
    } else {
      const msg = result === 'used' ? 'No se puede cancelar un ticket ya validado en la puerta'
        : result === 'ended' ? 'No se puede cancelar: el evento ya finalizó'
        : result === 'in-progress' ? 'No se puede cancelar: el evento está en curso'
        : result === 'too-late' ? 'Las cancelaciones cierran 48 horas antes del evento'
        : 'No se pudo cancelar el ticket'
      toast.error(msg)
      setShowCancel(false)
    }
  }

  if (!ticket) return <div className="td-loading"><div className="loader"></div></div>

  // Has the event already finished? (start + duration in the past). A ticket for
  // a past event can't be "valid" to enter, and can't be cancelled anymore.
  const eventEnded = (() => {
    if (!event?.date) return false
    const [h, m] = (event.time || '23:00').split(':').map((n) => parseInt(n, 10) || 0)
    const start = new Date(`${event.date}T00:00:00`)
    start.setHours(h, m, 0, 0)
    const end = new Date(start.getTime() + (event.duration || 6) * 3600000)
    return end < new Date()
  })()

  // Status shown to the user: 'used' (scanned), 'ended' (event is over), or 'valid'.
  const displayStatus = ticket.status === 'used' ? 'used' : eventEnded ? 'ended' : 'valid'
  const statusLabel = displayStatus === 'used' ? '✓ Usado' : displayStatus === 'ended' ? '✓ Finalizado' : '● Válido'

  // Cancellation closes 48 h before the start (and of course once it starts).
  // Mirrors the rule enforced in db.cancelTicket so the UI never offers an
  // action the data layer will reject.
  const CANCEL_LOCK_HOURS = 48
  const hoursToStart = (() => {
    if (!event?.date) return null
    const [h, m] = (event.time || '23:00').split(':').map((n) => parseInt(n, 10) || 0)
    const start = new Date(`${event.date}T00:00:00`)
    start.setHours(h, m, 0, 0)
    return (start.getTime() - Date.now()) / 3600000
  })()
  const canCancel = ticket.status === 'valid' && !eventEnded && hoursToStart !== null && hoursToStart > CANCEL_LOCK_HOURS

  return (
    <div className="td-page">
      {/* Hero bg */}
      <div className="td-hero-bg">
        <img src={event?.imageUrl || 'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=1200'} alt="" />
        <div className="td-hero-fade"></div>
      </div>

      <div className="container">
        <button className="td-back" onClick={() => navigate(-1)}><FiArrowLeft /> Mis Tickets</button>

        <div className="td-layout">
          {/* Ticket card */}
          <div className="td-card">
            {/* Top section */}
            <div className="td-card-top">
              <div className="td-card-event-img">
                <img src={event?.imageUrl || 'https://images.unsplash.com/photo-1470229722913-7c0e2dbbafd3?w=600'} alt="" />
                <div className="td-card-event-overlay"></div>
                <span className={`td-status ${displayStatus}`}>
                  {statusLabel}
                </span>
              </div>

              <div className="td-card-info">
                {event?.genre && <span className="td-genre">{event.genre}</span>}
                {/* Tappable event name → opens the full event page. */}
                {event?.id ? (
                  <Link to={`/event/${event.id}`} className="td-event-name-link" title="Ver el evento">
                    <h1 className="td-event-name">{event.title || 'Evento'}</h1>
                  </Link>
                ) : (
                  <h1 className="td-event-name">{event?.title || 'Evento'}</h1>
                )}
                <div className="td-event-meta">
                  <div className="td-meta-item">
                    <FiCalendar />
                    <div>
                      <strong>{event?.date ? new Date(`${event.date}T00:00:00`).toLocaleDateString('es', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : ''}</strong>
                      <span>{event?.time || '23:00'}{event?.duration ? ` · ${event.duration}h` : ''}</span>
                    </div>
                  </div>
                  <div className="td-meta-item">
                    <FiMapPin />
                    <div>
                      <strong>{event?.location}</strong>
                      <span>{event?.city || ''}{event?.address ? ` · ${event.address}` : ''}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>

            {/* Tear line */}
            <div className="td-tear">
              <div className="td-tear-circle td-tear-left"></div>
              <div className="td-tear-line"></div>
              <div className="td-tear-circle td-tear-right"></div>
            </div>

            {/* QR Section */}
            <div className="td-qr-section">
              {/* Clear banner when the ticket was already scanned at the door. */}
              {displayStatus === 'used' && (
                <div className="td-used-banner">
                  <FiCheckCircle />
                  <div>
                    <strong>Este ticket ya se usó</strong>
                    <span>
                      {ticket.usedAt
                        ? `Validado el ${new Date(ticket.usedAt).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`
                        : 'Entrada ya validada en la puerta'}
                    </span>
                  </div>
                </div>
              )}
              <div className={`td-qr-wrap ${displayStatus === 'used' ? 'td-qr-wrap--used' : ''}`}>
                <QRCodeSVG id="qr-code" value={ticket.qrCode} size={220} bgColor="#ffffff" fgColor="#0d0d0d" level="H"
                  imageSettings={{ src: '', width: 0, height: 0 }} />
              </div>
              <p className="td-qr-code">{ticket.qrCode}</p>
              <p className="td-qr-hint">
                {displayStatus === 'ended'
                  ? 'Este evento ya finalizó. Tu entrada queda como recuerdo.'
                  : displayStatus === 'used'
                    ? 'Entrada ya validada en la puerta.'
                    : 'Muestra este código en la entrada del evento'}
              </p>

              {/* Rave Mode is most useful while the event is happening — surface
                  it right on the ticket when the event is live. */}
              {event && isEventLive(event) && (
                <button className="td-ravemode-btn" onClick={() => navigate(`/rave-mode/${event.id}`)}>
                  <FiRadio /> Entrar a Rave Mode
                  <span>Vista en vivo del venue</span>
                </button>
              )}
            </div>

            {/* Details */}
            <div className="td-details">
              <div className="td-detail-row">
                <span>Comprado</span>
                <span>{new Date(ticket.purchaseDate).toLocaleDateString('es', { day: 'numeric', month: 'long', year: 'numeric' })}</span>
              </div>
              <div className="td-detail-row">
                <span>Pagado</span>
                <span>
                  {/* What this attendee actually paid, not the current price */}
                  {(() => {
                    const paid = typeof ticket.pricePaid === 'number' ? ticket.pricePaid : event?.price
                    return paid === 0 ? 'Gratis' : `$${paid}`
                  })()}
                </span>
              </div>
              <div className="td-detail-row">
                <span>Tipo</span>
                <span>{ticket.tierName || 'Entrada General'}</span>
              </div>
              {event?.minAge && (
                <div className="td-detail-row">
                  <span>Edad mínima</span>
                  <span>+{event.minAge}</span>
                </div>
              )}
              <div className="td-detail-row">
                <span>ID</span>
                <span className="td-mono">{ticket.id}</span>
              </div>
            </div>
          </div>

          {/* Sidebar */}
          <div className="td-sidebar">
            {/* Organizer */}
            {organizer && (
              <Link to={`/organizer/${organizer.id}`} className="td-org-card">
                <div className="td-org-logo">
                  {organizer.brand?.logo ? <img src={organizer.brand.logo} alt="" /> : <FiUser />}
                </div>
                <div>
                  <span className="td-org-label">Organizado por</span>
                  <strong>{organizer.brand?.name || organizer.displayName}</strong>
                </div>
              </Link>
            )}

            {/* Lineup */}
            {event?.lineup && event.lineup.length > 0 && (
              <div className="td-sidebar-card">
                <h3><FiMusic /> Line-up</h3>
                <div className="td-lineup">
                  {event.lineup.map((a, i) => (
                    <div key={i} className="td-artist">{typeof a === 'string' ? a : a.name}{typeof a === 'object' && a.time ? ` · ${a.time}` : ''}</div>
                  ))}
                </div>
              </div>
            )}

            {/* Tips */}
            <div className="td-sidebar-card">
              <h3>Información importante</h3>
              <ul className="td-tips">
                <li>Presenta tu QR desde el celular o impreso</li>
                <li>Llega con tiempo, las filas pueden ser largas</li>
                <li>Lleva tu documento de identidad</li>
                {event?.minAge && <li>Evento para mayores de {event.minAge} años</li>}
                <li>El ticket es personal e intransferible</li>
              </ul>
            </div>

            {/* Cancel ticket — only while valid AND more than 48 h before start */}
            {canCancel && (
              <div className="td-sidebar-card">
                <h3><FiTrash2 /> Cancelar ticket</h3>
                <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.8rem', marginBottom: '1rem', lineHeight: 1.5 }}>
                  Si no puedes asistir, puedes cancelar tu ticket hasta 48 horas antes del evento.
                </p>
                <Button variant="ghost" fullWidth onClick={() => setShowCancel(true)} className="btn-danger-ghost">
                  Cancelar Ticket
                </Button>
              </div>
            )}

            {/* Valid, future ticket but inside the 48 h lock → explain why it can't be cancelled */}
            {ticket.status === 'valid' && !eventEnded && !canCancel && (
              <div className="td-sidebar-card">
                <h3><FiTrash2 /> Cancelar ticket</h3>
                <p style={{ color: 'rgba(255,255,255,0.4)', fontSize: '0.8rem', lineHeight: 1.5 }}>
                  Las cancelaciones cierran 48 horas antes del evento. Ya no es posible cancelar esta entrada.
                </p>
              </div>
            )}
          </div>
        </div>
      </div>

      <Modal isOpen={showCancel} onClose={() => setShowCancel(false)} title="Cancelar ticket" size="sm">
        <p style={{ color: 'rgba(255,255,255,0.6)', marginBottom: '1.5rem', fontSize: '0.9rem' }}>
          ¿Estás seguro de cancelar tu ticket para <strong style={{ color: '#fff' }}>{event?.title}</strong>?
        </p>
        <div style={{ display: 'flex', gap: '0.75rem' }}>
          <Button variant="ghost" fullWidth onClick={() => setShowCancel(false)}>No, mantener</Button>
          <Button variant="danger" fullWidth onClick={handleCancel}>Sí, cancelar</Button>
        </div>
      </Modal>
    </div>
  )
}

export default TicketDetail
