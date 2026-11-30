import assert from 'node:assert/strict';
import test from 'node:test';
import { buildDeck } from '../server/deal.js';
import { controllerView, executeMatchChoice, startMatch } from '../server/match-controller.js';
import { matchRules } from '../server/match-rules.js';

const deck = buildDeck('animal').map(card => card.role);

function game(order = deck) {
  assert.deepEqual([...order].sort(), [...deck].sort());
  const room = {
    board: 'animal', hostId: '1', dealt: true,
    guests: order.map((role, index) => ({
      id: String(index + 1), seat: index + 1, assignment: { role }, acknowledged: true,
    })),
  };
  const view = seat => controllerView(room.match, seat, seat === 1, matchRules);
  const submit = (seat, kind, choice, window = room.match.window) => executeMatchChoice(room, room.guests[seat - 1],
    { matchId: room.match.id, window, kind, choice }, matchRules);
  const play = (seat, kind, choice) => assert.equal(submit(seat, kind, choice), true,
    `${kind} for seat ${seat} during ${room.match.phase}`);
  const role = name => order.indexOf(name) + 1;
  startMatch(room, matchRules);
  return {
    room, view, submit, play, role,
    get match() { return room.match; },
    get spectator() { return view(null); },
    player: seat => room.match.players[seat - 1],
    action: (seat, kind) => view(seat).actions?.find(entry => entry.kind === kind),
  };
}

function publish(g, sheriff) {
  if (g.action(1, 'open-election')) {
    g.play(1, 'open-election');
    for (const player of g.match.players) {
      if (g.action(player.seat, 'candidacy')) g.play(player.seat, 'candidacy', player.seat === sheriff);
    }
  }
  g.play(1, 'publish-night');
}

function openVote(g) {
  if (g.match.phase === 'speech-direction') g.play(g.match.sheriff, 'direction', 1);
  g.play(1, 'open-exile');
  if (g.match.phase === 'nomination') g.play(g.match.sheriff, 'nominate', []);
}

function vote(g, votes = {}) {
  for (const seat of g.match.day.ballot.voters) g.play(seat, 'vote', votes[seat] ?? null);
  g.play(1, 'reveal-exile-vote');
}

function finishDeaths(g, badge = null) {
  while (['last-words', 'badge'].includes(g.match.phase)) {
    if (g.match.phase === 'last-words') g.play(1, 'finish-speech');
    else g.play(g.match.sheriff, 'badge', badge);
  }
}

function recognize(g) {
  g.play(g.role('wolf'), 'night-action', 'confirm');
}

function goToNextNight(g) {
  openVote(g);
  vote(g);
  finishDeaths(g);
  g.play(1, 'next-night');
}

function nightChoice(g, action, choice) {
  const seat = g.match.night.step?.seats[0];
  assert.equal(g.action(seat, 'night-action')?.action, action);
  g.play(seat, 'night-action', choice);
}

function latest(g, kind) {
  return g.spectator.history.findLast(event => event.kind === kind);
}

test('the animal preset deals the official roster and preserves private first-night recognition', () => {
  assert.deepEqual(deck, [
    'alpaca', 'alpaca', 'alpaca', 'alpaca', 'wolf', 'wolf', 'wolf', 'wolfBeauty', 'bear', 'foxCub', 'pufferfish', 'whiteCat',
  ]);
  const g = game();
  assert.deepEqual(g.match.night.order, ['knife']);
  assert.deepEqual(g.action(5, 'night-action'), { kind: 'night-action', options: ['confirm'], action: 'wolf-recognition' });
  assert.deepEqual(g.view(8).self.teammates, [5, 6, 7]);
  assert.equal(g.view(1).self.teammates, undefined);
  assert.equal(g.spectator.self, undefined);
  assert.equal(g.spectator.roster, undefined);
  assert.equal(g.submit(8, 'night-action', 1), false);
  recognize(g);
  assert.deepEqual(g.view(8).self.teammates, [5, 6, 7]);
  assert.equal(latest(g, 'bear-signal'), undefined);
  publish(g);
  assert.deepEqual(latest(g, 'bear-signal'), { round: 1, phase: 'night', kind: 'bear-signal', roared: true });
  assert.equal(g.spectator.history.at(-1).kind, 'night-result');
});

