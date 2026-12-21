import { useRef, useState } from 'react';
import { Link } from 'react-router';
import { QRCodeCanvas } from 'qrcode.react';
import { Download, MapPin, CalendarDays, Copy, Ticket as TicketIcon } from 'lucide-react';
import { date, time, type Ticket } from './api';

export function Pass({ ticket }: { ticket: Ticket }) {
  const { event: e, ticketId, status, validUntil } = ticket;
  const canvas = useRef<HTMLCanvasElement>(null);
  const [notice, set] = useState('');
  const [busy, working] = useState(false);
  const state =
    e.state === 'cancelled'
      ? 'Event cancelled'
      : status === 'active' && new Date(validUntil) <= new Date()
        ? 'Expired'
        : status.replace('_', ' ');
  const active = state === 'active';
  async function download() {
    if (!canvas.current) return;
    working(true);
    try {
      const { savePass } = await import('./pdf');
      await savePass(ticket, canvas.current);
      set('PDF ready. Keep your code private.');
    } catch {
      set('Download failed. Show this ticket on screen.');
    } finally {
      working(false);
    }
  }
  return (
    <article className="pass">
      <div className="passTitle">
        <TicketIcon /> GENERAL ADMISSION <span>{state}</span>
      </div>
      <div className="passBody">
        <div className="stack">
          <Link to={'/events/' + e._id}>
            <h2>{e.name}</h2>
          </Link>
          <p className="muted">
            <CalendarDays size={17} />
            {date(e.opensAt)} · {time(e.opensAt)}
          </p>
          <p className="muted">
            <MapPin size={17} />
            {e.venue}
          </p>
          <div>
            {ticket.entryGate && (
              <p>
                <strong>Entry gate · {ticket.entryGate}</strong>
              </p>
            )}
            <small>Ticket ID</small>
            <code>{ticketId}</code>
          </div>
          {active && (
            <div className="actions">
              <button className="btn" disabled={busy} onClick={download}>
                <Download />
                {busy ? 'Preparing…' : 'Download PDF'}
              </button>
              <button
                className="secondary"
                onClick={() =>
                  navigator.clipboard.writeText(ticketId).then(
                    () => set('Ticket ID copied.'),
                    () => set('Select the ticket ID to copy it manually.'),
                  )
                }
              >
                <Copy />
                Copy ID
              </button>
            </div>
          )}
          {notice && <p role="status">{notice}</p>}
        </div>
        {active && (
          <div className="stub">
            <QRCodeCanvas
              ref={canvas}
              value={ticketId}
              level="Q"
              marginSize={4}
              size={492}
              title="Ticket QR code"
            />
            <p>Show at the gate</p>
          </div>
        )}
      </div>
    </article>
  );
}
