import { useEffect, useMemo, useState } from 'react';
import { useConnection, useWallet } from '@solana/wallet-adapter-react';
import {
  LAMPORTS_PER_SOL,
  avgBuyPrice,
  buyCost,
  formatEndDate,
  formatLamportsShort,
  formatPrice,
  formatSol,
  noPrice,
  sellProceeds,
  timeLeft,
  yesPrice,
} from '../lib/lmsr';
import type { Market, MarketClient, Outcome, Position } from '../lib/marketClient';
import { marketStatus } from './MarketCard';
import { formatUsd, resolutionContext, useCoinPrices } from '../lib/coingecko';

const EXPLORER = 'https://explorer.solana.com';
export const txUrl = (sig: string) => `${EXPLORER}/tx/${sig}?cluster=devnet`;
export const addressUrl = (addr: string) => `${EXPLORER}/address/${addr}?cluster=devnet`;

interface Notice {
  kind: 'ok' | 'err';
  text: string;
  sig?: string;
}

export function MarketDetail({
  client,
  pubkey,
  onBack,
  onChanged,
}: {
  client: MarketClient;
  pubkey: string;
  onBack: () => void;
  onChanged: () => void;
}) {
  const { publicKey } = useWallet();
  const { connection } = useConnection();
  const { result: cg } = useCoinPrices();
  const [market, setMarket] = useState<Market | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [busy, setBusy] = useState(false);

  // trade form state
  const [mode, setMode] = useState<'buy' | 'sell'>('buy');
  const [outcome, setOutcome] = useState<Outcome>(1);
  const [sharesSol, setSharesSol] = useState('1');
  const [resolveWinner, setResolveWinner] = useState<Outcome>(1);

  const refresh = async () => {
    try {
      const m = await client.getMarket(pubkey);
      setMarket(m);
      if (m && publicKey) {
        setPosition(await client.getPosition(pubkey, publicKey.toBase58()));
      } else {
        setPosition(null);
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [pubkey, publicKey?.toBase58()]);

  const sharesLamports = useMemo(() => {
    const n = parseFloat(sharesSol);
    if (!Number.isFinite(n) || n <= 0) return 0;
    return Math.round(n * LAMPORTS_PER_SOL);
  }, [sharesSol]);

  const preview = useMemo(() => {
    if (!market || sharesLamports <= 0) return null;
    if (mode === 'buy') {
      const cost = buyCost(market.qYes, market.qNo, outcome, sharesLamports);
      const avg = avgBuyPrice(market.qYes, market.qNo, outcome, sharesLamports);
      return { label: 'Cost', amount: cost, avg };
    }
    const proceeds = sellProceeds(market.qYes, market.qNo, outcome, sharesLamports);
    return { label: 'You receive', amount: proceeds, avg: proceeds / sharesLamports };
  }, [market, mode, outcome, sharesLamports]);

  // Live CoinGecko context for markets that bet on a price level
  // (e.g. "Will BTC close above $100,000..."). Display-only.
  const ctx = useMemo(
    () => (market ? resolutionContext(market.question, cg.prices) : null),
    [market, cg.prices],
  );

  if (loading) return <div className="loading">Loading market…</div>;
  if (error || !market) {
    return (
      <div>
        <button className="back" onClick={onBack}>← All markets</button>
        <div className="notice err">{error || 'Market not found.'}</div>
      </div>
    );
  }

  const yp = yesPrice(market.qYes, market.qNo);
  const np = noPrice(market.qYes, market.qNo);
  const status = marketStatus(market);
  const isCreator = !!publicKey && publicKey.toBase58() === market.creator;
  const ended = Date.now() / 1000 >= market.endTime;
  const held = outcome === 1 ? position?.yesShares ?? 0 : position?.noShares ?? 0;
  const winningShares = market.resolved
    ? market.winner === 1
      ? position?.yesShares ?? 0
      : position?.noShares ?? 0
    : 0;
  const myYesValue = (position?.yesShares ?? 0) * yp;
  const myNoValue = (position?.noShares ?? 0) * np;

  const run = async (fn: () => Promise<{ signature: string; extra?: string }>) => {
    setBusy(true);
    setNotice(null);
    setError('');
    try {
      const r = await fn();
      setNotice({ kind: 'ok', text: `Transaction confirmed.${r.extra ? ` ${r.extra}` : ''}`, sig: r.signature });
      await refresh();
      onChanged();
    } catch (e) {
      setNotice({ kind: 'err', text: e instanceof Error ? e.message : String(e) });
    } finally {
      setBusy(false);
    }
  };

  const doTrade = () => {
    if (!publicKey) return setNotice({ kind: 'err', text: 'Connect a wallet first.' });
    if (sharesLamports <= 0) return setNotice({ kind: 'err', text: 'Enter a share amount greater than 0.' });
    if (mode === 'buy') {
      void run(async () => {
        const r = await client.buy(pubkey, outcome, sharesLamports);
        return { signature: r.signature, extra: `Paid ${formatSol(r.costLamports)} SOL.` };
      });
    } else {
      void run(async () => {
        const r = await client.sell(pubkey, outcome, sharesLamports);
        return { signature: r.signature, extra: `Received ${formatSol(r.proceedsLamports)} SOL.` };
      });
    }
  };

  return (
    <div>
      <button className="back" onClick={onBack}>← All markets</button>
      <div className="detail-head">
        <h1>{market.question}</h1>
        <div className="meta">
          <span className={`status ${status}`}>
            {status === 'resolved'
              ? market.winner === 1
                ? 'Resolved: YES won'
                : 'Resolved: NO won'
              : status === 'ended'
                ? 'Ended — awaiting resolution'
                : 'Open'}
          </span>
          <span>Ends {formatEndDate(market.endTime)} ({timeLeft(market.endTime)})</span>
          <span>Vol {formatLamportsShort(market.volumeLamports)}</span>
        </div>
      </div>

      {ctx && (
        <div className="card cg-context">
          <h3 style={{ margin: '0 0 6px' }}>Resolution context · live</h3>
          <div className="kv">
            <span>{ctx.coin.symbol} price now</span>
            <span>{formatUsd(ctx.coin.priceUsd)}</span>
          </div>
          <p className="small muted" style={{ margin: '8px 0 0' }}>{ctx.text}</p>
          <p className="cg-attrib">Data by CoinGecko API</p>
        </div>
      )}

      {notice && (
        <div className={`notice ${notice.kind}`}>
          {notice.text}{' '}
          {notice.sig && (
            <a href={txUrl(notice.sig)} target="_blank" rel="noreferrer">
              View on Solana Explorer ↗
            </a>
          )}
        </div>
      )}

      <div className="detail-grid">
        <div>
          <div className="card">
            <div className="big-price">
              <div className="price-pill yes">
                YES <b>{formatPrice(yp)}</b>
                <div className="small">1 share pays 1 SOL if YES wins</div>
              </div>
              <div className="price-pill no">
                NO <b>{formatPrice(np)}</b>
                <div className="small">1 share pays 1 SOL if NO wins</div>
              </div>
            </div>
            <div className="price-bar">
              <div className="fill-yes" style={{ width: `${yp * 100}%` }} />
            </div>
            <div className="kv"><span>Market address</span><span><a href={addressUrl(market.pubkey)} target="_blank" rel="noreferrer">{market.pubkey.slice(0, 8)}…{market.pubkey.slice(-8)}</a></span></div>
            <div className="kv"><span>Creator</span><span><a href={addressUrl(market.creator)} target="_blank" rel="noreferrer">{market.creator.slice(0, 8)}…{market.creator.slice(-8)}</a></span></div>
            <div className="kv"><span>Market id</span><span>{market.id}</span></div>
            <div className="kv"><span>YES shares outstanding</span><span>{formatSol(market.qYes)} SOL</span></div>
            <div className="kv"><span>NO shares outstanding</span><span>{formatSol(market.qNo)} SOL</span></div>
            <div className="kv"><span>LMSR liquidity (b)</span><span>0.1 SOL</span></div>
          </div>

          {publicKey && position && (position.yesShares > 0 || position.noShares > 0 || market.resolved) && (
            <div className="card position-box">
              <h3 style={{ margin: '0 0 8px' }}>Your position</h3>
              <div className="kv"><span>YES shares</span><span>{formatSol(position.yesShares)} (≈ {formatSol(myYesValue)} SOL value)</span></div>
              <div className="kv"><span>NO shares</span><span>{formatSol(position.noShares)} (≈ {formatSol(myNoValue)} SOL value)</span></div>
              {market.resolved && winningShares > 0 && (
                <div style={{ marginTop: 12 }}>
                  <div className="small" style={{ marginBottom: 8 }}>
                    You hold {formatSol(winningShares)} winning shares — claimable {formatSol(winningShares)} SOL.
                  </div>
                  <button
                    className="btn block"
                    disabled={busy}
                    onClick={() =>
                      void run(async () => {
                        const r = await client.claim(pubkey);
                        return { signature: r.signature, extra: `Claimed ${formatSol(r.payoutLamports)} SOL.` };
                      })
                    }
                  >
                    Claim {formatSol(winningShares)} SOL
                  </button>
                </div>
              )}
              {market.resolved && winningShares === 0 && (
                <div className="small muted" style={{ marginTop: 8 }}>No winning shares in this market.</div>
              )}
            </div>
          )}
          {publicKey && position && position.yesShares === 0 && position.noShares === 0 && !market.resolved && (
            <div className="card position-box small muted">You hold no shares in this market yet.</div>
          )}
          {!publicKey && <div className="card position-box small muted">Connect a wallet to see your position and trade.</div>}
        </div>

        <div>
          <div className="card">
            {!market.resolved && !ended && (
              <>
                <div className="tabs">
                  <button className={`tab ${mode === 'buy' ? (outcome === 1 ? 'active-yes' : 'active-no') : ''}`} onClick={() => setMode('buy')}>
                    Buy
                  </button>
                  <button className={`tab ${mode === 'sell' ? (outcome === 1 ? 'active-yes' : 'active-no') : ''}`} onClick={() => setMode('sell')}>
                    Sell
                  </button>
                </div>
                <div className="tabs">
                  <button className={`tab ${outcome === 1 ? 'active-yes' : ''}`} onClick={() => setOutcome(1)}>YES {formatPrice(yp)}</button>
                  <button className={`tab ${outcome === 2 ? 'active-no' : ''}`} onClick={() => setOutcome(2)}>NO {formatPrice(np)}</button>
                </div>
                <div className="field">
                  <label>Shares (SOL payout if you win)</label>
                  <input
                    type="number"
                    min="0"
                    step="0.1"
                    value={sharesSol}
                    onChange={(e) => setSharesSol(e.target.value)}
                    placeholder="1"
                  />
                  <div className="hint">
                    You hold {formatSol(held)} {outcome === 1 ? 'YES' : 'NO'} shares. 1 share = 1 lamport of payout.
                  </div>
                </div>
                {preview && (
                  <div className="preview">
                    <div className="kv"><span>{preview.label}</span><span>{formatSol(preview.amount)} SOL</span></div>
                    <div className="kv"><span>Avg price / share</span><span>{formatPrice(preview.avg)}</span></div>
                    {mode === 'buy' && (
                      <div className="kv"><span>Max payout if you win</span><span>{formatSol(sharesLamports)} SOL</span></div>
                    )}
                  </div>
                )}
                <button
                  className={`btn block ${outcome === 1 ? 'yes' : 'no'}`}
                  disabled={busy || !publicKey || sharesLamports <= 0 || (mode === 'sell' && held < sharesLamports)}
                  onClick={doTrade}
                >
                  {busy ? 'Confirm in wallet…' : !publicKey ? 'Connect wallet to trade' : mode === 'buy' ? `Buy ${outcome === 1 ? 'YES' : 'NO'}` : `Sell ${outcome === 1 ? 'YES' : 'NO'}`}
                </button>
                {mode === 'sell' && held < sharesLamports && sharesLamports > 0 && (
                  <div className="hint" style={{ color: 'var(--no)', marginTop: 8 }}>You hold fewer shares than that.</div>
                )}
              </>
            )}
            {ended && !market.resolved && (
              <div>
                <p className="muted">Trading has ended. Waiting for the creator to resolve this market.</p>
                {isCreator && (
                  <>
                    <div className="field">
                      <label>Winning outcome</label>
                      <select value={resolveWinner} onChange={(e) => setResolveWinner(Number(e.target.value) as Outcome)}>
                        <option value={1}>YES won</option>
                        <option value={2}>NO won</option>
                      </select>
                    </div>
                    <button
                      className="btn block"
                      disabled={busy}
                      onClick={() =>
                        void run(async () => {
                          const r = await client.resolve(pubkey, resolveWinner);
                          return { signature: r.signature, extra: `Resolved: ${resolveWinner === 1 ? 'YES' : 'NO'} won.` };
                        })
                      }
                    >
                      Resolve market
                    </button>
                  </>
                )}
                {!isCreator && <p className="small muted">Only the creator can resolve this market.</p>}
              </div>
            )}
            {market.resolved && (
              <p className="muted">
                Resolved: <b style={{ color: 'var(--text)' }}>{market.winner === 1 ? 'YES' : 'NO'} won.</b>
                {publicKey ? ' Claim your winnings from your position panel.' : ' Connect your wallet to claim winnings.'}
              </p>
            )}
          </div>
          <div className="card" style={{ marginTop: 14 }}>
            <h3 style={{ margin: '0 0 8px' }}>How it works</h3>
            <p className="small muted" style={{ margin: 0 }}>
              Prices come from an on-chain LMSR automated market maker (b = 0.1 SOL).
              Shares cost more as you buy and pay out 1 SOL each if their side wins.
              Devnet only — no real SOL.
            </p>
            <p className="small muted">
              Network: Devnet · RPC: {connection.rpcEndpoint}
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
