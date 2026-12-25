const test = require('node:test');
const assert = require('node:assert');
const { attendanceCycle, lastFriday, fridaysBetween } = require('../utils/attendanceCycle');

const row = (date, status = 'present') => ({ date, status });

test('Friday helpers', () => {
  assert.strictEqual(lastFriday('2026-12-25'), '2026-12-25'); // Friday itself
  assert.strictEqual(lastFriday('2026-12-27'), '2026-12-25'); // Sunday
  assert.strictEqual(lastFriday('2026-12-20'), '2026-12-18');
  assert.deepStrictEqual(fridaysBetween('2026-11-20', '2026-12-18'),
    ['2026-11-27', '2026-12-04', '2026-12-11', '2026-12-18']);
  assert.deepStrictEqual(fridaysBetween('2026-12-18', '2026-12-18'), []);
});

test('a child at 4 Dec, 11 Dec, 18 Dec and 25 Dec is 1 of 4 in the cycle that starts 25 Dec', () => {
  const cycle = attendanceCycle({
    records: [row('2026-12-25'), row('2026-12-18'), row('2026-12-11'), row('2026-12-04'), row('2026-11-27', 'absent')],
    resetDate: '2026-12-18',
    previousResetDate: '2026-11-20',
    today: '2026-12-25',
  });
  assert.strictEqual(cycle.firstFriday, '2026-12-25');
  assert.deepStrictEqual(cycle.fridays.map(f => f.date),
    ['2026-12-25', '2027-01-01', '2027-01-08', '2027-01-15']);
  assert.deepStrictEqual(cycle.fridays.map(f => f.status), ['present', null, null, null]);
  assert.strictEqual(cycle.attended, 1);
  assert.strictEqual(cycle.streak, 1);
  assert.strictEqual(cycle.remaining, 3);
  assert.strictEqual(cycle.complete, false);
  assert.strictEqual(cycle.completionDate, '2027-01-15');
  assert.strictEqual(cycle.giftDate, '2027-01-22');

  // The cycle that ended on 18 Dec is still readable: 3 of 4, so no gift.
  assert.strictEqual(cycle.previous.attended, 3);
  assert.deepStrictEqual(cycle.previous.fridays.map(f => f.date),
    ['2026-11-27', '2026-12-04', '2026-12-11', '2026-12-18']);
  assert.strictEqual(cycle.previous.complete, false);
  assert.strictEqual(cycle.previous.giftDelivered, false);
});

test('the same child reads the same on the Sunday after', () => {
  const cycle = attendanceCycle({
    records: [row('2026-12-25'), row('2026-12-18'), row('2026-12-11'), row('2026-12-04')],
    resetDate: '2026-12-18',
    previousResetDate: '2026-11-20',
    today: '2026-12-27',
  });
  assert.strictEqual(cycle.firstFriday, '2026-12-25');
  assert.strictEqual(cycle.streak, 1);
  assert.strictEqual(cycle.remaining, 3);
});

test('four in a row inside the cycle completes it', () => {
  const cycle = attendanceCycle({
    records: ['2026-11-27', '2026-12-04', '2026-12-11', '2026-12-18'].map(d => row(d)),
    resetDate: '2026-11-20',
    today: '2026-12-18',
  });
  assert.strictEqual(cycle.attended, 4);
  assert.strictEqual(cycle.streak, 4);
  assert.strictEqual(cycle.complete, true);
  assert.strictEqual(cycle.remaining, 0);
  assert.strictEqual(cycle.completionDate, '2026-12-18');
  assert.strictEqual(cycle.giftDate, '2026-12-25');
});

test('a missed Friday restarts the count but keeps the cycle history', () => {
  const cycle = attendanceCycle({
    records: [row('2026-12-25'), row('2026-12-18'), row('2026-12-11', 'absent'), row('2026-12-04')],
    resetDate: '2026-11-20',
    today: '2026-12-25',
  });
  assert.strictEqual(cycle.attended, 3);
  assert.strictEqual(cycle.streak, 2);
  assert.strictEqual(cycle.remaining, 2);
  assert.strictEqual(cycle.completionDate, '2027-01-08');
});

test("today's unrecorded Friday waits instead of breaking the streak", () => {
  const cycle = attendanceCycle({
    records: [row('2026-12-25')],
    resetDate: '2026-12-18',
    today: '2027-01-01',
  });
  assert.strictEqual(cycle.fridays[1].date, '2027-01-01');
  assert.strictEqual(cycle.fridays[1].pending, true);
  assert.strictEqual(cycle.streak, 1);
  assert.strictEqual(cycle.remaining, 3);
});

test('a recorded absence today breaks the streak', () => {
  const cycle = attendanceCycle({
    records: [row('2027-01-01', 'absent'), row('2026-12-25')],
    resetDate: '2026-12-18',
    today: '2027-01-01',
  });
  assert.strictEqual(cycle.streak, 0);
  assert.strictEqual(cycle.remaining, 4);
  assert.strictEqual(cycle.completionDate, '2027-01-29');
});

test('a child without a reset marker falls back to the last four Fridays', () => {
  const cycle = attendanceCycle({
    records: [row('2026-12-25'), row('2026-12-11'), row('2026-11-27')],
    today: '2026-12-25',
  });
  assert.strictEqual(cycle.resetDate, null);
  assert.deepStrictEqual(cycle.fridays.map(f => f.date),
    ['2026-12-04', '2026-12-11', '2026-12-18', '2026-12-25']);
  assert.strictEqual(cycle.attended, 2);
  assert.strictEqual(cycle.streak, 1);
});

test('late is not counted as present', () => {
  const cycle = attendanceCycle({
    records: [row('2026-12-25', 'late')],
    resetDate: '2026-12-18',
    today: '2026-12-25',
  });
  assert.strictEqual(cycle.attended, 0);
  assert.strictEqual(cycle.streak, 0);
  assert.strictEqual(cycle.fridays[0].status, 'late');
});
