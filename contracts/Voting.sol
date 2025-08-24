// SPDX-License-Identifier: UNLICENSED
pragma solidity ^0.8.28;

/**
 * @title Voting - Decentralized Voting Contract
 */
contract Voting {
    // Contract owner
    address public owner;

    // Voting period
    uint256 public votingStartTime;
    uint256 public votingEndTime;
    bool public votingActive;

    // Stores candidates count
    uint256 private candidatesCount;

    // Maximum number of candidates to prevent gas limit issues
    uint256 public constant MAX_CANDIDATES = 100;

    // Candidate structure
    struct Candidate {
        string name;
        uint256 voteCount;
        bool exists;
    }

    // Mapping instead of array for gas efficiency
    mapping(uint256 => Candidate) private candidates;

    // Mapping to track if an address has voted
    mapping(address => bool) public hasVoted;

    // Mapping for eligible voters (if access control is needed)
    mapping(address => bool) public eligibleVoters;

    // Toggle for voter restriction
    bool public restrictedVoting;

    // Reentrancy guard
    bool private locked;

    // Events
    event CandidateAdded(string indexed name, uint256 indexed candidateIndex);
    event VoteCasted(address indexed voter, uint256 indexed candidateIndex, string candidateName);
    event VotingPeriodSet(uint256 startTime, uint256 endTime);
    event VotingStatusChanged(bool active);
    event VoterEligibilitySet(address indexed voter, bool eligible);
    event VotingRestrictionChanged(bool restricted);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    // Modifiers
    modifier onlyOwner() {
        require(msg.sender == owner, "Voting: Only owner");
        _;
    }

    modifier hasNotVoted() {
        require(!hasVoted[msg.sender], "Voting: Already voted");
        _;
    }

    modifier validCandidate(uint256 candidateIndex) {
        require(candidateIndex < candidatesCount, "Voting: Bad candidate index");
        require(candidates[candidateIndex].exists, "Voting: Candidate missing");
        _;
    }

    modifier votingIsActive() {
        require(votingActive, "Voting: Not active");
        if (votingEndTime > 0) {
            require(block.timestamp <= votingEndTime, "Voting: Period ended");
        }
        if (votingStartTime > 0) {
            require(block.timestamp >= votingStartTime, "Voting: Not started");
        }
        _;
    }

    modifier eligibleToVote() {
        if (restrictedVoting) {
            require(eligibleVoters[msg.sender], "Voting: Not eligible");
        }
        _;
    }

    modifier nonReentrant() {
        require(!locked, "Voting: Reentrancy");
        locked = true;
        _;
        locked = false;
    }

    constructor() {
        owner = msg.sender;
        votingActive = false;
        restrictedVoting = false;
        candidatesCount = 0;
        locked = false;
        emit OwnershipTransferred(address(0), msg.sender);
    }

    /**
     * @dev Add a new candidate (only owner can call)
     */
    function addCandidate(string memory name)
        external
        onlyOwner
        nonReentrant
    {
        require(bytes(name).length > 0, "Voting: Empty name");
        require(bytes(name).length <= 64, "Voting: Name too long");
        require(candidatesCount < MAX_CANDIDATES, "Voting: Max candidates");

        candidates[candidatesCount] = Candidate({
            name: name,
            voteCount: 0,
            exists: true
        });

        emit CandidateAdded(name, candidatesCount);
        unchecked { candidatesCount++; }
    }

    /**
     * @dev Cast a vote for a candidate
     */
    function vote(uint256 candidateIndex)
        external
        hasNotVoted
        validCandidate(candidateIndex)
        votingIsActive
        eligibleToVote
        nonReentrant
    {
        hasVoted[msg.sender] = true;
        candidates[candidateIndex].voteCount++;
        emit VoteCasted(msg.sender, candidateIndex, candidates[candidateIndex].name);
    }

    /**
     * @dev Get candidate information by index
     */
    function getCandidate(uint256 candidateIndex)
        external
        view
        validCandidate(candidateIndex)
        returns (string memory name, uint256 voteCount)
    {
        Candidate memory candidate = candidates[candidateIndex];
        return (candidate.name, candidate.voteCount);
    }

    /**
     * @dev Get multiple candidates with pagination to avoid gas limit issues
     */
    function getCandidatesPaginated(uint256 startIndex, uint256 endIndex)
        public
        view
        returns (string[] memory candidateNames, uint256[] memory voteCounts)
    {
        require(startIndex < candidatesCount, "Voting: Start OOB");
        require(endIndex <= candidatesCount, "Voting: End OOB");
        require(startIndex < endIndex, "Voting: Invalid range");

        uint256 length = endIndex - startIndex;
        candidateNames = new string[](length);
        voteCounts = new uint256[](length);

        for (uint256 i = 0; i < length; ) {
            uint256 candidateIndex = startIndex + i;
            candidateNames[i] = candidates[candidateIndex].name;
            voteCounts[i] = candidates[candidateIndex].voteCount;
            unchecked { ++i; }
        }
    }

    /**
     * @dev Get all candidates (use with caution for large numbers)
     */
    function getAllCandidates()
        external
        view
        returns (string[] memory candidateNames, uint256[] memory voteCounts)
    {
        require(candidatesCount <= 50, "Voting: Too many candidates");
        return getCandidatesPaginated(0, candidatesCount);
    }

    /**
     * @dev Get the winning candidate
     */
    function getWinner()
        external
        view
        returns (string memory winnerName, uint256 winnerIndex, uint256 winnerVoteCount, bool isTie)
    {
        require(candidatesCount > 0, "Voting: No candidates");

        uint256 winningVoteCount = 0;
        uint256 winningCandidateIndex = 0;
        uint256 tieCount = 0;

        for (uint256 i = 0; i < candidatesCount; ) {
            if (candidates[i].voteCount > winningVoteCount) {
                winningVoteCount = candidates[i].voteCount;
                winningCandidateIndex = i;
                tieCount = 1;
            } else if (candidates[i].voteCount == winningVoteCount) {
                tieCount++;
            }
            unchecked { ++i; }
        }

        return (
            candidates[winningCandidateIndex].name, 
            winningCandidateIndex, 
            winningVoteCount,
            tieCount > 1
        );
    }

    /**
     * @dev Set voting period (only owner)
     */
    function setVotingPeriod(uint256 startTime, uint256 endTime)
        external
        onlyOwner
    {
        if (startTime > 0 && endTime > 0) {
            require(endTime > startTime, "Voting: end <= start");
        }

        votingStartTime = startTime;
        votingEndTime = endTime;
        emit VotingPeriodSet(startTime, endTime);
    }

    /**
     * @dev Toggle voting active status (only owner)
     */
    function setVotingActive(bool active)
        external
        onlyOwner
    {
        votingActive = active;
        emit VotingStatusChanged(active);
    }

    /**
     * @dev Set voter eligibility (only owner)
     */
    function setVoterEligibility(address voter, bool eligible)
        external
        onlyOwner
    {
        require(voter != address(0), "Voting: Zero address");
        eligibleVoters[voter] = eligible;
        emit VoterEligibilitySet(voter, eligible);
    }

    /**
     * @dev Set multiple voter eligibilities (only owner)
     */
    function setMultipleVoterEligibility(address[] calldata voters, bool eligible)
        external
        onlyOwner
    {
        require(voters.length <= 100, "Voting: Batch too big");

        for (uint256 i = 0; i < voters.length; ) {
            require(voters[i] != address(0), "Voting: Zero address");
            address v = voters[i];
            eligibleVoters[v] = eligible;
            emit VoterEligibilitySet(v, eligible);
            unchecked { ++i; }
        }
    }

    /**
     * @dev Toggle restricted voting (only owner)
     */
    function setRestrictedVoting(bool restricted)
        external
        onlyOwner
    {
        restrictedVoting = restricted;
        emit VotingRestrictionChanged(restricted);
    }

    /**
     * @dev Get total number of candidates
     */
    function getCandidatesCount()
        external
        view
        returns (uint256)
    {
        return candidatesCount;
    }

    /**
     * @dev Check if an address has voted
     */
    function getHasVoted(address voter)
        external
        view
        returns (bool)
    {
        return hasVoted[voter];
    }

    /**
     * @dev Check if voter is eligible (if restricted voting is enabled)
     */
    function isEligibleVoter(address voter)
        external
        view
        returns (bool)
    {
        if (!restrictedVoting) {
            return true;
        }
        return eligibleVoters[voter];
    }

    /**
     * @dev Get voting status information
     */
    function getVotingStatus()
        external
        view
        returns (bool active, uint256 startTime, uint256 endTime, uint256 currentTime)
    {
        return (votingActive, votingStartTime, votingEndTime, block.timestamp);
    }

    /**
     * @dev Transfer ownership (only current owner)
     */
    function transferOwnership(address newOwner)
        external
        onlyOwner
    {
        require(newOwner != address(0), "Voting: Zero address");
        require(newOwner != owner, "Voting: Same owner");
        address prev = owner;
        owner = newOwner;
        emit OwnershipTransferred(prev, newOwner);
    }
}
