import { useCallback, useEffect, useMemo, useState } from 'react';
import { ConnectionProvider, WalletProvider, useConnection, useWallet } from '@solana/wallet-adapter-react';
import { WalletModalProvider, WalletMultiButton } from '@solana/wallet-adapter-react-ui';
import { PhantomWalletAdapter } from '@solana/wallet-adapter-phantom';
import { SolflareWalletAdapter } from '@solana/wallet-adapter-solflare';
import { Connection } from '@solana/web3.js';
import '@solana/wallet-adapter-react-ui/styles.css';
import { createMarketClient, shouldUseMock } from './lib/marketClient';
import type { Market, MarketClient } from './lib/marketClient';
import { formatSol } from './lib/lmsr';
import { MarketCard } from './components/MarketCard';
import { MarketDetail } from './components/MarketDetail';
import { CreateMarket } from './components/CreateMarket';
import { PricePanel } from './components/PricePanel';

const RPC_URL = import.meta.env.VITE_RPC_URL as string | undefined;
const ENDPOINT = RPC_URL && RPC_URL.trim() !== '' ? RPC_URL : 'https://api.devnet.solana.com';
const USE_MOCK = shouldUseMock();

type View = { name: 'list' } | { name: 'detail'; pubkey: string } | { name: 'create' };

function Shell() {
  const { connection } = useConnection();
  const wallet = useWallet();
  const [view, setView] = useState<View>({ name: 'list' });
  const [markets, setMarkets] = useState<Market[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const [mockBalance, setMockBalance] = useState<number | null>(null);

  const client: MarketClient = useMemo(
    () =>
      createMarketClient(
        {
          connection: connection as Connection,
          wallet: wallet.publicKey
            ? { publicKey: wallet.publicKey, sendTransaction: wallet.sendTransaction }
            : null,
        },
        USE_MOCK,
      ),
    // Recreate when wallet connects/disconnects; connection is stable.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [wallet.publicKey?.toBase58(), wallet.connected, refreshTick],
  );

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      setMarkets(await client.listMarkets());
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setLoading(false);
    }
  }, [client]);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (client.source === 'mock' && wallet.publicKey) {
      try {
        const bal = (client as unknown as { getMockBalance?: () => number }).getMockBalance?.();
        setMockBalance(typeof bal === 'number' ? bal : null);
      } catch {
        setMockBalance(null);
      }
    } else {
      setMockBalance(null);
    }
  }, [client, wallet.publicKey, refreshTick]);

  const bump = () => setRefreshTick((t) => t + 1);

  return (
    <div className="app">
      <header className="header">
        <div className="logo" onClick={() => setView({ name: 'list' })}>
          Crowd<span>Markets</span>
        </div>
        <span className="net-badge">Solana Devnet</span>
        {client.source === 'mock' && <span className="mock-badge">MOCK MODE · demo data</span>}
        <div className="spacer" />
        {mockBalance !== null && (
          <span className="demo-balance">Demo balance: {formatSol(mockBalance)} SOL</span>
        )}
        <WalletMultiButton />
      </header>

      {client.source === 'mock' && view.name === 'list' && (
        <div className="notice">
          Demo mode: markets below are mock data running entirely in your browser (no program
          deployed yet, no real SOL moves). Connect Phantom or Solflare to trade with 10 demo SOL.
          The live on-chain client ships once the program ID + IDL land.
        </div>
      )}

      {view.name === 'list' && (
        <>
          <PricePanel />
          <div className="toolbar">
            <h2>Prediction markets</h2>
            <div className="spacer" style={{ flex: 1 }} />
            <button className="btn secondary" onClick={() => { load(); }}>
              Refresh
            </button>
            <button className="btn" onClick={() => setView({ name: 'create' })}>
              + Create market
            </button>
          </div>
          {loading && <div className="loading">Loading markets…</div>}
          {error && <div className="notice err">{error}</div>}
          {!loading && !error && markets.length === 0 && (
            <div className="empty">No markets yet. Be the first to create one.</div>
          )}
          <div className="grid">
            {markets.map((m) => (
              <MarketCard key={m.pubkey} market={m} onOpen={(pubkey) => setView({ name: 'detail', pubkey })} />
            ))}
          </div>
        </>
      )}

      {view.name === 'detail' && (
        <MarketDetail
          client={client}
          pubkey={view.pubkey}
          onBack={() => setView({ name: 'list' })}
          onChanged={bump}
        />
      )}

      {view.name === 'create' && (
        <CreateMarket
          client={client}
          onCreated={(pubkey) => setView({ name: 'detail', pubkey })}
          onCancel={() => setView({ name: 'list' })}
        />
      )}

      <footer className="footer">
        <span>
          CrowdMarkets · Solana Foundation Perps &amp; Prediction Markets hackathon · Devnet only
        </span>
        <span className="mono">
          Data source: {client.source === 'mock' ? 'Mock (in-browser demo)' : 'On-chain (devnet)'}
        </span>
      </footer>
    </div>
  );
}

export default function App() {
  const wallets = useMemo(
    () => [new PhantomWalletAdapter(), new SolflareWalletAdapter()],
    [],
  );
  return (
    <ConnectionProvider endpoint={ENDPOINT}>
      <WalletProvider wallets={wallets} autoConnect>
        <WalletModalProvider>
          <Shell />
        </WalletModalProvider>
      </WalletProvider>
    </ConnectionProvider>
  );
}
