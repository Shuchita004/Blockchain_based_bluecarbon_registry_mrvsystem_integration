// src/hooks/useWallet.js
// ─────────────────────────────────────────────────────────────────────────────
// React hook that manages MetaMask wallet state across the whole app.
// Use this in any component that needs wallet address or connection status.
//
// Usage:
//   const { address, isConnected, connect, disconnect, chainId } = useWallet();
// ─────────────────────────────────────────────────────────────────────────────

import { useState, useEffect, useCallback } from "react";
import { connectWallet, getConnectedAddress, switchNetwork } from "../lib/blockchain";

const TARGET_CHAIN_ID = 80001; // Mumbai testnet (change to 137 for Polygon mainnet, 31337 for localhost)

export function useWallet() {
  const [address,     setAddress]     = useState(null);
  const [chainId,     setChainId]     = useState(null);
  const [isConnected, setIsConnected] = useState(false);
  const [isConnecting,setIsConnecting]= useState(false);
  const [error,       setError]       = useState(null);

  const isCorrectNetwork = chainId === TARGET_CHAIN_ID || chainId === 31337;

  // ── Auto-reconnect on page load ───────────────────────────────────────────
  useEffect(() => {
    (async () => {
      const addr = await getConnectedAddress();
      if (addr) {
        setAddress(addr);
        setIsConnected(true);
        const chainHex = await window.ethereum?.request({ method: "eth_chainId" });
        setChainId(chainHex ? parseInt(chainHex, 16) : null);
      }
    })();
  }, []);

  // ── Listen for MetaMask account/chain changes ────────────────────────────
  useEffect(() => {
    if (!window.ethereum) return;

    const onAccountsChanged = (accounts) => {
      if (accounts.length === 0) {
        setAddress(null);
        setIsConnected(false);
      } else {
        setAddress(accounts[0]);
        setIsConnected(true);
      }
    };

    const onChainChanged = (chainHex) => {
      setChainId(parseInt(chainHex, 16));
    };

    window.ethereum.on("accountsChanged", onAccountsChanged);
    window.ethereum.on("chainChanged",    onChainChanged);

    return () => {
      window.ethereum.removeListener("accountsChanged", onAccountsChanged);
      window.ethereum.removeListener("chainChanged",    onChainChanged);
    };
  }, []);

  // ── Connect ───────────────────────────────────────────────────────────────
  const connect = useCallback(async () => {
    setIsConnecting(true);
    setError(null);
    try {
      await switchNetwork(TARGET_CHAIN_ID);
      const { address: addr } = await connectWallet();
      setAddress(addr);
      setIsConnected(true);
      const chainHex = await window.ethereum.request({ method: "eth_chainId" });
      setChainId(parseInt(chainHex, 16));
    } catch (err) {
      setError(err.message);
    } finally {
      setIsConnecting(false);
    }
  }, []);

  // ── Disconnect (MetaMask doesn't truly disconnect, just clear state) ──────
  const disconnect = useCallback(() => {
    setAddress(null);
    setIsConnected(false);
  }, []);

  return {
    address,
    chainId,
    isConnected,
    isConnecting,
    isCorrectNetwork,
    error,
    connect,
    disconnect,
    shortAddress: address ? `${address.slice(0, 6)}...${address.slice(-4)}` : null,
  };
}
