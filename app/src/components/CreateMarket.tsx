import { useState } from 'react';
import type { MarketClient } from '../lib/marketClient';
import { txUrl } from './MarketDetail';

export function CreateMarket({
  client,
  onCreated,
  onCancel,
}: {
  client: MarketClient;
  onCreated: (pubkey: string) => void;
  onCancel: () => void;
}) {
  const [question, setQuestion] = useState('');
  const [endLocal, setEndLocal] = useState(() => {
    const d = new Date(Date.now() + 7 * 24 * 3600 * 1000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  });
  const [id, setId] = useState(() => String(Math.floor(Math.random() * 1_000_000_000)));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sig, setSig] = useState('');

  const submit = async () => {
    setError('');
    setSig('');
    if (question.trim().length === 0) return setError('Question is required.');
    if (question.length > 200) return setError('Question must be at most 200 characters.');
    const endTime = Math.floor(new Date(endLocal).getTime() / 1000);
    if (!Number.isFinite(endTime) || endTime * 1000 <= Date.now()) {
      return setError('End time must be in the future.');
    }
    const idNum = Number(id);
    if (!Number.isInteger(idNum) || idNum < 0) return setError('Market id must be a non-negative integer.');
    setBusy(true);
    try {
      const r = await client.createMarket({ question: question.trim(), endTime, id: idNum });
      setSig(r.signature);
      onCreated(r.market.pubkey);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <button className="back" onClick={onCancel}>← All markets</button>
      <h1 style={{ fontSize: 22 }}>Create a market</h1>
      <div className="card" style={{ maxWidth: 640 }}>
        <div className="field">
          <label>Question (max 200 characters)</label>
          <textarea
            rows={3}
            value={question}
            maxLength={200}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Will SOL close above $300 by Jan 1, 2027?"
          />
          <div className="hint">{question.length}/200</div>
        </div>
        <div className="field">
          <label>End time (trading stops, creator can then resolve)</label>
          <input type="datetime-local" value={endLocal} onChange={(e) => setEndLocal(e.target.value)} />
        </div>
        <div className="field">
          <label>Market id (unique per creator wallet)</label>
          <input type="number" min="0" step="1" value={id} onChange={(e) => setId(e.target.value)} />
          <div className="hint">
            <button
              type="button"
              style={{ background: 'none', border: 'none', color: 'var(--accent)', padding: 0 }}
              onClick={() => setId(String(Math.floor(Math.random() * 1_000_000_000)))}
            >
              Randomize
            </button>
          </div>
        </div>
        <p className="small muted">
          Creating a market seeds the LMSR pool with a ~0.0693 SOL subsidy (b·ln 2) so YES and NO
          both start at 50%. Only you (the creator) can resolve it after the end time.
        </p>
        {error && <div className="notice err">{error}</div>}
        {sig && (
          <div className="notice ok">
            Market created.{' '}
            <a href={txUrl(sig)} target="_blank" rel="noreferrer">
              View on Solana Explorer ↗
            </a>
          </div>
        )}
        <div style={{ display: 'flex', gap: 10 }}>
          <button className="btn" disabled={busy} onClick={submit}>
            {busy ? 'Confirm in wallet…' : 'Create market'}
          </button>
          <button className="btn secondary" onClick={onCancel}>Cancel</button>
        </div>
      </div>
    </div>
  );
}
