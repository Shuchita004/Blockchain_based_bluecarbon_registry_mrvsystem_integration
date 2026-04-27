// src/server.js  ← REPLACE YOUR EXISTING FILE
// Added: ethers event listeners for on-chain events

import express from "express";
import dotenv from "dotenv";
import cors from "cors";
import connectDB from "./config/db.js";
import authRoutes from "./routes/authRoutes.js";
import projectRoutes from "./routes/projectRoutes.js";
import companyRoutes from "./routes/companyRoutes.js";
import adminRoutes from "./routes/adminRoutes.js";
import transactionRoutes from "./routes/transactionRoutes.js";
import {
  listenForMintEvents,
  listenForRetireEvents,
  listenForMintRequestResolved,
} from "./services/blockchainService.js";
import Transaction from "./models/Transaction.js";

dotenv.config();
connectDB();

const app = express();
app.use(cors());
app.use(express.json());

app.use("/api/transactions", transactionRoutes);
app.use("/api/admin",        adminRoutes);
app.use("/api/company",      companyRoutes);
app.use("/api/projects",     projectRoutes);
app.use("/api/auth",         authRoutes);

// ── Blockchain event listeners (start after DB connects) ─────────────────────
// These keep MongoDB in sync with on-chain state automatically.
try {
  // 1. When credits are minted on-chain, log it
  listenForMintEvents(({ projectId, recipient, amount, ipfsCID, txHash }) => {
    console.log(`🪙  Credits minted: project=${projectId}, to=${recipient}, amount=${amount}`);
  });

  // 2. When credits are retired on-chain, record the retirement in MongoDB
  listenForRetireEvents(async ({ projectId, holder, amount, retirementReason, txHash }) => {
    console.log(`🔥  Credits retired: project=${projectId}, by=${holder}, amount=${amount}`);
    try {
      await Transaction.create({
        buyer:  null,
        project: null,
        amount:  Number(amount),
        status: "success",
        txHash,
        from:   holder,
        to:     "RETIRED",
        notes:  retirementReason,
      });
    } catch (e) {
      console.error("Failed to record retirement:", e.message);
    }
  });

  // 3. Auto-mint credits when a verifier approves a mint request
  listenForMintRequestResolved(({ requestId, projectId, txHash }) => {
    console.log(`✅  Mint request ${requestId} for project ${projectId} resolved — tx: ${txHash}`);
  });
} catch (err) {
  console.warn("⚠️  Blockchain listeners not started (contracts may not be deployed):", err.message);
}

const PORT = process.env.PORT || 5000;
app.listen(PORT, () => console.log(`🚀  Server running on port ${PORT}`));
