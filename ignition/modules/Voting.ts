import { buildModule } from "@nomicfoundation/hardhat-ignition/modules";

const VotingModule = buildModule("VotingModule", (m) => {
	const contract = m.contract("Voting");

	return { contract };
});

module.exports = VotingModule;
