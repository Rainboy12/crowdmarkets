import { formatLamportsShort, formatPrice, noPrice, timeLeft, yesPrice } from '../lib/lmsr';
import type { Market } from '../lib/types';

export function marketStatus(m: Market, nowSec = Date.now() / 1000): 'open' | 'ended' | 'resolved' {
  if (m.resolved) return 'resolved';
  if (nowSec >= m.endTime) return 'ended';
  return 'open';
}

export function MarketCard({ market, onOpen }: { market: Market; onOpen: (pubkey: string) => void }) {
  const yp = yesPrice(market.qYes, market.qNo);
  const np = noPrice(market.qYes, market.qNo);
  const status = marketStatus(market);
  const statusLabel =
    status === 'resolved'
      ? market.winner === 1
        ? 'Resolved: YES'
        : 'Resolved: NO'
      : status === 'ended'
        ? 'Ended'
        : 'Open';
  return (
    <article className="card market-card" onClick={() => onOpen(market.pubkey)}>
      <h3>{market.question}</h3>
      <div className="price-row">
        <div className="price-pill yes">
          YES <b>{formatPrice(yp)}</b>
        </div>
        <div className="price-pill no">
          NO <b>{formatPrice(np)}</b>
        </div>
      </div>
      <div className="price-bar">
        <div className="fill-yes" style={{ width: `${yp * 100}%` }} />
      </div>
      <div className="meta">
        <span className={`status ${status}`}>{statusLabel}</span>
        <span>{timeLeft(market.endTime)}</span>
        <span>Vol {formatLamportsShort(market.volumeLamports)}</span>
      </div>
    </article>
  );
}
