import * as aiStatus from "./ai-status.js";
import * as llmPricing from "./llm-pricing.js";
import * as cryptoFunding from "./crypto-funding.js";
import * as defiTvl from "./defi-tvl.js";
import * as cloudStatus from "./cloud-status.js";

export const REPOS = [
  aiStatus,
  cloudStatus,
  llmPricing,
  cryptoFunding,
  defiTvl,
];

export function findRepo(slug) {
  return REPOS.find((r) => r.config.slug === slug) || null;
}