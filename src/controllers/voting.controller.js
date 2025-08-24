import { ethers } from "ethers";
import { createRequire } from "module";
const require = createRequire(import.meta.url);

const votingArtifact = require("../../artifacts/contracts/Voting.sol/Voting.json");
const VOTING_ABI = votingArtifact.abi;

// Initialize blockchain connection
let provider;
let signerWallet;
let votingContract;
let votingContractWithSigner;

const initializeBlockchainConnection = async () => {
	if (!provider) {
		const HARDHAT_NETWORK_URL =
			process.env.HARDHAT_NETWORK_URL || "http://127.0.0.1:8545";
		const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;
		const OWNER_PRIVATE_KEY = process.env.OWNER_PRIVATE_KEY;

		provider = new ethers.JsonRpcProvider(HARDHAT_NETWORK_URL);
		votingContract = new ethers.Contract(CONTRACT_ADDRESS, VOTING_ABI, provider);

		const network = await provider.getNetwork();
		console.log(network.chainId);

		if (network.chainId === 31337n) {
			// Local Hardhat network → pick account by index
			const accounts = await provider.listAccounts();
			const accountIndex = parseInt(process.env.LOCAL_ACCOUNT_INDEX || "2", 10);

			if (accounts.length === 0) {
				throw new Error("No accounts found in Hardhat node");
			}
			if (accountIndex >= accounts.length) {
				throw new Error(
					`LOCAL_ACCOUNT_INDEX=${accountIndex} is out of range (only ${accounts.length} accounts)`
				);
			}

			signerWallet = await provider.getSigner(accounts[accountIndex].address);
			console.log(
				`Using Hardhat account[${accountIndex}]: ${await signerWallet.getAddress()}`
			);
		} else {
			// External networks → use OWNER_PRIVATE_KEY
			if (!OWNER_PRIVATE_KEY) {
				throw new Error("OWNER_PRIVATE_KEY not provided in environment variables");
			}
			signerWallet = new ethers.Wallet(OWNER_PRIVATE_KEY, provider);
			console.log(`Using OWNER_PRIVATE_KEY wallet: ${signerWallet.address}`);
		}

		votingContractWithSigner = votingContract.connect(signerWallet);
	}

	return { provider, signerWallet, votingContract, votingContractWithSigner };
};

/**
 * Add a new candidate (only contract owner)
 * POST /candidates
 */
export const addCandidate = async (req, res, next) => {
	const { name } = req.body;

	try {
		console.log(`Adding candidate: ${name}`);
		const { votingContractWithSigner, votingContract } =
			await initializeBlockchainConnection();

		// Add candidate using owner wallet
		const tx = await votingContractWithSigner.addCandidate(name);
		console.log(`Transaction hash: ${tx.hash}`);

		// Wait for transaction confirmation
		const receipt = await tx.wait();
		console.log(`Transaction confirmed in block: ${receipt.blockNumber}`);

		// Get the candidate index from the event
		const candidateAddedEvent = receipt.logs.find((log) => {
			try {
				const parsed = votingContract.interface.parseLog(log);
				return parsed.name === "CandidateAdded";
			} catch {
				return false;
			}
		});

		let candidateIndex = null;
		if (candidateAddedEvent) {
			const parsedEvent = votingContract.interface.parseLog(candidateAddedEvent);
			candidateIndex = Number(parsedEvent.args.candidateIndex);
		}

		res.json({
			success: true,
			message: "Candidate added successfully",
			data: {
				name,
				candidateIndex,
				transactionHash: tx.hash,
				blockNumber: receipt.blockNumber,
			},
		});
	} catch (error) {
		console.error("Error adding candidate:", error);

		let errorMessage = "Failed to add candidate";
		if (error.message.includes("Only owner can perform this action")) {
			errorMessage = "Only the contract owner can add candidates";
		} else if (error.message.includes("Candidate name cannot be empty")) {
			errorMessage = "Candidate name cannot be empty";
		}

		res.status(500).json({
			success: false,
			error: errorMessage,
		});
	}
};

