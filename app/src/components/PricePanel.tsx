import { formatUsd, formatUsdCompact, useCoinPrices } from '../lib/coingecko';

function timeAgo(ts: number): string {
  if (!ts) return '';
  const s = Math.max(0, Math.round((Date.now() - ts) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.floor(s / 60);
  return `${m}m ago`;
}

/**
 * "Market Prices" — live CoinGecko prices for the tokens our prediction
 * markets resolve against. Traders see where BTC / SOL / ETH / JUP sit
 * relative to the levels markets are betting on, before they trade.
 * On-chain markets keep working even if this panel is down: prices are
 * display-only and never touch a transaction.
 */
export function PricePanel() {
  const { result, refreshing, refresh } = useCoinPrices();

  const badge =
    result.source === 'live'
      ? { label: 'Live', cls: 'badge-live' }
      : result.source === 'cache'
        ? { label: `Cached · ${timeAgo(result.fetchedAt)}`, cls: 'badge-cached' }
        : { label: 'Unavailable', cls: 'badge-limited' };

  return (
    <section className="card price-panel" aria-label="Market prices">
      <div className="price-panel-head">
        <h2>Market Prices</h2>
        <span className={`status ${badge.cls}`}>{badge.label}</span>
        <div className="spacer" />
        <button className="btn secondary price-refresh" onClick={refresh} disabled={refreshing}>
          {refreshing ? 'Refreshing…' : 'Refresh prices'}
        </button>
      </div>

      {result.source === 'unavailable' ? (
        <div className="notice err" style={{ margin: '12px 0 0' }}>
          CoinGecko data is unavailable right now
          {result.rateLimited
            ? ' — the free tier rate limit was hit.'
            : ` — ${result.error ?? 'network error'}.`}
          {' '}Prediction markets below still work on-chain.{' '}
          <button className="back" onClick={refresh} style={{ marginTop: 0 }}>
            Retry
          </button>
        </div>
      ) : (
        <>
          <div className="price-table">
            {result.prices.map((p) => (
              <div className="price-row" key={p.id}>
                <span className="price-coin">
                  <b>{p.symbol}</b> <span className="muted">{p.name}</span>
                </span>
                <span className="price-value mono">{formatUsd(p.priceUsd)}</span>
                <span
                  className={`price-chg mono ${(p.change24h ?? 0) >= 0 ? 'up' : 'down'}`}
                >
                  {p.change24h === null
                    ? '—'
                    : `${p.change24h >= 0 ? '+' : ''}${p.change24h.toFixed(2)}%`}
                </span>
                <span className="price-vol muted">
                  24h vol {p.volume24h === null ? '—' : formatUsdCompact(p.volume24h)}
                </span>
              </div>
            ))}
          </div>
          {result.source === 'cache' && (
            <p className="small muted" style={{ margin: '10px 0 0' }}>
              {result.seeded
                ? 'Prices seeded at build time from CoinGecko Pro API; live refresh follows within 60 seconds.'
                : `Showing last-known prices${
                    result.rateLimited
                      ? ' because the CoinGecko free tier rate limit was hit'
                      : ' while CoinGecko is unreachable'
                  }.`}
            </p>
          )}
          <p className="small muted" style={{ margin: '10px 0 0' }}>
            Live prices give resolution context for BTC / SOL markets — e.g. the
            BTC $100,000 market. Prices refresh every 60 seconds.
          </p>
        </>
      )}

      <p className="cg-attrib">Data by CoinGecko API</p>
    </section>
  );
}
