/**
 * Async handler wrapper to catch async errors and pass them to error middleware
 */
export const asyncHandler = (fn) => (req, res, next) => {
	Promise.resolve(fn(req, res, next)).catch(next);
};

/**
 * Validate candidate name in request body
 */
export const validateCandidateName = (req, res, next) => {
	const { name } = req.body;

	if (!name) {
		return res.status(400).json({
			success: false,
			error: "Candidate name is required",
		});
	}

	if (typeof name !== "string") {
		return res.status(400).json({
			success: false,
			error: "Candidate name must be a string",
		});
	}

	if (name.trim().length === 0) {
		return res.status(400).json({
			success: false,
			error: "Candidate name cannot be empty",
		});
	}

	if (name.length > 100) {
		return res.status(400).json({
			success: false,
			error: "Candidate name must be less than 100 characters",
		});
	}

	// Sanitize the name
	req.body.name = name.trim();
	next();
};

/**
 * Validate vote data in request body
 */
export const validateVoteData = (req, res, next) => {
	const { candidateIndex } = req.body;

	// Validate candidate index
	if (candidateIndex === undefined || candidateIndex === null) {
		return res.status(400).json({
			success: false,
			error: "Candidate index is required",
		});
	}

	if (
		typeof candidateIndex !== "number" &&
		!Number.isInteger(Number(candidateIndex))
	) {
		return res.status(400).json({
			success: false,
			error: "Candidate index must be a valid integer",
		});
	}

	const index = Number(candidateIndex);
	if (index < 0) {
		return res.status(400).json({
			success: false,
			error: "Candidate index must be greater than or equal to 0",
		});
	}

	if (index > 1000) {
		// Reasonable upper limit
		return res.status(400).json({
			success: false,
			error: "Candidate index is too large",
		});
	}

	// Normalize the candidate index
	req.body.candidateIndex = index;
	next();
};
