// src/api/transactions.js  ← REPLACE YOUR EXISTING FILE
// Added: buyerWallet + txHash fields sent to backend after blockchain tx confirms

import API from "./axios";

/**
 * Buy credits — called AFTER the blockchain transaction is confirmed.
 * @param {string} projectId   MongoDB project ID
 * @param {number} amount      Number of credits
 * @param {string} txHash      Real on-chain tx hash from MetaMask
 * @param {string} buyerWallet Buyer's Ethereum wallet address
 */
export const buyCredits = (projectId, amount, txHash, buyerWallet) =>
  API.post(`/transactions/buy/${projectId}`, { amount, txHash, buyerWallet });

export const getTransactionById = (id) =>
  API.get(`/transactions/${id}`);

export const fetchAllTransactions = () =>
  API.get("/transactions");

export const fetchMyTransactions = () =>
  API.get("/transactions/my");
