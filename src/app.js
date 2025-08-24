import express from "express";
import { ethers } from "ethers";
import cors from "cors";
import dotenv from "dotenv";
import { createRequire } from "module";
const require = createRequire(import.meta.url);

const votingArtifact = require("../artifacts/contracts/Voting.sol/Voting.json");
const VOTING_ABI = votingArtifact.abi;

// Import routes
import votingRoutes from "./routes/voting.route.js";

dotenv.config();

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());

// Request logging middleware
app.use((req, res, next) => {
	console.log(`${new Date().toISOString()} - ${req.method} ${req.path}`);
	next();
});

// Blockchain configuration validation
const HARDHAT_NETWORK_URL =
	process.env.HARDHAT_NETWORK_URL || "http://127.0.0.1:8545";
const CONTRACT_ADDRESS = process.env.CONTRACT_ADDRESS;
const OWNER_PRIVATE_KEY = process.env.OWNER_PRIVATE_KEY;
const SEPOLIA_RPC_URL = process.env.SEPOLIA_RPC_URL;

// Blockchain connection initialization
async function initializeBlockchainConnection() {
	try {
		// Connect to Hardhat network
		const provider = new ethers.JsonRpcProvider(HARDHAT_NETWORK_URL);

		// Verify connection
		const network = await provider.getNetwork();
		console.log(
			`Connected to network: ${network.name} (chainId: ${network.chainId})`
		);

		// Validate required environment variables
		if (!OWNER_PRIVATE_KEY) {
			throw new Error("OWNER_PRIVATE_KEY not provided in environment variables");
		}

		if (!CONTRACT_ADDRESS) {
			throw new Error("CONTRACT_ADDRESS not provided in environment variables");
		}

		// Initialize owner wallet
		const ownerWallet = new ethers.Wallet(OWNER_PRIVATE_KEY, provider);
		console.log(`Owner wallet address: ${ownerWallet.address}`);

		const votingContract = new ethers.Contract(
			CONTRACT_ADDRESS,
			VOTING_ABI,
			provider
		);

		// Verify contract owner
		const contractOwner = await votingContract.owner();
		console.log(`Contract owner: ${contractOwner}`);
		console.log(
			`Wallet is owner: ${
				contractOwner.toLowerCase() === ownerWallet.address.toLowerCase()
			}`
		);

		// Test contract functionality
		const candidateCount = await votingContract.getCandidatesCount();
		console.log(`Current candidates in contract: ${Number(candidateCount)}`);

		console.log("✅ Blockchain connection initialized successfully");
	} catch (error) {
		console.error("Failed to initialize blockchain connection:", error.message);

		if (error.message.includes("OWNER_PRIVATE_KEY")) {
			console.error("Please set OWNER_PRIVATE_KEY in your .env file");
		} else if (error.message.includes("CONTRACT_ADDRESS")) {
			console.error("Please set CONTRACT_ADDRESS in your .env file");
		} else if (error.code === "NETWORK_ERROR") {
			console.error(
				"Please ensure Hardhat node is running on",
				HARDHAT_NETWORK_URL
			);
		}

		process.exit(1);
	}
}

// Health check endpoint
app.get("/health", (req, res) => {
	res.json({
		success: true,
		message: "Voting API is running",
		timestamp: new Date().toISOString(),
		environment: {
			nodeEnv: process.env.NODE_ENV || "development",
			port: PORT,
			networkUrl: HARDHAT_NETWORK_URL,
			contractAddress: CONTRACT_ADDRESS || "Not configured",
		},
	});
});

// API Routes
app.use("/api", votingRoutes);

// Root endpoint
app.get("/", (req, res) => {
	res.json({
		success: true,
		message: "Decentralized Voting Application API",
		version: "1.0.0",
		endpoints: {
			health: "GET /health",
			candidates: {
				add: "POST /api/candidates",
				getAll: "GET /api/candidates",
			},
			voting: {
				castVote: "POST /api/vote",
				getWinner: "GET /api/winner",
			},
			system: {
				status: "GET /api/status",
			},
		},
		documentation: "See README.md for detailed API documentation",
	});
});

// Global error handler
app.use((error, req, res, next) => {
	console.error("Unhandled error:", error);

	// Don't expose internal errors in production
	const isDevelopment = process.env.NODE_ENV !== "production";

	res.status(500).json({
		success: false,
		error: "Internal server error",
		...(isDevelopment && { details: error.message, stack: error.stack }),
	});
});

// 404 handler
app.use((req, res) => {
	res.status(404).json({
		success: false,
		error: "Route not found",
		availableEndpoints: [
			"GET /",
			"GET /health",
			"POST /api/candidates",
			"GET /api/candidates",
			"POST /api/vote",
			"GET /api/winner",
			"GET /api/status",
		],
	});
});

// Start server
async function startServer() {
	try {
		// Initialize blockchain connection first
		await initializeBlockchainConnection();

		// Start the server
		const server = app.listen(PORT, () => {
			console.log(`\n Voting API server running on port ${PORT}`);
			console.log(` Health check: http://localhost:${PORT}/health`);
		});

		// Handle server errors
		server.on("error", (error) => {
			if (error.code === "EADDRINUSE") {
				console.error(
					`Port ${PORT} is already in use. Please use a different port.`
				);
				process.exit(1);
			} else {
				console.error("Server error:", error);
			}
		});
	} catch (error) {
		console.error("Failed to start server:", error);
		process.exit(1);
	}
}

// Graceful shutdown
const gracefulShutdown = (signal) => {
	console.log(`\n Received ${signal}. Shutting down gracefully...`);
	process.exit(0);
};

process.on("SIGINT", () => gracefulShutdown("SIGINT"));
process.on("SIGTERM", () => gracefulShutdown("SIGTERM"));

// Handle uncaught exceptions
process.on("uncaughtException", (error) => {
	console.error("Uncaught Exception:", error);
	process.exit(1);
});

process.on("unhandledRejection", (reason, promise) => {
	console.error(" Unhandled Rejection at:", promise, "reason:", reason);
	process.exit(1);
});

// Start the application
startServer();
