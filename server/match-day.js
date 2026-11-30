import {
  addHistory, changePhase, formalDeaths, gunAvailable, isPackWolf, isTargetable, isWolf, livingPlayers, playerAt,
  randomSeatOrder, revealDeaths, revealPublicRole, seatOrder,
} from './match-state.js';
import { pendingWhiteCat, publishAnimalDawn, settleWhiteCat } from './animal-rules.js';
import { electionDue, electionOpen, interruptElection } from './match-election.js';
import { exileWeight, runoffOrder, tallyVotes } from './match-vote.js';
import { nightTarget } from './night-resolution.js';

function prependDeathSteps(match, deaths) {
  const steps = deaths.flatMap(death => {
    const lastWords = death.time === 'shot' || ['exile', 'duel-failed'].includes(death.cause)
      || (death.time === 'night' && death.round === 1);
    const charm = death.time !== 'night' && death.cause !== 'duel' && !match.night?.knifedPufferfish
      && match.night?.charm?.source === death.seat;
    return [...(lastWords ? [{ kind: 'last-words', death }] : []), ...(charm ? [{ kind: 'charm', death }] : []),
      { kind: 'gun', death }, { kind: 'badge', death }];
  });
  match.deathFlow.steps.unshift(...steps);
}

export function advanceDeathFlow(match) {
  if (match.winner) return;
  const flow = match.deathFlow;
  while (flow.steps.length) {
    const step = flow.steps.shift();
    if (step.kind === 'charm') {
      const seat = nightTarget(match.night, match.night.charm.target);
      const deaths = formalDeaths(match, [{ seat, cause: 'charm', time: 'day' }]);
      if (deaths.length) {
        revealDeaths(match, deaths);
        addHistory(match, 'day', 'charmed', { seat });
      }
      if (match.winner) return;
      prependDeathSteps(match, deaths);
      continue;
    }
    if (step.kind === 'gun' && !gunAvailable(match, playerAt(match, step.death.seat), step.death)) continue;
    if (step.kind === 'badge' && match.sheriff !== step.death.seat) continue;
    flow.current = step;
    changePhase(match, step.kind);
    return;
  }
  delete match.deathFlow;
  if (flow.then === 'discussion') beginDiscussion(match);
  else if (flow.then === 'speech') nextDiscussionSpeaker(match);
  else if (flow.then === 'nomination') openNomination(match);
  else if (flow.then === 'exile-vote') openExileVote(match);
  else if (flow.then === 'animal-pufferfish') offerPufferfish(match);
  else if (flow.then === 'animal-after-pufferfish') finishPufferfish(match);
  else if (flow.then === 'animal-end-vote') finishAnimalVote(match);
  else if (flow.resumePhase === 'discussion' && playerAt(match, match.day.order[match.day.speakerIndex]).death) {
    nextDiscussionSpeaker(match);
  } else if (flow.resumePhase === 'nomination' && match.sheriff === null) {
    openExileVote(match);
  } else if (flow.resumePhase) {
    changePhase(match, flow.resumePhase);
  } else if (flow.then === 'end-duel-day') {
    const pending = concludeDelayedDeaths(match, livingPlayers(match).filter(player => player.delayedDeath));
    for (const death of pending) addHistory(match, 'day', 'departed', { seat: death.seat });
    processDeaths(match, pending, 'night');
  } else changePhase(match, 'next-night');
}

function processDeaths(match, deaths, then, resumePhase) {
  if (match.winner) return;
  match.deathFlow = { steps: [], then, resumePhase };
  prependDeathSteps(match, deaths);
  advanceDeathFlow(match);
}

export function duelTargets(match, player) {
  if (player.role !== 'knight' || player.death || player.used.duel
    || !['discussion', 'exile-open', 'nomination', 'exile-locked'].includes(match.phase)) return [];
  return livingPlayers(match).filter(other => other !== player).map(other => other.seat);
}