/**
 * Retrieve all candidates and their vote counts
 * GET /candidates
 */
export const getCandidates = async (req, res, next) => {
	try {
		console.log("Fetching all candidates...");
		const { votingContract } = await initializeBlockchainConnection();

		// Контракт возвращает [имена, голоса]
		const [candidateNames, voteCounts] = await votingContract.getAllCandidates();

		// Форматируем для API
		const formattedCandidates = candidateNames.map((name, index) => ({
			index,
			name,
			voteCount: Number(voteCounts[index] || 0),
		}));

		console.log(`Found ${formattedCandidates.length} candidates`);

		res.json({
			success: true,
			data: {
				candidates: formattedCandidates,
				totalCandidates: formattedCandidates.length,
			},
		});
	} catch (error) {
		console.error("Error fetching candidates:", error);
		res.status(500).json({
			success: false,
			error: "Failed to fetch candidates",
		});
	}
};

/**
 * Submit a vote for a specific candidate
 * POST /vote
 */
export const castVote = async (req, res, next) => {
	const { candidateIndex } = req.body;

	try {
		const { votingContract, votingContractWithSigner, signerWallet } =
			await await initializeBlockchainConnection();

		// Get voter address from the signer

		console.log(
			`Processing vote from ${signerWallet} for candidate ${candidateIndex}`
		);

		// Validate candidateIndex is provided
		if (candidateIndex === undefined || candidateIndex === null) {
			return res.status(400).json({
				success: false,
				error: "candidateIndex is required",
			});
		}
		console.log(signerWallet);
		// Check if voter has already voted
		const hasAlreadyVoted = await votingContract.hasVoted(signerWallet);
		if (hasAlreadyVoted) {
			return res.status(400).json({
				success: false,
				error: "This address has already voted",
			});
		}

		// Check if candidate index is valid
		const candidateCount = await votingContract.getCandidatesCount();
		if (candidateIndex >= Number(candidateCount) || candidateIndex < 0) {
			return res.status(400).json({
				success: false,
				error: `Invalid candidate index. Must be between 0 and ${
					Number(candidateCount) - 1
				}`,
			});
		}

		// Cast the vote using the signer's wallet
		const tx = await votingContractWithSigner.vote(candidateIndex);
		console.log(`Vote transaction hash: ${tx.hash}`);

		const receipt = await tx.wait();
		console.log(`Vote confirmed in block: ${receipt.blockNumber}`);

		// Get updated candidate info
		const [candidateName, voteCount] = await votingContract.getCandidate(
			candidateIndex
		);

		res.json({
			success: true,
			message: "Vote cast successfully",
			data: {
				signerWallet,
				candidateIndex: Number(candidateIndex),
				candidateName,
				newVoteCount: Number(voteCount),
				transactionHash: tx.hash,
				blockNumber: receipt.blockNumber,
			},
		});
	} catch (error) {
		console.error("Error casting vote:", error);

		let errorMessage = "Failed to cast vote";
		let statusCode = 500;

		if (error.message.includes("You have already voted")) {
			errorMessage = "This address has already voted";
			statusCode = 400;
		} else if (error.message.includes("Invalid candidate index")) {
			errorMessage = "Invalid candidate index";
			statusCode = 400;
		}

		res.status(statusCode).json({
			success: false,
			error: errorMessage,
		});
	}
};

/**
 * Get the winning candidate
 * GET /winner
 */
export const getWinner = async (req, res, next) => {
	try {
		console.log("Fetching winner...");
		const { votingContract } = await initializeBlockchainConnection();

		const candidateCount = await votingContract.getCandidatesCount();
		if (Number(candidateCount) === 0) {
			return res.json({
				success: true,
				message: "No candidates available",
				data: null,
			});
		}

		// Get winner data from smart contract - now returns multiple values
		const [winnerName, winnerIndex, winnerVoteCount, isTie] =
			await votingContract.getWinner();

		console.log(
			`Winner: ${winnerName} with ${Number(winnerVoteCount)} votes${
				isTie ? " (TIE DETECTED)" : ""
			}`
		);

		res.json({
			success: true,
			data: {
				winnerName,
				winnerIndex: Number(winnerIndex),
				voteCount: Number(winnerVoteCount),
				totalCandidates: Number(candidateCount),
				isTie: Boolean(isTie),
			},
			message: isTie
				? "Multiple candidates tied for first place"
				: "Winner determined successfully",
		});
	} catch (error) {
		console.error("Error fetching winner:", error);

		let errorMessage = "Failed to fetch winner";
		if (error.message.includes("No candidates")) {
			errorMessage = "No candidates available";
		} else if (error.message.includes("revert")) {
			errorMessage = "Smart contract error: " + error.message;
		}

		res.status(500).json({
			success: false,
			error: errorMessage,
		});
	}
};

