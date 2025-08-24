import express from "express";
import * as votingController from "../controllers/voting.controller.js";
import {
	validateCandidateName,
	validateVoteData,
	asyncHandler,
} from "../middleware/validation.middleware.js";

const router = express.Router();

/**
 * Candidates
 */
router.post(
	"/candidates",
	validateCandidateName,
	asyncHandler(votingController.addCandidate)
);
router.get("/candidates", asyncHandler(votingController.getCandidates));

/**
 * Voting
 */
router.post("/vote", validateVoteData, asyncHandler(votingController.castVote));
router.get("/winner", asyncHandler(votingController.getWinner));
router.get("/status", asyncHandler(votingController.getStatus));

/**
 * Voting Control (owner only)
 */
router.post("/voting/period", asyncHandler(votingController.setVotingPeriod));
router.post("/voting/active", asyncHandler(votingController.setVotingActive));
router.post(
	"/voting/eligibility",
	asyncHandler(votingController.setVoterEligibility)
);
router.post(
	"/voting/eligibility/batch",
	asyncHandler(votingController.setMultipleVoterEligibility)
);
router.post(
	"/voting/restricted",
	asyncHandler(votingController.setRestrictedVoting)
);
router.post(
	"/voting/transfer",
	asyncHandler(votingController.transferOwnership)
);

/**
 * Voter Info
 */
router.get(
	"/voting/eligibility/:voter",
	asyncHandler(votingController.checkVoterEligibility)
);
router.get(
	"/voting/voted/:voter",
	asyncHandler(votingController.checkHasVoted)
);
router.get("/voting/info", asyncHandler(votingController.getVotingInfo));

export default router;