export function resolveDuel(match, knight, target) {
  const won = isWolf(playerAt(match, target));
  const phase = match.phase;
  knight.used.duel = true;
  const seat = won ? target : knight.seat;
  const deaths = formalDeaths(match, [{ seat, cause: won ? 'duel' : 'duel-failed', time: 'day' }]);
  revealDeaths(match, deaths);
  addHistory(match, 'day', 'duel', { seat: knight.seat, target, won });
  if (won) {
    processDeaths(match, deaths, 'end-duel-day');
    return;
  }
  if (match.winner) return;
  const sheriffDied = match.sheriff === knight.seat;
  if (sheriffDied) delete match.day.nominations;
  else if (match.day.nominations) {
    match.day.nominations = match.day.nominations.filter(nomination => nomination !== knight.seat);
  }
  const resumePhase = sheriffDied && phase === 'exile-locked' ? 'nomination' : phase;
  processDeaths(match, deaths, 'night', resumePhase);
}

export function resolveGun(match, target) {
  if (target !== null) {
    const deaths = formalDeaths(match, [{ seat: target, cause: 'shot', time: 'shot' }]);
    revealDeaths(match, deaths);
    addHistory(match, 'day', 'shot', { seat: target });
    if (match.winner) return;
    prependDeathSteps(match, deaths);
  }
  advanceDeathFlow(match);
}

function setBadge(match, seat) {
  match.sheriff = seat;
  addHistory(match, 'day', 'badge', { seat });
}

export function resolveBadge(match, seat) {
  setBadge(match, seat);
  advanceDeathFlow(match);
}

export function transferBadge(match, seat) {
  setBadge(match, seat);
  changePhase(match, match.phase);
}

export function markDeparture(match, seat) {
  const deaths = formalDeaths(match, [{ seat, cause: 'host-elimination', time: 'day' }]);
  if (!deaths.length) {
    changePhase(match, match.phase);
    return;
  }
  revealDeaths(match, deaths);
  addHistory(match, 'day', 'host-elimination', { seat });
  if (match.winner) return;
  if (match.sheriff === seat) setBadge(match, null);
  if (match.phase === 'speech-direction' && match.sheriff === null) beginDiscussion(match);
  else changePhase(match, match.phase);
}

function concludeDelayedDeaths(match, pending, interrupted = false) {
  const deaths = formalDeaths(match, pending.map(player => ({ ...player.delayedDeath, time: interrupted ? 'night' : 'delayed' })));
  revealDeaths(match, deaths);
  return deaths;
}

export function publishNight(match) {
  const day = match.day;
  if (match.board === 'animal') publishAnimalDawn(match);
  const interruptedDeaths = day.interrupted
    ? concludeDelayedDeaths(match, livingPlayers(match).filter(player => player.delayedDeath), true) : [];
  const deaths = [...day.deaths.filter(death => death.seat !== day.exploded), ...interruptedDeaths];
  revealDeaths(match, deaths);
  day.published = true;
  day.nightDepartures = deaths.map(death => death.seat);
  addHistory(match, 'night', 'night-result', { seats: day.nightDepartures });
  if (match.round === 1 && deaths.length > 1) {
    const order = randomSeatOrder(match, day.nightDepartures);
    deaths.sort((a, b) => order.indexOf(a.seat) - order.indexOf(b.seat));
  }
  const queue = day.explosion ? [...deaths, day.explosion] : deaths;
  if (day.interrupted && !match.winner) queue.push(...settleWhiteCat(match, pendingWhiteCat(match)));
  processDeaths(match, queue, day.interrupted ? 'night' : 'discussion');
}

function beginDiscussion(match) {
  if (match.sheriff !== null && !playerAt(match, match.sheriff).death) {
    changePhase(match, 'speech-direction');
    return;
  }
  const seats = livingPlayers(match).map(player => player.seat);
  setDiscussionOrder(match, randomSeatOrder(match, seats));
}

function setDiscussionOrder(match, seats) {
  match.day.order = seats;
  match.day.speakerIndex = -1;
  nextDiscussionSpeaker(match);
}