/**
 * Check contract and connection status
 * GET /status
 */
export const getStatus = async (req, res, next) => {
	try {
		const { provider, votingContract, signerWallet } =
			await initializeBlockchainConnection();

		const network = await provider.getNetwork();
		const blockNumber = await provider.getBlockNumber();
		const contractOwner = await votingContract.owner();
		const candidateCount = await votingContract.getCandidatesCount();

		res.json({
			success: true,
			data: {
				network: {
					name: network.name,
					chainId: Number(network.chainId),
				},
				blockNumber,
				contract: {
					address: process.env.CONTRACT_ADDRESS,
					owner: contractOwner,
					candidateCount: Number(candidateCount),
				},
				wallet: {
					address: signerWallet.address,
					isOwner:
						contractOwner.toLowerCase() === signerWallet.address.toLowerCase(),
				},
			},
		});
	} catch (error) {
		console.error("Error fetching status:", error);
		res.status(500).json({
			success: false,
			error: "Failed to fetch status",
		});
	}
};

/**
 * Set voting period (only owner)
 * POST /voting/period
 */
export const setVotingPeriod = async (req, res, next) => {
	try {
		const { startTime, endTime } = req.body;
		const { votingContractWithSigner } = await initializeBlockchainConnection();

		const tx = await votingContractWithSigner.setVotingPeriod(startTime, endTime);
		const receipt = await tx.wait();

		res.json({
			success: true,
			message: "Voting period updated",
			data: {
				startTime,
				endTime,
				transactionHash: tx.hash,
				blockNumber: receipt.blockNumber,
			},
		});
	} catch (error) {
		console.error("Error setting voting period:", error);
		res.status(500).json({
			success: false,
			error: error.message || "Failed to set voting period",
		});
	}
};

/**
 * Toggle voting active status (only owner)
 * POST /voting/active
 */
export const setVotingActive = async (req, res, next) => {
	try {
		const { active } = req.body;
		const { votingContractWithSigner } = await initializeBlockchainConnection();

		const tx = await votingContractWithSigner.setVotingActive(active);
		const receipt = await tx.wait();

		res.json({
			success: true,
			message: `Voting is now ${active ? "active" : "inactive"}`,
			data: {
				active,
				transactionHash: tx.hash,
				blockNumber: receipt.blockNumber,
			},
		});
	} catch (error) {
		console.error("Error toggling voting active status:", error);
		res.status(500).json({
			success: false,
			error: error.message || "Failed to set voting active status",
		});
	}
};

/**
 * Set voter eligibility (single voter)
 * POST /voting/eligibility
 */
export const setVoterEligibility = async (req, res, next) => {
	try {
		const { voter, eligible } = req.body;
		const { votingContractWithSigner } = await initializeBlockchainConnection();

		const tx = await votingContractWithSigner.setVoterEligibility(
			voter,
			eligible
		);
		const receipt = await tx.wait();

		res.json({
			success: true,
			message: `Voter eligibility updated`,
			data: {
				voter,
				eligible,
				transactionHash: tx.hash,
				blockNumber: receipt.blockNumber,
			},
		});
	} catch (error) {
		console.error("Error setting voter eligibility:", error);
		res.status(500).json({
			success: false,
			error: error.message || "Failed to set voter eligibility",
		});
	}
};

/**
 * Set multiple voter eligibilities
 * POST /voting/eligibility/batch
 */
