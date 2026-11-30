import {
  addHistory, formalDeaths, isWolf, livingPlayers, playerAt, revealDeaths, revealPublicRole, seatOrder,
} from './match-state.js';

export function pendingWhiteCat(match) {
  return match.players.find(player => player.whiteCatPending);
}

export function settleWhiteCat(match, player) {
  if (!player?.whiteCatPending) return [];
  const deaths = formalDeaths(match, [player.whiteCatPending], { whiteCatDeparture: true });
  revealDeaths(match, deaths);
  if (deaths.length) addHistory(match, 'day', 'departed', { seat: player.seat });
  return deaths;
}

export function snapshotAnimalDawn(match, deaths) {
  const living = livingPlayers(match);
  const bear = living.find(player => player.role === 'bear');
  const neighbors = living.filter(player => player !== bear).map(player => player.seat);
  match.night.bearSignal = Boolean(bear && [-1, 1].some(direction => {
    const [seat] = seatOrder(match, neighbors, bear.seat, direction);
    return seat !== undefined && isWolf(playerAt(match, seat));
  }));
  match.night.knifedPufferfish = deaths.find(({ seat, cause }) =>
    cause === 'wolfKnife' && playerAt(match, seat).role === 'pufferfish')?.seat;
}

export function publishAnimalDawn(match) {
  addHistory(match, 'night', 'bear-signal', { roared: match.night.bearSignal });
  const cat = pendingWhiteCat(match);
  if (cat) revealPublicRole(match, cat, 'night');
  const pufferfish = playerAt(match, match.night.knifedPufferfish);
  if (pufferfish) revealPublicRole(match, pufferfish, 'night');
}