export function setSpeechDirection(match, direction) {
  const { nightDepartures } = match.day;
  const anchor = nightDepartures.length === 1 ? nightDepartures[0] : match.sheriff;
  const choices = livingPlayers(match).map(player => player.seat);
  const order = seatOrder(match, choices, anchor, direction);
  addHistory(match, 'day', 'direction', { anchor, direction });
  setDiscussionOrder(match, order);
}

function nextDiscussionSpeaker(match) {
  const day = match.day;
  do { day.speakerIndex++; } while (day.order[day.speakerIndex] && playerAt(match, day.order[day.speakerIndex]).death);
  changePhase(match, day.order[day.speakerIndex] ? 'discussion' : 'exile-open');
}

export function advanceDiscussion(match) {
  const seat = match.day.order[match.day.speakerIndex];
  const player = playerAt(match, seat);
  if (player.delayedDeath) {
    const deaths = concludeDelayedDeaths(match, [player]);
    addHistory(match, 'day', 'departed', { seat });
    processDeaths(match, deaths, 'speech');
  } else {
    nextDiscussionSpeaker(match);
  }
}

function settleDiscussionDepartures(match, then) {
  if (match.phase !== 'discussion') return false;
  const pending = livingPlayers(match).filter(player => player.delayedDeath);
  if (!pending.length) return false;
  const deaths = concludeDelayedDeaths(match, pending);
  for (const death of deaths) addHistory(match, 'day', 'departed', { seat: death.seat });
  // An older server can resume at this checkpoint if rolled back during badge handling.
  processDeaths(match, deaths, then, 'exile-open');
  return true;
}

export function openNomination(match) {
  if (settleDiscussionDepartures(match, 'nomination')) return;
  if (match.sheriff === null) openExileVote(match);
  else changePhase(match, 'nomination');
}

export function settleNomination(match, nominations) {
  match.day.nominations = nominations;
  addHistory(match, 'day', 'nomination', { seats: nominations });
  if (nominations.length > 1) beginExileRunoff(match, nominations);
  else openExileVote(match);
}

export function openExileVote(match) {
  if (settleDiscussionDepartures(match, 'exile-vote')) return;
  const runoff = match.phase === 'exile-runoff-speech';
  const living = livingPlayers(match);
  const targets = (runoff ? match.day.runoffTargets : living.map(player => player.seat))
    .filter(seat => isTargetable(playerAt(match, seat)));
  match.day.ballot = { voters: living.map(player => player.seat), targets, votes: {} };
  changePhase(match, runoff ? 'exile-runoff-vote' : 'exile-vote');
}

function beginExileRunoff(match, targets, fromVote = false) {
  match.day.runoffTargets = targets;
  match.day.runoffSpeakers = runoffOrder(match.day.order, targets);
  match.day.runoffFromVote = fromVote;
  changePhase(match, 'exile-runoff-speech');
}

export function closeExileVote(match) {
  const runoff = match.phase === 'exile-runoff-vote';
  const { ballot, nominations = [] } = match.day;
  const { counts, leaders, ballot: details } = tallyVotes(ballot.votes, exileWeight(match.sheriff, nominations, runoff));
  addHistory(match, 'day', 'exile-vote', { counts, ballot: details, runoff });
  if (leaders.length > 1 && !runoff) {
    beginExileRunoff(match, leaders, true);
  } else if (match.board === 'animal') {
    beginAnimalVoteResolution(match, leaders.length === 1 ? leaders[0] : null, details);
  } else if (leaders.length === 1) {
    exilePlayer(match, leaders[0], 'night');
  } else {
    addHistory(match, 'day', 'peaceful-day');
    changePhase(match, 'next-night');
  }
}

function exilePlayer(match, seat, then) {
  const deaths = formalDeaths(match, [{ seat, cause: 'exile', time: 'day' }]);
  revealDeaths(match, deaths);
  if (deaths.length) addHistory(match, 'day', 'exile', { seat });
  processDeaths(match, deaths, then);
}