export const setMultipleVoterEligibility = async (req, res, next) => {
	try {
		const { voters, eligible } = req.body;
		const { votingContractWithSigner } = await initializeBlockchainConnection();

		const tx = await votingContractWithSigner.setMultipleVoterEligibility(
			voters,
			eligible
		);
		const receipt = await tx.wait();

		res.json({
			success: true,
			message: `Multiple voter eligibilities updated`,
			data: {
				voters,
				eligible,
				transactionHash: tx.hash,
				blockNumber: receipt.blockNumber,
			},
		});
	} catch (error) {
		console.error("Error setting multiple voter eligibilities:", error);
		res.status(500).json({
			success: false,
			error: error.message || "Failed to set multiple voter eligibilities",
		});
	}
};

/**
 * Toggle restricted voting (only owner)
 * POST /voting/restricted
 */
export const setRestrictedVoting = async (req, res, next) => {
	try {
		const { restricted } = req.body;
		const { votingContractWithSigner } = await initializeBlockchainConnection();

		const tx = await votingContractWithSigner.setRestrictedVoting(restricted);
		const receipt = await tx.wait();

		res.json({
			success: true,
			message: `Voting restriction set to ${restricted}`,
			data: {
				restricted,
				transactionHash: tx.hash,
				blockNumber: receipt.blockNumber,
			},
		});
	} catch (error) {
		console.error("Error toggling restricted voting:", error);
		res.status(500).json({
			success: false,
			error: error.message || "Failed to set restricted voting",
		});
	}
};

/**
 * Transfer contract ownership
 * POST /voting/transfer
 */
export const transferOwnership = async (req, res, next) => {
	try {
		const { newOwner } = req.body;
		const { votingContractWithSigner } = await initializeBlockchainConnection();

		const tx = await votingContractWithSigner.transferOwnership(newOwner);
		const receipt = await tx.wait();

		res.json({
			success: true,
			message: `Ownership transferred to ${newOwner}`,
			data: {
				newOwner,
				transactionHash: tx.hash,
				blockNumber: receipt.blockNumber,
			},
		});
	} catch (error) {
		console.error("Error transferring ownership:", error);
		res.status(500).json({
			success: false,
			error: error.message || "Failed to transfer ownership",
		});
	}
};

/**
 * Check if a voter is eligible (GET)
 * GET /voting/eligibility/:voter
 */
export const checkVoterEligibility = async (req, res, next) => {
	try {
		const voter = req.params.voter;
		const { votingContract } = await initializeBlockchainConnection();

		const isEligible = await votingContract.isEligibleVoter(voter);

		res.json({
			success: true,
			data: {
				voter,
				isEligible,
			},
		});
	} catch (error) {
		console.error("Error checking voter eligibility:", error);
		res.status(500).json({
			success: false,
			error: error.message || "Failed to check voter eligibility",
		});
	}
};

/**
 * Check if a voter has already voted
 * GET /voting/voted/:voter
 */
export const checkHasVoted = async (req, res, next) => {
	try {
		const voter = req.params.voter;
		const { votingContract } = await initializeBlockchainConnection();

		const hasVoted = await votingContract.getHasVoted(voter);

		res.json({
			success: true,
			data: {
				voter,
				hasVoted,
			},
		});
	} catch (error) {
		console.error("Error checking if voter has voted:", error);
		res.status(500).json({
			success: false,
			error: error.message || "Failed to check voting status",
		});
	}
};

/**
 * Get voting status information
 * GET /voting/info
 */
export const getVotingInfo = async (req, res, next) => {
	try {
		const { votingContract } = await initializeBlockchainConnection();
		const [active, startTime, endTime, currentTime] =
			await votingContract.getVotingStatus();

		res.json({
			success: true,
			data: {
				active,
				startTime: Number(startTime),
				endTime: Number(endTime),
				currentTime: Number(currentTime),
			},
		});
	} catch (error) {
		console.error("Error fetching voting info:", error);
		res.status(500).json({
			success: false,
			error: error.message || "Failed to fetch voting info",
		});
	}
};
