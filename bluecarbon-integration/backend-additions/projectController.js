// src/controllers/projectController.js  ← REPLACE YOUR EXISTING FILE WITH THIS
// ─────────────────────────────────────────────────────────────────────────────
// All existing logic preserved. Blockchain calls added at key points:
//   createProject  → registers on-chain after MongoDB save
//   approveProject → approves on-chain after MongoDB update
//   rejectProject  → rejects on-chain after MongoDB update
// ─────────────────────────────────────────────────────────────────────────────

import Project from "../models/Project.js";
import {
  registerProjectOnChain,
  approveProjectOnChain,
  rejectProjectOnChain,
} from "../services/blockchainService.js";

// =============== USER SUBMISSION =================
export const createProject = async (req, res) => {
  try {
    const {
      name,
      description,
      ecosystem,
      area,
      years,
      carbonCredits,
      latitude,
      longitude,
      developerWallet,
      metadataCID,      // NEW: frontend should pass the IPFS CID of project metadata
    } = req.body;

    // 1. Save to MongoDB first
    const project = await Project.create({
      name,
      description,
      ecosystem,
      area,
      years,
      carbonCredits,
      latitude,
      longitude,
      developerWallet,
      developer: req.user.id,
      metadataCID: metadataCID || "",
    });

    // 2. Register on-chain (non-blocking — don't fail if blockchain is down)
    if (metadataCID) {
      try {
        const { onChainProjectId, txHash } = await registerProjectOnChain(metadataCID);
        // Save the on-chain ID back to MongoDB so we can reference it later
        project.onChainProjectId = onChainProjectId;
        project.registrationTxHash = txHash;
        await project.save();
        console.log(`✅  Project ${project._id} registered on-chain as ID ${onChainProjectId}`);
      } catch (bcErr) {
        // Log but don't fail — blockchain may not be running in dev
        console.warn("⚠️  On-chain registration failed (continuing):", bcErr.message);
      }
    }

    res.json(project);
  } catch (err) {
    console.log("CREATE PROJECT ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

// ============= MY SUBMITTED PROJECTS =============
export const getMyProjects = async (req, res) => {
  try {
    const projects = await Project.find({ developer: req.user.id });
    res.json(projects);
  } catch (err) {
    res.status(500).json({ message: "Server error" });
  }
};

// ================= ADMIN PANEL ===================
export const getPendingProjects = async (req, res) => {
  try {
    const list = await Project.find({ status: "pending" });
    res.json(list);
  } catch {
    res.status(500).json({ message: "Server error" });
  }
};

export const approveProject = async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ message: "Not found" });

    // 1. Update MongoDB
    project.status     = "approved";
    project.approvedAt = new Date();
    await project.save();

    // 2. Approve on-chain
    if (project.onChainProjectId) {
      try {
        const { txHash } = await approveProjectOnChain(project.onChainProjectId);
        project.approvalTxHash = txHash;
        await project.save();
        console.log(`✅  Project ${project._id} approved on-chain — tx: ${txHash}`);
      } catch (bcErr) {
        console.warn("⚠️  On-chain approval failed (continuing):", bcErr.message);
      }
    }

    res.json({ message: "Approved", project });
  } catch (err) {
    console.log("APPROVE ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

export const rejectProject = async (req, res) => {
  try {
    const project = await Project.findById(req.params.id);
    if (!project) return res.status(404).json({ message: "Not found" });

    // 1. Update MongoDB
    project.status = "rejected";
    await project.save();

    // 2. Reject on-chain
    if (project.onChainProjectId) {
      try {
        const { txHash } = await rejectProjectOnChain(project.onChainProjectId);
        console.log(`✅  Project ${project._id} rejected on-chain — tx: ${txHash}`);
      } catch (bcErr) {
        console.warn("⚠️  On-chain rejection failed (continuing):", bcErr.message);
      }
    }

    res.json({ message: "Rejected", project });
  } catch (err) {
    console.log("REJECT ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};

// ================ MARKETPLACE ====================
export const getApprovedProjects = async (req, res) => {
  try {
    const list = await Project.find({ status: "approved" });
    res.json(list);
  } catch {
    res.status(500).json({ message: "Server error" });
  }
};

export const getAllProjects = async (req, res) => {
  try {
    const projects = await Project.find().sort({ createdAt: -1 });
    res.json(projects);
  } catch (err) {
    console.log("GET ALL PROJECTS ERROR:", err);
    res.status(500).json({ message: "Server error" });
  }
};
