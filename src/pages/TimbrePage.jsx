import { useEffect, useState } from 'react';
import { ringTimbre } from '../services/ble';
import './TimbrePage.css';

const DAYS_OF_WEEK = [
  'domingo',
  'lunes',
  'martes',
  'miércoles',
  'jueves',
  'viernes',
  'sábado',
];

const MEETING_SLOTS = [
  { day: 'miércoles', start: '16:00', end: '21:00' },
  { day: 'viernes', start: '11:00', end: '14:00' },
];

function formatDateTime(date) {
  const dayIndex = date.getDay();
  const pad = (n) => String(n).padStart(2, '0');
  return `${DAYS_OF_WEEK[dayIndex]} (${dayIndex}) ${date.getFullYear()}-${pad(
    date.getMonth() + 1
  )}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(
    date.getMinutes()
  )}:${pad(date.getSeconds())}`;
}

export default function TimbrePage() {
  const [status, setStatus] = useState({ text: 'Listo', state: 'idle' });
  const [isSending, setIsSending] = useState(false);
  const [now, setNow] = useState(() => new Date());

  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);

  async function triggerBuzzer() {
    setIsSending(true);
    setStatus({ text: 'Iniciando Bluetooth...', state: 'sending' });

    try {
      await ringTimbre((stepText) => {
        setStatus({ text: stepText, state: 'sending' });
      });
      setStatus({
        text: '¡El timbre ha sonado correctamente!',
        state: 'success',
      });
    } catch (err) {
      setStatus({
        text: err?.message || 'Error de conexión Bluetooth',
        state: 'error',
      });
    } finally {
      setIsSending(false);
    }
  }

  return (
    <main className="timbre-page">
      {/* Card 1: Schedule */}
      <section className="timbre-card">
        <h1>Horarios de reuniones</h1>
        <div className="timbre-subtitle">
          Solo está habilitado el timbre en los siguientes horarios:
        </div>
        {MEETING_SLOTS.map((slot) => (
          <div key={`${slot.day}-${slot.start}`} className="timbre-slot">
            {slot.day}: {slot.start} - {slot.end}
          </div>
        ))}
      </section>

      {/* Card 2: Doorbell Controls */}
      <section className="timbre-card">
        <h2>Timbre</h2>
        <button
          type="button"
          className="timbre-button"
          onClick={triggerBuzzer}
          disabled={isSending}
        >
          Tocar timbre
        </button>
        <div className={`timbre-status timbre-status--${status.state}`}>
          {status.text}
        </div>
        <div className="timbre-time">Hora local: {formatDateTime(now)}</div>
      </section>
    </main>
  );
}
