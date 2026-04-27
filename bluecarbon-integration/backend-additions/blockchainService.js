// src/services/blockchainService.js
// ─────────────────────────────────────────────────────────────────────────────
// Bridge between the Node.js backend and the deployed smart contracts.
// Import this service in any controller that needs to read/write blockchain.
//
// SETUP:
//   1. Run: npm install ethers
//   2. Copy artifacts/deployments/localhost.json (or mumbai.json) from the
//      blockchain folder into backend/src/config/deployment.json
//   3. Add to your .env:
//        BACKEND_PRIVATE_KEY=<minter wallet private key>
//        RPC_URL=http://127.0.0.1:8545   (or Mumbai RPC)
// ─────────────────────────────────────────────────────────────────────────────

import { ethers } from "ethers";
import { readFileSync } from "fs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";

const __dirname = dirname(fileURLToPath(import.meta.url));

// Load ABI + addresses from the deployment manifest written by deploy.js
let deployment;
try {
  const raw = readFileSync(
    join(__dirname, "../config/deployment.json"),
    "utf8"
  );
  deployment = JSON.parse(raw);
} catch {
  console.warn(
    "⚠️  blockchainService: deployment.json not found. " +
    "Deploy contracts first and copy the manifest to src/config/deployment.json"
  );
  deployment = null;
}

// ── Provider & signer ────────────────────────────────────────────────────────
function getProvider() {
  const rpc = process.env.RPC_URL || "http://127.0.0.1:8545";
  return new ethers.JsonRpcProvider(rpc);
}

function getSigner() {
  const provider = getProvider();
  const key = process.env.BACKEND_PRIVATE_KEY;
  if (!key) throw new Error("BACKEND_PRIVATE_KEY not set in .env");
  return new ethers.Wallet(key, provider);
}

// ── Contract instances ───────────────────────────────────────────────────────
function getTokenContract(signerOrProvider) {
  if (!deployment) throw new Error("deployment.json not loaded");
  const { address, abi } = deployment.contracts.BlueCarbonToken;
  return new ethers.Contract(address, abi, signerOrProvider);
}

function getRegistryContract(signerOrProvider) {
  if (!deployment) throw new Error("deployment.json not loaded");
  const { address, abi } = deployment.contracts.ProjectRegistry;
  return new ethers.Contract(address, abi, signerOrProvider);
}

// ═══════════════════════════════════════════════════════════════════════════
// PROJECT REGISTRY FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Register a project on-chain after it's saved in MongoDB.
 * Called by projectController.createProject()
 *
 * @param {string} metadataCID  IPFS CID of project metadata JSON
 * @returns {object}  { onChainProjectId, txHash }
 */
export async function registerProjectOnChain(metadataCID) {
  const signer   = getSigner();
  const registry = getRegistryContract(signer);

  const tx       = await registry.registerProject(metadataCID);
  const receipt  = await tx.wait();

  // Parse ProjectRegistered event to get the on-chain ID
  const event = receipt.logs
    .map((log) => { try { return registry.interface.parseLog(log); } catch { return null; } })
    .find((e) => e?.name === "ProjectRegistered");

  const onChainProjectId = event ? event.args.projectId.toString() : null;

  return { onChainProjectId, txHash: receipt.hash };
}

/**
 * Approve a project on-chain (called after admin approves in MongoDB).
 * Status 1 = Approved in ProjectRegistry enum.
 *
 * @param {string|number} onChainProjectId
 */
export async function approveProjectOnChain(onChainProjectId) {
  const signer   = getSigner();
  const registry = getRegistryContract(signer);
  const tx       = await registry.updateProjectStatus(onChainProjectId, 1); // Approved
  const receipt  = await tx.wait();
  return { txHash: receipt.hash };
}

/**
 * Reject a project on-chain.
 * Status 2 = Rejected in ProjectRegistry enum.
 */
export async function rejectProjectOnChain(onChainProjectId) {
  const signer   = getSigner();
  const registry = getRegistryContract(signer);
  const tx       = await registry.updateProjectStatus(onChainProjectId, 2); // Rejected
  const receipt  = await tx.wait();
  return { txHash: receipt.hash };
}

