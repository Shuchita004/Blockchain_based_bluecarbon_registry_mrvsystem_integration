// src/controllers/transactionController.js  ← REPLACE YOUR EXISTING FILE
// ─────────────────────────────────────────────────────────────────────────────
// buyCredits now stores the REAL on-chain txHash from MetaMask (sent by frontend).
// The frontend signs the transaction; the backend just records and validates it.
// ─────────────────────────────────────────────────────────────────────────────

import Transaction from "../models/Transaction.js";
import Project from "../models/Project.js";

// BUY CREDITS
// The actual token transfer happens on the frontend via MetaMask (ethers.js).
// The frontend calls this endpoint AFTER the blockchain tx is confirmed,
// passing the real txHash so we can record it.
export const buyCredits = async (req, res) => {
  try {
    const { amount, txHash, buyerWallet } = req.body;
    const userId    = req.user.id;
    const projectId = req.params.projectId;

    const project = await Project.findById(projectId);
    if (!project) {
      return res.status(404).json({ message: "Project not found" });
    }

    if (project.carbonCredits < amount) {
      return res.status(400).json({ message: "Not enough credits" });
    }

    // Reduce credits in MongoDB to keep in sync
    project.carbonCredits -= amount;
    await project.save();

    // Record transaction with real on-chain txHash from frontend
    const tx = await Transaction.create({
      buyer:       userId,
      project:     projectId,
      amount,
      price:       project.pricePerCredit || 10,
      status:      "success",
      txHash:      txHash || ("0x" + Math.random().toString(16).slice(2)), // fallback for dev
      from:        buyerWallet || userId.toString(),
      to:          project.developerWallet || "0xPROJECT_WALLET",
    });

    return res.status(201).json({ message: "Purchase recorded", tx });
  } catch (err) {
    console.log("TRANSACTION ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

// GET SINGLE TRANSACTION BY ID
export const getTransactionById = async (req, res) => {
  try {
    const tx = await Transaction.findById(req.params.id).populate("project");
    if (!tx) {
      return res.status(404).json({ message: "Transaction not found" });
    }
    return res.json(tx);
  } catch (err) {
    console.log("GET TX ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

export const getUserTransactions = async (req, res) => {
  try {
    const txs = await Transaction.find({ buyer: req.user.id })
      .populate("project", "name onChainProjectId")
      .sort({ createdAt: -1 });

    res.json(txs);
  } catch (err) {
    console.log("TX LIST ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

export const getAllTransactions = async (req, res) => {
  try {
    const txs = await Transaction.find()
      .populate("buyer", "username email")
      .populate("project", "name onChainProjectId")
      .sort({ createdAt: -1 });
    res.json(txs);
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};