test('bear uses circular post-night neighbors and preserves the result through a dawn self-destruct', () => {
  const g = game(['bear', 'alpaca', 'wolf', 'foxCub', 'pufferfish', 'whiteCat',
    'wolfBeauty', 'alpaca', 'wolf', 'wolf', 'alpaca', 'alpaca']);
  recognize(g);
  publish(g);
  assert.equal(latest(g, 'bear-signal').roared, false);
  goToNextNight(g);
  nightChoice(g, 'foxCub', null);
  nightChoice(g, 'knife', 2);
  nightChoice(g, 'charm', 4);
  assert.deepEqual(g.spectator.departed, []);
  assert.equal(latest(g, 'bear-signal').round, 1);
  g.play(3, 'self-destruct');
  assert.equal(latest(g, 'bear-signal').roared, true);
  assert.equal(latest(g, 'bear-signal').round, 2);
  assert.deepEqual(g.spectator.departed, [2, 3]);
  g.play(1, 'next-night');
  nightChoice(g, 'foxCub', null);
  nightChoice(g, 'knife', 1);
  nightChoice(g, 'charm', 6);
  publish(g);
  assert.equal(latest(g, 'bear-signal').roared, false);
});

test('a cat flipped by exile is untargetable at night and leaves on a legal self-destruct', () => {
  const g = game();
  recognize(g);
  publish(g);
  openVote(g);
  vote(g, { 1: 12, 5: 12 });
  assert.equal(g.match.phase, 'next-night');
  assert.equal(g.spectator.revealedRoles[12], 'whiteCat');
  assert.ok(!g.spectator.departed.includes(12));
  g.play(1, 'next-night');
  for (const [seat, choice] of [[10, null], [5, null], [8, 1]]) {
    assert.ok(!g.action(seat, 'night-action').options.includes(12));
    assert.equal(g.submit(seat, 'night-action', 12), false);
    g.play(seat, 'night-action', choice);
  }
  // The board keeps the pending state when resumed from its persisted JSON shape.
  g.room.match = JSON.parse(JSON.stringify(g.match));
  g.play(5, 'self-destruct');
  assert.deepEqual(g.spectator.departed, [5, 12]);
  assert.equal(latest(g, 'departed').seat, 12);
  assert.equal(g.match.phase, 'last-words');
  assert.equal(g.spectator.speaker, 12);
  finishDeaths(g);
  assert.equal(g.match.phase, 'next-night');
});

test('a knife-hit cat flips at publication and can vote and hold the badge until the final ballot', () => {
  const g = game();
  recognize(g);
  publish(g, 12);
  goToNextNight(g);
  nightChoice(g, 'foxCub', null);
  nightChoice(g, 'knife', 12);
  nightChoice(g, 'charm', 3);
  assert.equal(g.spectator.revealedRoles, undefined);
  publish(g);
  assert.equal(g.spectator.sheriff, 12);
  assert.equal(g.spectator.revealedRoles[12], 'whiteCat');
  assert.deepEqual(g.spectator.departed, []);
  g.play(12, 'direction', 1);
  g.play(1, 'open-exile');
  assert.equal(g.submit(12, 'nominate', [12]), false);
  g.play(12, 'nominate', []);
  assert.ok(g.action(12, 'vote').options.includes(2));
  assert.equal(g.submit(5, 'vote', 12), false);
  vote(g, { 12: 2 });
  assert.deepEqual(g.spectator.departed, [2]);
  g.play(1, 'finish-speech');
  assert.deepEqual(g.spectator.departed, [2, 12]);
  assert.deepEqual(g.action(12, 'badge').options.includes(1), true);
  g.play(12, 'badge', 1);
  assert.equal(g.spectator.sheriff, 1);
});

test('fox can defer, blocks both wolf effects privately, and clears the previous charm', () => {
  const g = game();
  recognize(g);
  publish(g);
  goToNextNight(g);
  nightChoice(g, 'foxCub', null);
  nightChoice(g, 'knife', null);
  nightChoice(g, 'charm', 1);
  publish(g);
  goToNextNight(g);
  const before = g.match.window;
  nightChoice(g, 'foxCub', 8);
  assert.equal(g.submit(10, 'night-action', 5, before), false);
  assert.deepEqual(g.view(10).self.inspections, []);
  assert.ok(!Object.hasOwn(g.spectator, 'night'));
  nightChoice(g, 'knife', 4);
  assert.ok(!g.action(8, 'night-action').options.includes(1), 'the nominal prompt does not disclose the block');
  nightChoice(g, 'charm', 2);
  assert.equal(g.player(8).previousCharm, undefined);
  assert.equal(g.match.night.charm, undefined);
  publish(g);
  assert.deepEqual(latest(g, 'night-result').seats, []);
  goToNextNight(g);
  assert.equal(g.action(10, 'night-action'), undefined);
  nightChoice(g, 'knife', null);
  assert.ok(g.action(8, 'night-action').options.includes(1));
  nightChoice(g, 'charm', 1);
});

test('a fox choice of a good player spends the use and leaves the knife effective', () => {
  const g = game();
  recognize(g);
  publish(g);
  goToNextNight(g);
  nightChoice(g, 'foxCub', 1);
  nightChoice(g, 'knife', 2);
  nightChoice(g, 'charm', 3);
  publish(g);
  assert.deepEqual(latest(g, 'night-result').seats, [2]);
  goToNextNight(g);
  assert.equal(g.action(10, 'night-action'), undefined);
});

