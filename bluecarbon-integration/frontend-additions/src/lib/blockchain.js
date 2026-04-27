// src/lib/blockchain.js
// ─────────────────────────────────────────────────────────────────────────────
// Frontend blockchain utility. Handles:
//   - MetaMask wallet connection
//   - Reading contract state (balances, supply)
//   - Writing to contracts (buy/transfer credits, retire credits)
//
// SETUP:
//   1. Run: npm install ethers
//   2. After deploying contracts, copy artifacts/deployments/localhost.json
//      (or mumbai.json) into your frontend as src/config/deployment.json
// ─────────────────────────────────────────────────────────────────────────────

import { ethers } from "ethers";

// Import the deployment manifest (copy from blockchain/artifacts/deployments/)
// Vite: make sure the JSON is in src/config/ and imported like below
let deployment = null;
try {
  // Dynamic import so the app doesn't crash if file is missing
  const mod = await import("../config/deployment.json");
  deployment = mod.default;
} catch {
  console.warn("⚠️  deployment.json not found in src/config/. Deploy contracts first.");
}

// ── Wallet connection ─────────────────────────────────────────────────────────

/**
 * Connect MetaMask wallet and return { provider, signer, address }
 */
export async function connectWallet() {
  if (!window.ethereum) {
    throw new Error("MetaMask not installed. Please install it from metamask.io");
  }

  const provider = new ethers.BrowserProvider(window.ethereum);
  await provider.send("eth_requestAccounts", []);
  const signer  = await provider.getSigner();
  const address = await signer.getAddress();

  return { provider, signer, address };
}

/**
 * Get currently connected wallet address (without prompting).
 * Returns null if not connected.
 */
export async function getConnectedAddress() {
  if (!window.ethereum) return null;
  try {
    const accounts = await window.ethereum.request({ method: "eth_accounts" });
    return accounts[0] || null;
  } catch {
    return null;
  }
}

/**
 * Switch MetaMask to the correct network.
 * chainId 80001 = Mumbai testnet, 137 = Polygon mainnet, 31337 = Hardhat localhost
 */
export async function switchNetwork(chainId = 80001) {
  if (!window.ethereum) return;
  try {
    await window.ethereum.request({
      method: "wallet_switchEthereumChain",
      params: [{ chainId: "0x" + chainId.toString(16) }],
    });
  } catch (err) {
    if (err.code === 4902) {
      // Network not in MetaMask — add Mumbai automatically
      await window.ethereum.request({
        method: "wallet_addEthereumChain",
        params: [{
          chainId:         "0x13881",
          chainName:       "Polygon Mumbai Testnet",
          nativeCurrency:  { name: "MATIC", symbol: "MATIC", decimals: 18 },
          rpcUrls:         ["https://rpc-mumbai.maticvigil.com"],
          blockExplorerUrls: ["https://mumbai.polygonscan.com"],
        }],
      });
    }
  }
}

// ── Contract helpers ──────────────────────────────────────────────────────────

function getContracts(signer) {
  if (!deployment) throw new Error("deployment.json not loaded");

  const token = new ethers.Contract(
    deployment.contracts.BlueCarbonToken.address,
    deployment.contracts.BlueCarbonToken.abi,
    signer
  );

  const registry = new ethers.Contract(
    deployment.contracts.ProjectRegistry.address,
    deployment.contracts.ProjectRegistry.abi,
    signer
  );

  return { token, registry };
}

// ── READ functions (no gas) ───────────────────────────────────────────────────

/**
 * Get token balance for a wallet and project.
 * @param {string} walletAddress
 * @param {string|number} onChainProjectId
 */
export async function getCreditBalance(walletAddress, onChainProjectId) {
  const { signer } = await connectWallet();
  const { token }  = getContracts(signer);
  const balance    = await token.balanceOf(walletAddress, onChainProjectId);
  return Number(balance);
}

/**
 * Get circulating supply for a project.
 */
export async function getCirculatingSupply(onChainProjectId) {
  const { signer } = await connectWallet();
  const { token }  = getContracts(signer);
  const supply     = await token.circulatingSupply(onChainProjectId);
  return Number(supply);
}

// ── WRITE functions (require wallet signature) ────────────────────────────────

/**
 * Transfer carbon credits from buyer wallet to project developer wallet.
 * This is called when a user clicks "Buy" in the Marketplace.
 *
 * NOTE: The buyer must already hold the credits (tokens) in their wallet.
 *       For a marketplace purchase flow, credits are minted to the developer,
 *       then transferred to the buyer here.
 *
 * @param {string} toAddress         Recipient wallet
 * @param {string|number} projectId  On-chain project ID (= token ID)
 * @param {number} amount            Number of credits to transfer
 * @returns {object} { txHash }
 */
export async function transferCredits(toAddress, projectId, amount) {
  const { signer, address } = await connectWallet();
  const { token }           = getContracts(signer);

  const tx      = await token.safeTransferFrom(address, toAddress, projectId, amount, "0x");
  const receipt = await tx.wait();

  return { txHash: receipt.hash };
}

/**
 * Retire (permanently burn) carbon credits to offset emissions.
 * Called from Company Dashboard "Retire Credits" button.
 *
 * @param {string|number} projectId  On-chain project ID
 * @param {number} amount            Credits to retire
 * @param {string} reason            Reason for retirement (e.g. "2024 Annual Offset")
 * @returns {object} { txHash }
 */
export async function retireCredits(projectId, amount, reason) {
  const { signer } = await connectWallet();
  const { token }  = getContracts(signer);

  const tx      = await token.retireCredits(projectId, amount, reason);
  const receipt = await tx.wait();

  return { txHash: receipt.hash };
}

/**
 * Request minting of credits for an approved project.
 * Called by project developer after uploading MRV report.
 *
 * @param {string|number} projectId  On-chain project ID
 * @param {number} amount            Credits to mint
 * @param {string} mrvCID            IPFS CID of MRV document
 * @returns {object} { requestId, txHash }
 */
export async function requestMint(projectId, amount, mrvCID) {
  const { signer } = await connectWallet();
  const { registry } = getContracts(signer);

  const tx      = await registry.requestMint(projectId, amount, mrvCID);
  const receipt = await tx.wait();

  // Parse MintRequested event to get requestId
  const event = receipt.logs
    .map((log) => { try { return registry.interface.parseLog(log); } catch { return null; } })
    .find((e) => e?.name === "MintRequested");

  const requestId = event ? event.args.requestId.toString() : null;

  return { requestId, txHash: receipt.hash };
}

export default {
  connectWallet,
  getConnectedAddress,
  switchNetwork,
  getCreditBalance,
  getCirculatingSupply,
  transferCredits,
  retireCredits,
  requestMint,
};