// ═══════════════════════════════════════════════════════════════════════════
// MINT FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Mint carbon credits to a developer wallet after verifier approval.
 *
 * @param {string} recipientWallet  Developer's Ethereum wallet address
 * @param {string|number} onChainProjectId  Token ID = project ID on-chain
 * @param {number} amount           Number of credits (1 = 1 tonne CO2e)
 * @param {string} mrvCID           IPFS CID of the MRV document
 * @returns {object} { txHash, blockNumber }
 */
export async function mintCredits(recipientWallet, onChainProjectId, amount, mrvCID) {
  const signer = getSigner();
  const token  = getTokenContract(signer);

  const tx      = await token.mintCredits(recipientWallet, onChainProjectId, amount, mrvCID);
  const receipt = await tx.wait();

  return { txHash: receipt.hash, blockNumber: receipt.blockNumber };
}

// ═══════════════════════════════════════════════════════════════════════════
// TRANSACTION / BUY CREDITS FUNCTIONS
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Get on-chain token balance for a wallet + project.
 * Use this to validate a buyer actually holds credits before retiring.
 *
 * @param {string} walletAddress
 * @param {string|number} onChainProjectId
 * @returns {string} balance as string (BigInt formatted)
 */
export async function getTokenBalance(walletAddress, onChainProjectId) {
  const provider = getProvider();
  const token    = getTokenContract(provider);
  const balance  = await token.balanceOf(walletAddress, onChainProjectId);
  return balance.toString();
}

/**
 * Get circulating supply for a project (minted minus retired).
 *
 * @param {string|number} onChainProjectId
 * @returns {string}
 */
export async function getCirculatingSupply(onChainProjectId) {
  const provider = getProvider();
  const token    = getTokenContract(provider);
  const supply   = await token.circulatingSupply(onChainProjectId);
  return supply.toString();
}

/**
 * Listen for CreditsMinted events and call a handler.
 * Use this in server.js to keep MongoDB in sync with on-chain state.
 *
 * @param {Function} handler  Called with (projectId, recipient, amount, ipfsCID)
 */
export function listenForMintEvents(handler) {
  const provider = getProvider();
  const token    = getTokenContract(provider);

  token.on("CreditsMinted", (projectId, recipient, amount, ipfsCID, event) => {
    handler({
      projectId:  projectId.toString(),
      recipient,
      amount:     amount.toString(),
      ipfsCID,
      txHash:     event.log.transactionHash,
    });
  });

  console.log("🔗  Listening for CreditsMinted events on-chain...");
}

/**
 * Listen for CreditsRetired events and call a handler.
 *
 * @param {Function} handler  Called with (projectId, holder, amount, reason)
 */
export function listenForRetireEvents(handler) {
  const provider = getProvider();
  const token    = getTokenContract(provider);

  token.on("CreditsRetired", (projectId, holder, amount, retirementReason, event) => {
    handler({
      projectId:  projectId.toString(),
      holder,
      amount:     amount.toString(),
      retirementReason,
      txHash:     event.log.transactionHash,
    });
  });

  console.log("🔗  Listening for CreditsRetired events on-chain...");
}

/**
 * Listen for MintRequestResolved events and auto-mint credits on approval.
 * Wire this up in server.js after startup.
 *
 * @param {Function} onApproved  Called with { requestId, projectId, txHash }
 */
export function listenForMintRequestResolved(onApproved) {
  const provider = getProvider();
  const registry = getRegistryContract(provider);

  registry.on(
    "MintRequestResolved",
    async (requestId, projectId, approved, resolvedBy, event) => {
      if (!approved) return;

      try {
        // Fetch request details to get amount + developer wallet
        const req = await registry.getMintRequest(requestId);
        const project = await registry.getProject(projectId);

        // Mint on token contract
        const { txHash } = await mintCredits(
          project.developer,
          projectId.toString(),
          Number(req.amount),
          req.mrvCID
        );

        console.log(`✅  Auto-minted ${req.amount} credits for project ${projectId} — tx: ${txHash}`);
        if (onApproved) onApproved({ requestId: requestId.toString(), projectId: projectId.toString(), txHash });
      } catch (err) {
        console.error("❌  Auto-mint failed:", err.message);
      }
    }
  );

  console.log("🔗  Listening for MintRequestResolved events...");
}

export default {
  registerProjectOnChain,
  approveProjectOnChain,
  rejectProjectOnChain,
  mintCredits,
  getTokenBalance,
  getCirculatingSupply,
  listenForMintEvents,
  listenForRetireEvents,
  listenForMintRequestResolved,
};