test('a fox choice of an ordinary wolf blocks the knife but preserves the beauty’s charm', () => {
  const g = game();
  recognize(g);
  publish(g);
  goToNextNight(g);
  nightChoice(g, 'foxCub', 5);
  nightChoice(g, 'knife', 2);
  nightChoice(g, 'charm', 3);
  publish(g);
  assert.deepEqual(latest(g, 'night-result').seats, []);
  openVote(g);
  vote(g, { 1: 8 });
  finishDeaths(g);
  assert.equal(latest(g, 'charmed').seat, 3);
});

for (const charm of [1, 11]) {
  test(`another exile resolves last words, charm and the badge before the pufferfish window, with charm on seat ${charm}`, () => {
    const g = game();
    recognize(g);
    publish(g, 8);
    goToNextNight(g);
    nightChoice(g, 'foxCub', null);
    nightChoice(g, 'knife', null);
    nightChoice(g, 'charm', charm);
    publish(g);
    openVote(g);
    vote(g, { 1: 11, 2: 8, 3: 8, 4: 8, 5: 11 });
    assert.equal(g.spectator.speaker, 8);
    assert.equal(g.action(11, 'pufferfish'), undefined);
    g.play(1, 'finish-speech');
    assert.equal(latest(g, 'charmed').seat, charm);
    assert.equal(g.match.phase, 'badge');
    g.play(8, 'badge', null);
    if (charm === 11) {
      assert.equal(g.match.phase, 'next-night');
      assert.equal(g.spectator.revealedRoles, undefined);
    } else {
      assert.equal(g.spectator.phase, 'death-resolution');
      assert.equal(g.spectator.revealedRoles, undefined);
      assert.equal(g.action(1, 'pufferfish'), undefined);
      g.play(11, 'pufferfish', true);
      assert.deepEqual(latest(g, 'pufferfish-blast').seats, [5]);
      assert.equal(g.spectator.revealedRoles[11], 'pufferfish');
    }
  });
}

test('only a final PK ballot counts, even when it ties again', () => {
  const g = game();
  recognize(g);
  publish(g);
  openVote(g);
  vote(g, { 3: 11, 4: 2 });
  assert.equal(g.match.phase, 'exile-runoff-speech');
  assert.equal(g.action(11, 'pufferfish'), undefined);
  g.play(1, 'open-exile');
  vote(g, { 5: 11, 6: 2 });
  g.play(11, 'pufferfish', true);
  assert.deepEqual(latest(g, 'pufferfish-blast').seats, [5]);
  assert.deepEqual(g.spectator.departed, [5]);
});

test('self-destruct during vote-triggered PK departs the pending cat without a pufferfish window', () => {
  const g = game();
  recognize(g);
  publish(g);
  openVote(g);
  vote(g, { 1: 12 });
  g.play(1, 'next-night');
  nightChoice(g, 'foxCub', null);
  nightChoice(g, 'knife', null);
  nightChoice(g, 'charm', 1);
  publish(g);
  openVote(g);
  vote(g, { 1: 11, 3: 2 });
  assert.equal(g.match.phase, 'exile-runoff-speech');
  assert.ok(!g.spectator.departed.includes(12));
  g.play(5, 'self-destruct');
  assert.equal(g.action(11, 'pufferfish'), undefined);
  assert.deepEqual(g.spectator.departed, [5, 12]);
  finishDeaths(g);
  assert.equal(g.match.phase, 'next-night');
});

test('a blast flips the white cat and repeated harm from the beauty does not end the delay', () => {
  const g = game();
  recognize(g);
  publish(g);
  goToNextNight(g);
  nightChoice(g, 'foxCub', null);
  nightChoice(g, 'knife', null);
  nightChoice(g, 'charm', 12);
  publish(g);
  openVote(g);
  vote(g, { 1: 2, 3: 2, 4: 2, 8: 11, 12: 11 });
  finishDeaths(g);
  g.play(11, 'pufferfish', true);
  assert.deepEqual(latest(g, 'pufferfish-blast').seats, [8]);
  assert.equal(g.spectator.revealedRoles[12], 'whiteCat');
  assert.ok(!g.spectator.departed.includes(12));
  assert.equal(g.player(12).whiteCatPending.cause, 'pufferfish');
  assert.equal(latest(g, 'charmed'), undefined);
  g.play(1, 'next-night');
  nightChoice(g, 'foxCub', null);
  nightChoice(g, 'knife', null);
  publish(g);
  openVote(g);
  vote(g);
  assert.ok(g.spectator.departed.includes(12));
});

