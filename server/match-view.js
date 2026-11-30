import { canSelfDestruct } from './match-day.js';
import { electionRoster, electionSpeechOpen } from './match-election.js';
import { hasOpeningRecognition, isPackWolf, playerAt, roster } from './match-state.js';
import { fixedChoices, gunReport, nightChoiceExpired } from './night-actions.js';

export function publicSpeaker(match) {
  switch (match.phase) {
    case 'last-words': return match.deathFlow.current.death.seat;
    case 'discussion': return match.day.order[match.day.speakerIndex];
    default: return null;
  }
}

function privateNight(match, player, now) {
  const inNight = match.phase === 'night';
  const recoveringRecognition = match.round === 1 && !match.winner && hasOpeningRecognition(match);
  if (!inNight && !recoveringRecognition) return {};
  const { step, alive } = match.night;
  const result = {};
  if (inNight && step?.seats.includes(player.seat) && !nightChoiceExpired(match, now)) {
    const options = fixedChoices(match, player, step.kind);
    if (options) {
      result.nightAction = { kind: step.kind, window: match.window, options };
      if (step.kind === 'gun-check') result.nightAction.canShoot = gunReport(match, player);
    }
    if (step.kind === 'witch' && !player.used.antidote) result.wolfTarget = match.night.knife ?? null;
  }
  if (isPackWolf(player) && (alive.includes(player.seat) || player.canDiscussNextNight === match.round)) {
    result.teammates = match.players.filter(other => isPackWolf(other) && other.seat !== player.seat
      && (alive.includes(other.seat) || other.canDiscussNextNight === match.round))
      .map(other => other.seat);
  }
  return result;
}

export function matchView(match, seat, now = Date.now()) {
  const player = playerAt(match, seat);
  const phase = ['gun', 'pufferfish'].includes(match.phase) ? 'death-resolution' : match.phase;
  const result = {
    phase,
    round: match.round,
    sheriff: match.sheriff,
    speaker: publicSpeaker(match),
    timer: electionSpeechOpen(match) || phase === 'exile-runoff-speech' ? undefined : match.timer,
    departed: match.players.filter(person => person.announced).map(person => person.seat),
    history: match.history,
  };
  if (phase === 'exile-runoff-speech') result.exileRunoffCandidates = match.day.runoffSpeakers;
  const revealed = match.players.filter(person => person.publicRole);
  if (revealed.length) result.revealedRoles = Object.fromEntries(revealed.map(person => [person.seat, person.publicRole]));
  if (player) {
    result.self = {
      inspections: player.privateEvents,
      copied: player.copy?.role,
      disguise: player.form,
      model: player.modelChoice ?? player.model,
      canSelfDestruct: canSelfDestruct(match, player),
      ...privateNight(match, player, now),
    };
  }
  const participation = electionRoster(match);
  if (participation) {
    result.candidates = match.election.candidates;
    result.electionRoster = participation;
  }
  if (match.winner) {
    result.winner = match.winner;
    if (match.forced) result.forced = true;
    if (match.winner !== 'abandoned') result.roster = roster(match);
  }
  return result;
}
