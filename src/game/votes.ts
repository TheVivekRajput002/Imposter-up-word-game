export interface VoteTallyResult {
  status: 'resolved' | 'tie';
  /** Final accused players when status === 'resolved' */
  accusedIds: string[];
  /** Already locked-in accused players when status === 'tie' */
  lockedAccusedIds: string[];
  /** Tied players competing for the remaining spot(s) when status === 'tie' */
  tiedCandidateIds: string[];
  /** Vote count per candidate */
  counts: Record<string, number>;
}

/**
 * Counts votes and resolves the top `spotsNeeded` accused players.
 *
 * - `votes`: map of voterId -> array of suspectIds
 * - `eligibleCandidates`: players eligible to receive votes in this round
 * - `spotsNeeded`: how many accused players still need to be chosen
 * - `lockedAccusedIds`: players already locked in from before a revote
 */
export function tallyVotes(
  votes: Record<string, string[]>,
  eligibleCandidates: string[],
  spotsNeeded: number,
  lockedAccusedIds: string[] = []
): VoteTallyResult {
  const candidateSet = new Set(eligibleCandidates);
  const counts: Record<string, number> = {};
  for (const id of eligibleCandidates) {
    counts[id] = 0;
  }

  for (const suspects of Object.values(votes)) {
    for (const suspectId of suspects) {
      if (candidateSet.has(suspectId)) {
        counts[suspectId] = (counts[suspectId] ?? 0) + 1;
      }
    }
  }

  const totalVotesCast = Object.values(counts).reduce((sum, c) => sum + c, 0);
  if (totalVotesCast === 0) {
    // Nobody voted -> tie across all eligible candidates
    return {
      status: 'tie',
      accusedIds: [],
      lockedAccusedIds: [...lockedAccusedIds],
      tiedCandidateIds: [...eligibleCandidates],
      counts,
    };
  }

  // Sort candidates descending by vote count
  const sorted = [...eligibleCandidates].sort((a, b) => counts[b] - counts[a]);

  if (sorted.length <= spotsNeeded) {
    return {
      status: 'resolved',
      accusedIds: [...lockedAccusedIds, ...sorted],
      lockedAccusedIds: [...lockedAccusedIds],
      tiedCandidateIds: [],
      counts,
    };
  }

  const cutoffCount = counts[sorted[spotsNeeded - 1]];
  const nextCount = counts[sorted[spotsNeeded]];

  // No tie at the boundary
  if (cutoffCount > nextCount) {
    const picked = sorted.slice(0, spotsNeeded);
    return {
      status: 'resolved',
      accusedIds: [...lockedAccusedIds, ...picked],
      lockedAccusedIds: [...lockedAccusedIds],
      tiedCandidateIds: [],
      counts,
    };
  }

  // Tie at the cutoffCount boundary!
  // Anyone strictly above cutoffCount is locked in; everyone equal to cutoffCount is tied.
  const strictlyAbove = sorted.filter((id) => counts[id] > cutoffCount);
  const tiedAtCutoff = sorted.filter((id) => counts[id] === cutoffCount);

  return {
    status: 'tie',
    accusedIds: [],
    lockedAccusedIds: [...lockedAccusedIds, ...strictlyAbove],
    tiedCandidateIds: tiedAtCutoff,
    counts,
  };
}

/**
 * Returns true if and only if every accused player is an imposter
 * and all imposters were accused.
 */
export function areAllImpostersFound(
  accusedIds: string[],
  imposterIds: string[]
): boolean {
  if (accusedIds.length !== imposterIds.length) return false;
  const imposterSet = new Set(imposterIds);
  return accusedIds.every((id) => imposterSet.has(id));
}
