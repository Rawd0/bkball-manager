import { useCallback, useEffect, useState } from 'react';
import { api } from '../api';
import './Shared.css';

interface PortraitStatus {
  real: number;
  sources: number;
  bank: number;
  fetching: boolean;
  last: { date: string; downloaded: number; failed: number; skipped: number; total: number } | null;
}

export function PortraitSettings() {
  const [status, setStatus] = useState<PortraitStatus | null>(null);
  const [busy, setBusy] = useState<'fetch' | 'reload' | null>(null);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const load = useCallback(async () => {
    try {
      setStatus(await api.get<PortraitStatus>('/api/portraits/status'));
      setError('');
    } catch (e) { setError((e as Error).message); }
  }, []);
  useEffect(() => { void load(); }, [load]);
  useEffect(() => {
    if (!status?.fetching && busy !== 'fetch') return;
    const timer = window.setInterval(() => { void load(); }, 3000);
    return () => window.clearInterval(timer);
  }, [status?.fetching, busy, load]);

  const act = async (action: 'fetch' | 'reload') => {
    setBusy(action); setError(''); setMessage('');
    try {
      const result = await api.post<{ message?: string }>(`/api/portraits/${action}`);
      await load();
      setMessage(result.message ?? 'Índice de retratos recargado.');
    } catch (e) { setError((e as Error).message); }
    finally { setBusy(null); }
  };
  const working = !!busy || !!status?.fetching;

  return (
    <section className="panel portrait-settings">
      <h2>Retratos de jugadores</h2>
      {status ? (
        <dl className="portrait-counts">
          <div><dt>Fotos reales en el servidor</dt><dd>{status.real} / {status.sources}</dd></div>
          <div><dt>Retratos generados</dt><dd>{status.bank}</dd></div>
        </dl>
      ) : <p className="muted small">Consultando estado…</p>}
      {status?.last && <p className="muted small">Última descarga: {status.last.downloaded} nuevas, {status.last.failed} fallidas, {status.last.skipped} ya disponibles.</p>}
      <p className="muted small">Las fotos se guardan en el servidor para verlas sin conexión. Puedes descargar las que falten o recargar el banco.</p>
      <div className="row">
        <button type="button" className="btn primary" disabled={!status || working} onClick={() => void act('fetch')}>Descargar fotos</button>
        <button type="button" className="btn" disabled={working} onClick={() => void act('reload')}>Recargar</button>
      </div>
      {(working || message) && <p className="muted small" role="status">{status?.fetching || busy === 'fetch' ? 'Descargando fotos…' : busy === 'reload' ? 'Recargando…' : message}</p>}
      {error && <p className="error" role="alert">{error}</p>}
    </section>
  );
}
