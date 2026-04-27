# Blue Carbon Chain — Full Stack Integration Guide

How to wire together the **Frontend (React/Vite)**, **Backend (Node.js/Express)**, and **Blockchain (Hardhat/Solidity)**.

---

## Folder map after integration

```
bluecarbon/
├── bluecarbonchain/          ← React frontend
│   └── src/
│       ├── api/
│       │   ├── projects.js   ← REPLACE with integration version
│       │   └── transactions.js ← REPLACE with integration version
│       ├── config/
│       │   └── deployment.json ← COPY from blockchain/artifacts/deployments/
│       ├── hooks/
│       │   └── useWallet.js  ← ADD NEW FILE
│       ├── lib/
│       │   └── blockchain.js ← ADD NEW FILE
│       └── pages/
│           └── MarketPlace.jsx ← REPLACE with integration version
│
├── BlueCarbon_backend/       ← Node.js backend
│   └── src/
│       ├── config/
│       │   └── deployment.json ← COPY from blockchain/artifacts/deployments/
│       ├── services/
│       │   └── blockchainService.js ← ADD NEW FILE
│       ├── controllers/
│       │   ├── projectController.js ← REPLACE
│       │   └── transactionController.js ← REPLACE
│       ├── models/
│       │   └── Project.js  ← REPLACE (adds blockchain fields)
│       └── server.js       ← REPLACE (adds event listeners)
│
└── bluecarbon-blockchain/    ← Hardhat contracts
    ├── contracts/
    ├── scripts/deploy.js
    └── artifacts/deployments/
        └── localhost.json    ← Generated after deploy — COPY to both above
```

---

## Step-by-Step Setup

### Step 1 — Install dependencies

**Backend:**
```bash
cd BlueCarbon_backend
npm install ethers
```

**Frontend:**
```bash
cd bluecarbonchain
npm install ethers
```

**Blockchain:**
```bash
cd bluecarbon-blockchain
npm install
```

---

### Step 2 — Configure backend .env

Add these to `BlueCarbon_backend/.env`:
```env
MONGO_URI=mongodb://localhost:27017/bluecarbon
JWT_SECRET=your_secret_here
PORT=5000

# Blockchain
RPC_URL=http://127.0.0.1:8545
BACKEND_PRIVATE_KEY=<private key of the MINTER wallet from Hardhat>
```

---

### Step 3 — Start local blockchain

```bash
cd bluecarbon-blockchain
npx hardhat node
```

This prints 20 test wallets with private keys. Copy the **first private key** as your `BACKEND_PRIVATE_KEY` in the backend `.env`.

---

### Step 4 — Deploy contracts

In a new terminal:
```bash
cd bluecarbon-blockchain
npx hardhat run scripts/deploy.js --network localhost
```

This creates: `artifacts/deployments/localhost.json`

---

### Step 5 — Copy deployment.json to both projects

```bash
# Copy to backend
cp bluecarbon-blockchain/artifacts/deployments/localhost.json \
   BlueCarbon_backend/src/config/deployment.json

# Copy to frontend
cp bluecarbon-blockchain/artifacts/deployments/localhost.json \
   bluecarbonchain/src/config/deployment.json
```

---

### Step 6 — Apply integration files

Copy the files from `bluecarbon-integration/`:

**Backend — new files:**
```
backend-additions/blockchainService.js  →  BlueCarbon_backend/src/services/blockchainService.js
```

**Backend — replace files:**
```
backend-additions/projectController.js  →  BlueCarbon_backend/src/controllers/projectController.js
backend-additions/transactionController.js → BlueCarbon_backend/src/controllers/transactionController.js
backend-additions/Project.js            →  BlueCarbon_backend/src/models/Project.js
backend-additions/server.js             →  BlueCarbon_backend/src/server.js
```

**Frontend — new files:**
```
frontend-additions/src/lib/blockchain.js  →  bluecarbonchain/src/lib/blockchain.js
frontend-additions/src/hooks/useWallet.js →  bluecarbonchain/src/hooks/useWallet.js
```

**Frontend — replace files:**
```
frontend-additions/src/api/projects.js      →  bluecarbonchain/src/api/projects.js
frontend-additions/src/api/transactions.js  →  bluecarbonchain/src/api/transactions.js
frontend-additions/src/pages/MarketPlace.jsx → bluecarbonchain/src/pages/MarketPlace.jsx
```

---

### Step 7 — Also add route for approved projects in backend

In `BlueCarbon_backend/src/routes/projectRoutes.js`, make sure you have:

```js
import { getApprovedProjects, getAllProjects, getMyProjects, createProject } from "../controllers/projectController.js";
import auth from "../middleware/auth.js";

router.get("/approved", getApprovedProjects);   // public — marketplace
router.get("/",         auth, getAllProjects);
router.get("/my",       auth, getMyProjects);
router.post("/",        auth, createProject);
```

And in `transactionRoutes.js`:
```js
router.get("/my", auth, getUserTransactions);
router.get("/",   auth, getAllTransactions);
```

---

### Step 8 — Start everything

Terminal 1 — Blockchain node:
```bash
cd bluecarbon-blockchain && npx hardhat node
```

Terminal 2 — Backend:
```bash
cd BlueCarbon_backend && npm run dev
```

Terminal 3 — Frontend:
```bash
cd bluecarbonchain && npm run dev
```

Open http://localhost:5173 and connect MetaMask to `localhost:8545` (Hardhat).

---

## How the Buy Flow Works (End to End)

```
User clicks Buy in Marketplace
        │
        ▼
useWallet.connect()  → MetaMask popup to connect wallet
        │
        ▼
transferCredits()  →  ERC-1155 safeTransferFrom on-chain (MetaMask signs)
        │
        ▼
tx confirmed  →  txHash returned
        │
        ▼
buyCredits() API call  →  POST /api/transactions/buy/:id
        │                  (sends amount + txHash + buyerWallet)
        ▼
Backend records in MongoDB  →  { tx } returned to frontend
        │
        ▼
UI shows success + txHash
```

---

## How the Project Approval Flow Works

```
Admin approves project in NCCR Dashboard
        │
        ▼
PUT /api/admin/projects/:id/status { action: "approve" }
        │
        ▼
adminController calls approveProject()
        │
        ▼
MongoDB: project.status = "approved"
        │
        ▼
blockchainService.approveProjectOnChain(onChainProjectId)
        │
        ▼
ProjectRegistry.updateProjectStatus(id, 1)  ← on-chain
        │
        ▼
Verifier can now call resolveMintRequest() on-chain
        │
        ▼
MintRequestResolved event → backend auto-calls mintCredits()
        │
        ▼
BlueCarbonToken.mintCredits() → ERC-1155 tokens appear in developer wallet
```

---

## MetaMask Setup for Local Testing

1. Open MetaMask → Networks → Add Network
2. Network name: `Hardhat Local`
3. RPC URL: `http://127.0.0.1:8545`
4. Chain ID: `31337`
5. Currency symbol: `ETH`
6. Import a test account using a private key printed by `npx hardhat node`

---

## Deploying to Mumbai Testnet

1. Get MATIC from https://faucet.polygon.technology
2. Add to `.env`: `MUMBAI_RPC_URL`, `PRIVATE_KEY`, `POLYGONSCAN_API_KEY`
3. `npx hardhat run scripts/deploy.js --network mumbai`
4. Copy `artifacts/deployments/mumbai.json` to both projects
5. Change `TARGET_CHAIN_ID = 80001` in `useWallet.js` (already set)
6. Change `RPC_URL=https://rpc-mumbai.maticvigil.com` in backend `.env`
