// src/models/Project.js  ← REPLACE YOUR EXISTING FILE
// Added: metadataCID, onChainProjectId, registrationTxHash, approvalTxHash, pricePerCredit

import mongoose from "mongoose";

const projectSchema = new mongoose.Schema(
  {
    developer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },

    name:        { type: String, required: true },
    description: { type: String },
    ecosystem:   { type: String },
    area:        { type: Number },
    years:       { type: Number },
    carbonCredits:    { type: Number },
    pricePerCredit:   { type: Number, default: 10 }, // price in USD/MATIC per credit

    latitude:    { type: Number },
    longitude:   { type: Number },

    developerWallet:  String,

    // ── Blockchain fields ──────────────────────────────────────────────────
    metadataCID:          String,  // IPFS CID of project metadata JSON
    onChainProjectId:     String,  // ID assigned by ProjectRegistry.sol (= ERC-1155 token ID)
    registrationTxHash:   String,  // tx hash of registerProject() call
    approvalTxHash:       String,  // tx hash of updateProjectStatus() call

    status: {
      type: String,
      enum: ["pending", "approved", "rejected"],
      default: "pending",
    },
    approvedAt: Date,
  },
  { timestamps: true }
);

export default mongoose.model("Project", projectSchema);