test('a charm flips the white cat, which still counts as a neighboring survivor and cannot be blasted again', () => {
  const g = game(['bear', 'whiteCat', 'wolf', 'wolf', 'wolfBeauty', 'foxCub',
    'pufferfish', 'alpaca', 'wolf', 'alpaca', 'alpaca', 'alpaca']);
  recognize(g);
  publish(g);
  goToNextNight(g);
  nightChoice(g, 'foxCub', null);
  nightChoice(g, 'knife', null);
  nightChoice(g, 'charm', 2);
  publish(g);
  openVote(g);
  vote(g, { 1: 5 });
  finishDeaths(g);
  assert.equal(g.spectator.revealedRoles[2], 'whiteCat');
  assert.ok(!g.spectator.departed.includes(2));
  g.play(1, 'next-night');
  nightChoice(g, 'foxCub', null);
  nightChoice(g, 'knife', null);
  publish(g);
  assert.equal(latest(g, 'bear-signal').roared, false, 'the cat shields the wolf in seat 3 from bear');
  openVote(g);
  vote(g, { 1: 8, 2: 7, 3: 7, 10: 8, 11: 8 });
  finishDeaths(g);
  g.play(7, 'pufferfish', true);
  assert.deepEqual(latest(g, 'pufferfish-blast').seats, [3]);
  assert.equal(latest(g, 'departed').seat, 2);
});

for (const terminal of ['exile', 'self-destruct', 'abstention']) {
  test(`the end-of-day ${terminal} checks the last wolf and pending last god in order`, () => {
    const g = game();
    recognize(g);
    publish(g);
    openVote(g);
    vote(g, { 1: 6, 2: 6, 3: 6, 5: 11, 8: 11 });
    finishDeaths(g);
    g.play(11, 'pufferfish', true);
    g.play(1, 'next-night');
    nightChoice(g, 'foxCub', null);
    nightChoice(g, 'knife', 9);
    publish(g);
    goToNextNight(g);
    nightChoice(g, 'foxCub', null);
    nightChoice(g, 'knife', 10);
    publish(g);
    goToNextNight(g);
    nightChoice(g, 'knife', 11);
    publish(g);
    openVote(g);
    vote(g, { 1: 12 });
    assert.equal(g.spectator.revealedRoles[12], 'whiteCat');
    g.play(1, 'next-night');
    nightChoice(g, 'knife', null);
    publish(g);
    if (terminal === 'self-destruct') {
      g.play(7, 'self-destruct');
    } else {
      openVote(g);
      vote(g, terminal === 'exile' ? { 1: 7 } : {});
    }
    const catLeaves = terminal === 'abstention';
    assert.equal(g.spectator.winner, catLeaves ? 'wolves' : 'village');
    assert.equal(g.spectator.departed.includes(12), catLeaves);
    assert.equal(latest(g, 'departed')?.seat, catLeaves ? 12 : undefined);
  });
}

for (const order of [deck, [...deck].reverse()]) {
  test(`a pufferfish voted out can remove every wolf and alpaca in one batch with seat order starting ${order[0]}`, () => {
    const g = game(order);
    recognize(g);
    publish(g);
    const pufferfish = g.role('pufferfish');
    openVote(g);
    const wolvesAndAlpacas = g.match.players.filter(player => ['wolf', 'wolfBeauty', 'alpaca'].includes(player.role));
    vote(g, Object.fromEntries(wolvesAndAlpacas.map(player => [player.seat, pufferfish])));
    assert.equal(g.player(pufferfish).death, undefined);
    g.play(pufferfish, 'pufferfish', true);
    assert.equal(g.spectator.winner, 'wolves');
    assert.equal(g.player(pufferfish).death, undefined);
    assert.deepEqual(g.spectator.departed, wolvesAndAlpacas.map(player => player.seat));
  });
}

test('a knife kill reveals a spent pufferfish and suppresses the beauty during the day', () => {
  const g = game();
  recognize(g);
  publish(g);
  openVote(g);
  vote(g, { 1: 2, 3: 2, 5: 11 });
  finishDeaths(g);
  g.play(11, 'pufferfish', true);
  g.play(1, 'next-night');
  nightChoice(g, 'foxCub', null);
  nightChoice(g, 'knife', 11);
  nightChoice(g, 'charm', 4);
  assert.ok(!g.spectator.departed.includes(11));
  publish(g);
  assert.equal(g.spectator.revealedRoles[11], 'pufferfish');
  assert.ok(g.spectator.departed.includes(11));
  openVote(g);
  vote(g, { 1: 8, 6: 8 });
  finishDeaths(g);
  assert.ok(!g.spectator.departed.includes(4));
  assert.equal(latest(g, 'charmed'), undefined);
});
