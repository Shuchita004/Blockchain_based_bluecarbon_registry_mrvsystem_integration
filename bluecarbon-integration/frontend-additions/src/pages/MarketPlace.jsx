// src/pages/MarketPlace.jsx  ← REPLACE YOUR EXISTING FILE
// ─────────────────────────────────────────────────────────────────────────────
// Marketplace now:
//   1. Loads projects from real backend API
//   2. Connects MetaMask wallet
//   3. On "Buy": calls blockchain transferCredits(), then records in backend
// ─────────────────────────────────────────────────────────────────────────────

import React, { useEffect, useMemo, useState } from "react";
import { FaSearch } from "react-icons/fa";
import { getApprovedProjects } from "../api/projects";
import { buyCredits }           from "../api/transactions";
import { useWallet }            from "../hooks/useWallet";
import { transferCredits }      from "../lib/blockchain";

// ── Product Card ─────────────────────────────────────────────────────────────
function ProductCard({ p, onBuy }) {
  return (
    <div className="bg-white rounded-2xl shadow overflow-hidden">
      <div className="h-40 bg-slate-100">
        {p.image
          ? <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
          : <div className="w-full h-full flex items-center justify-center text-gray-400">No Image</div>
        }
      </div>

      <div className="p-4 text-gray-900">
        <h3 className="text-lg font-semibold">{p.name}</h3>
        <div className="text-xs text-gray-600">{p.ecosystem} • {p.area} ha</div>

        <div className="mt-3 grid grid-cols-2 gap-3">
          <div className="p-3 bg-gray-50 rounded text-sm text-gray-800">
            Credits<br /><strong>{(p.carbonCredits ?? 0).toLocaleString()}</strong>
          </div>
          <div className="p-3 bg-gray-50 rounded text-sm text-gray-800">
            Price / credit<br /><strong>{p.pricePerCredit ?? 10} MATIC</strong>
          </div>
        </div>

        <div className="mt-4 flex gap-2">
          <button onClick={() => onBuy(p)} className="flex-1 bg-emerald-700 text-white py-2 rounded">
            Buy
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Main Page ─────────────────────────────────────────────────────────────────
export default function MarketplacePage() {
  const { address, isConnected, connect, isConnecting, shortAddress } = useWallet();

  const [projects, setProjects] = useState([]);
  const [loading,  setLoading]  = useState(true);
  const [query,    setQuery]    = useState("");
  const [sortBy,   setSortBy]   = useState("relevance");
  const [page,     setPage]     = useState(1);
  const pageSize = 6;

  // ── Load projects from backend ─────────────────────────────────────────────
  useEffect(() => {
    (async () => {
      try {
        const res = await getApprovedProjects();
        setProjects(res.data);
      } catch (err) {
        console.error("Failed to load projects:", err);
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  // ── Filter + sort ──────────────────────────────────────────────────────────
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    let res = [...projects];
    if (q) res = res.filter(p =>
      (p.name || "").toLowerCase().includes(q) ||
      (p.ecosystem || "").toLowerCase().includes(q)
    );
    if (sortBy === "price-asc")     res.sort((a, b) => (a.pricePerCredit || 10) - (b.pricePerCredit || 10));
    if (sortBy === "price-desc")    res.sort((a, b) => (b.pricePerCredit || 10) - (a.pricePerCredit || 10));
    if (sortBy === "credits-desc")  res.sort((a, b) => (b.carbonCredits || 0) - (a.carbonCredits || 0));
    return res;
  }, [projects, query, sortBy]);

  const pages = Math.max(1, Math.ceil(filtered.length / pageSize));
  const shown = filtered.slice((page - 1) * pageSize, page * pageSize);

  // ── Buy modal state ────────────────────────────────────────────────────────
  const [selected,  setSelected]  = useState(null);
  const [quantity,  setQuantity]  = useState(1);
  const [buying,    setBuying]    = useState(false);
  const [buyStatus, setBuyStatus] = useState(null); // { success, txHash, error }

  function openBuy(lot)  { setSelected(lot); setQuantity(1); setBuyStatus(null); }
  function closeBuy()    { setSelected(null); setBuyStatus(null); }

  // ── Buy handler — blockchain first, then backend ───────────────────────────
  async function confirmPurchase(e) {
    e.preventDefault();
    if (!isConnected) { await connect(); return; }

    setBuying(true);
    setBuyStatus(null);

    try {
      let txHash = null;

      // Step 1: Blockchain transaction (if project has on-chain ID)
      if (selected.onChainProjectId) {
        const result = await transferCredits(
          address,                      // recipient = buyer's own wallet (they get the tokens)
          selected.onChainProjectId,
          quantity
        );
        txHash = result.txHash;
      }

      // Step 2: Record in backend MongoDB
      await buyCredits(selected._id, quantity, txHash, address);

      // Step 3: Update local state
      setProjects(prev => prev.map(p =>
        p._id === selected._id
          ? { ...p, carbonCredits: (p.carbonCredits || 0) - quantity }
          : p
      ));

      setBuyStatus({
        success: true,
        txHash,
        message: `Successfully bought ${quantity} credits!`
      });
    } catch (err) {
      setBuyStatus({ success: false, error: err.message });
    } finally {
      setBuying(false);
    }
  }

  // ── Render ─────────────────────────────────────────────────────────────────
  return (
    <div className="min-h-screen bg-transparent pb-12 text-gray-900">
      <div className="max-w-7xl mx-auto px-4 pt-8">

        {/* Header row */}
        <div className="flex items-center justify-between gap-4 flex-wrap">
          <div>
            <h1 className="text-3xl font-bold text-gray-900">Marketplace</h1>
            <p className="text-gray-700 mt-1">Buy verified blue carbon credits.</p>
          </div>

          <div className="flex items-center gap-3 flex-wrap">
            {/* Search */}
            <div className="relative w-64">
              <span className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-600"><FaSearch /></span>
              <input
                value={query}
                onChange={(e) => { setQuery(e.target.value); setPage(1); }}
                placeholder="Search projects..."
                className="pl-10 pr-3 py-2 border rounded w-full bg-white text-gray-900"
              />
            </div>

            {/* Sort */}
            <select
              className="px-3 py-2 border rounded bg-white text-gray-900"
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
            >
              <option value="relevance">Relevance</option>
              <option value="price-asc">Price ↑</option>
              <option value="price-desc">Price ↓</option>
              <option value="credits-desc">Credits ↓</option>
            </select>

            {/* Wallet button */}
            <button
              onClick={connect}
              disabled={isConnecting}
              className={`px-4 py-2 rounded font-medium text-sm ${
                isConnected
                  ? "bg-emerald-100 text-emerald-700 border border-emerald-300"
                  : "bg-emerald-700 text-white"
              }`}
            >
              {isConnecting ? "Connecting..." : isConnected ? `🟢 ${shortAddress}` : "Connect Wallet"}
            </button>
          </div>
        </div>

        {/* Grid */}
        {loading ? (
          <div className="mt-12 text-center text-gray-500">Loading projects...</div>
        ) : (
          <>
            <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
              {shown.map(p => <ProductCard key={p._id} p={p} onBuy={openBuy} />)}
              {shown.length === 0 && (
                <div className="col-span-3 text-center text-gray-500 py-16">No projects found.</div>
              )}
            </div>

            {/* Pagination */}
            {pages > 1 && (
              <div className="mt-8 flex items-center justify-center gap-3">
                <button disabled={page === 1} onClick={() => setPage(p => p - 1)} className="px-3 py-2 border rounded bg-white">Prev</button>
                <div>Page {page} of {pages}</div>
                <button disabled={page === pages} onClick={() => setPage(p => p + 1)} className="px-3 py-2 border rounded bg-white">Next</button>
              </div>
            )}
          </>
        )}
      </div>

      {/* Buy Modal */}
      {selected && (
        <div className="fixed inset-0 z-50 flex items-center justify-center">
          <div className="absolute inset-0 bg-black/40" onClick={closeBuy}></div>
          <div className="relative bg-white rounded-lg shadow-lg w-full max-w-md mx-4 p-6 text-gray-900">
            <div className="flex justify-between items-start mb-4">
              <div>
                <h3 className="text-lg font-semibold">{selected.name}</h3>
                <div className="text-sm text-gray-600">{selected.ecosystem}</div>
              </div>
              <button onClick={closeBuy} className="text-gray-400 hover:text-gray-600">✕</button>
            </div>

            {/* Success state */}
            {buyStatus?.success ? (
              <div className="text-center py-4">
                <div className="text-4xl mb-2">✅</div>
                <div className="font-semibold text-emerald-700">{buyStatus.message}</div>
                {buyStatus.txHash && (
                  <div className="mt-2 text-xs text-gray-500 break-all">
                    Tx: {buyStatus.txHash}
                  </div>
                )}
                <button onClick={closeBuy} className="mt-4 px-6 py-2 bg-emerald-700 text-white rounded">
                  Done
                </button>
              </div>
            ) : (
              <form onSubmit={confirmPurchase}>
                <div className="flex items-center gap-3 mb-4">
                  <label className="text-sm text-gray-700">Credits to buy</label>
                  <input
                    type="number"
                    min="1"
                    max={selected.carbonCredits}
                    value={quantity}
                    onChange={(e) => setQuantity(Number(e.target.value))}
                    className="px-3 py-2 border rounded w-28 text-gray-900"
                  />
                  <span className="text-sm text-gray-500">/ {(selected.carbonCredits || 0).toLocaleString()} available</span>
                </div>

                <div className="p-3 bg-gray-50 rounded mb-4 text-sm">
                  Total: <strong>{quantity * (selected.pricePerCredit || 10)} MATIC</strong>
                </div>

                {buyStatus?.error && (
                  <div className="mb-3 p-2 bg-red-50 text-red-600 rounded text-sm">
                    {buyStatus.error}
                  </div>
                )}

                {!isConnected && (
                  <div className="mb-3 p-2 bg-amber-50 text-amber-700 rounded text-sm">
                    Connect your MetaMask wallet to buy credits.
                  </div>
                )}

                <div className="flex gap-2 justify-end">
                  <button type="button" onClick={closeBuy} className="px-4 py-2 border rounded">Cancel</button>
                  <button
                    type="submit"
                    disabled={buying}
                    className="px-4 py-2 bg-emerald-700 text-white rounded disabled:opacity-50"
                  >
                    {buying ? "Processing..." : isConnected ? "Confirm Purchase" : "Connect Wallet to Buy"}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