function beginAnimalVoteResolution(match, exile, ballot) {
  const pufferfish = match.players.find(player => player.role === 'pufferfish');
  const voters = ballot.groups.find(group => group.seat === pufferfish.seat)?.voters ?? [];
  match.day.animalVote = { exile, pufferfish: pufferfish.seat, voters, catDue: pendingWhiteCat(match)?.seat };
  if (exile === null) addHistory(match, 'day', 'peaceful-day');
  if (exile !== null && exile !== pufferfish.seat) exilePlayer(match, exile, 'animal-pufferfish');
  else offerPufferfish(match);
}

function eligibleBlastVictims(match) {
  return match.day.animalVote.voters.filter(seat => isTargetable(playerAt(match, seat)));
}

function offerPufferfish(match) {
  const pufferfish = playerAt(match, match.day.animalVote.pufferfish);
  if (!pufferfish.death && !pufferfish.used.pufferfish && eligibleBlastVictims(match).length) {
    changePhase(match, 'pufferfish');
  } else finishPufferfish(match);
}

export function resolvePufferfish(match, player, activate) {
  if (!activate) return finishPufferfish(match);
  player.used.pufferfish = true;
  revealPublicRole(match, player, 'day');
  const victims = eligibleBlastVictims(match);
  const deaths = formalDeaths(match, victims.map(seat => ({ seat, cause: 'pufferfish', time: 'day' })));
  revealDeaths(match, deaths);
  addHistory(match, 'day', 'pufferfish-blast', { seat: player.seat, seats: deaths.map(death => death.seat) });
  processDeaths(match, deaths, 'animal-after-pufferfish');
}

function finishPufferfish(match) {
  const { exile, pufferfish } = match.day.animalVote;
  if (exile === pufferfish && !playerAt(match, pufferfish).death) exilePlayer(match, exile, 'animal-end-vote');
  else finishAnimalVote(match);
}

function finishAnimalVote(match) {
  const { catDue } = match.day.animalVote;
  delete match.day.animalVote;
  const deaths = settleWhiteCat(match, playerAt(match, catDue));
  processDeaths(match, deaths, 'night');
}

export function canSelfDestruct(match, player) {
  if ((!isPackWolf(player) && player.role !== 'mechanical') || player.role === 'wolfBeauty' || match.winner) return false;
  const beforeBadge = electionOpen(match) || (match.phase === 'dawn' && electionDue(match));
  if (player.death && !(beforeBadge && player.death.round === match.round && player.death.cause === 'poison')) return false;
  return beforeBadge || ['dawn', 'speech-direction', 'discussion', 'exile-open'].includes(match.phase)
    || (match.phase === 'exile-runoff-speech' && match.day.runoffFromVote);
}

export function selfDestruct(match, player) {
  const inElection = electionOpen(match) || (match.phase === 'dawn' && electionDue(match));
  const unpublished = !match.day.published;
  if (!player.death) player.canDiscussNextNight = match.round + 1;
  const [death] = formalDeaths(match, [{ seat: player.seat, cause: 'explosion', time: 'day' }]);
  player.announced = true;
  match.day.interrupted = true;
  match.day.exploded = player.seat;
  match.day.explosion = death ?? { ...player.death, cause: 'explosion', time: 'day' };
  addHistory(match, 'day', 'explosion', { seat: player.seat });
  if (inElection && !match.winner) interruptElection(match, player.seat);
  if (unpublished) publishNight(match);
  else if (!match.winner) {
    const pending = concludeDelayedDeaths(match, livingPlayers(match).filter(entry => entry.delayedDeath), true);
    for (const delayed of pending) addHistory(match, 'day', 'departed', { seat: delayed.seat });
    const cat = settleWhiteCat(match, pendingWhiteCat(match));
    processDeaths(match, [match.day.explosion, ...pending, ...cat], 'night');
  }
}
