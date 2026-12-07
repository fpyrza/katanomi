// Tests για τον αλγόριθμο κατανομής εδρών (Ν. 1264/1982, άρθρο 12).
// Εκτέλεση: node tests/calculateSeats.test.js
const fs = require('fs');
const path = require('path');
const assert = require('assert');

const html = fs.readFileSync(path.join(__dirname, '..', 'index.html'), 'utf8');
const start = html.indexOf('function calculateSeats');
const end = html.indexOf('function updateRealTimeInfo');
global.manualTieWinners = {};
eval(html.slice(start, end)
    .replace('function calculateSeats', 'global.calculateSeats = function')
    .replace('const OLME_MEASURE', 'global.OLME_MEASURE')
    .replace('function olmeDelegates', 'global.olmeDelegates = function'));

function run(votes, seats, ties = {}) {
    global.manualTieWinners = ties;
    const parties = votes.map((v, i) => ({ name: 'P' + i, votes: v, inputId: 'P' + i }));
    const total = votes.reduce((a, b) => a + b, 0);
    const result = calculateSeats(parties, total, seats, true);
    return { result, seats: parties.map(p => p.seats), parties };
}

let passed = 0;
function test(name, fn) { fn(); passed++; console.log('✔ ' + name); }

test('Α΄ κατανομή μόνο', () => {
    const { result, seats } = run([200, 100, 100], 4); // μέτρο 100
    assert.strictEqual(result.measure, 100);
    assert.deepStrictEqual(seats, [2, 1, 1]);
});

test('Β΄ κατανομή: μόνο όσοι πήραν έδρα στην Α΄ και υπόλοιπο > 1/3 μέτρου', () => {
    // 7 έδρες, 300 έγκυρα, μέτρο 42, όριο 14
    const { seats, parties } = run([130, 110, 60], 7);
    assert.deepStrictEqual(parties.map(p => p.seatsA), [3, 2, 1]);
    assert.deepStrictEqual(parties.map(p => p.rem), [4, 26, 18]);
    // 1 έδρα μένει: πάει στο μεγαλύτερο υπόλοιπο πάνω από το όριο
    assert.deepStrictEqual(parties.map(p => p.seatsB), [0, 1, 0]);
    assert.deepStrictEqual(seats, [3, 3, 1]);
});

test('Συνδυασμός χωρίς έδρα στην Α΄ δεν παίρνει στη Β΄, αλλά μπορεί στη Γ΄', () => {
    // μέτρο 50: ο P2 (40 ψήφοι) έχει 0 έδρες στην Α΄
    const { seats, parties } = run([210, 100, 40], 7);
    assert.strictEqual(parties[2].seatsB, 0);
    assert.strictEqual(parties[2].seatsC, 1);
    assert.deepStrictEqual(seats, [4, 2, 1]);
});

test('Το σύνολο εδρών ισούται με τις διαθέσιμες (κανονικά δεδομένα)', () => {
    for (let k = 0; k < 20000; k++) {
        const n = 2 + (k % 6), s = 3 + (k % 9);
        const votes = Array.from({ length: n }, (_, i) => ((k * 7919 + i * 104729) % 400));
        const total = votes.reduce((a, b) => a + b, 0);
        if (total < s * s) continue;
        const { result, seats } = run(votes, s);
        if (result.tieDetected) continue;
        assert.strictEqual(seats.reduce((a, b) => a + b, 0), s, JSON.stringify({ votes, s }));
    }
});

test('Πολύ λίγα έγκυρα: επισημαίνεται υπερβολική Α΄ κατανομή', () => {
    // 20 έγκυρα, 7 έδρες, μέτρο 2 → η Α΄ δίνει 10 έδρες
    const { result } = run([10, 10], 7);
    assert.strictEqual(result.allocatedA, 10);
    assert.strictEqual(result.overAllocated, 3);
    assert.strictEqual(run([130, 110, 60], 7).result.overAllocated, 0);
});

test('Ισοψηφία στη Β΄: ζητείται κλήρωση', () => {
    // 4 έδρες, μέτρο 22, υπόλοιπα 8/8/8 > 7.33, 1 έδρα για 3 συνδυασμούς
    const { result } = run([30, 30, 30], 4);
    assert.ok(result.tieDetected);
    assert.strictEqual(result.tieData.phaseKey, 'B');
    assert.strictEqual(result.tieData.contestedSeats, 1);
});

test('Ισοψηφία στη Γ΄: ζητείται κλήρωση', () => {
    // 5 έδρες, μέτρο 32, υπόλοιπα 9/9/9 < 10.67 → καμία στη Β΄
    const { result } = run([41, 41, 41, 30, 7], 5);
    assert.ok(result.tieDetected);
    assert.strictEqual(result.tieData.phaseKey, 'C');
});

test('Κλήρωση: κάθε συνδυασμός κερδίζει το πολύ μία έδρα ανά φάση', () => {
    // 5 έδρες, μέτρο 18, 3 ισόπαλοι για 2 έδρες στη Β΄
    assert.strictEqual(run([30, 30, 30], 5).result.tieData.contestedSeats, 2);
    // Μία επιλογή αφήνει ακόμα 1 έδρα για κλήρωση (πριν, η διπλή επιλογή του ίδιου έδινε 2 έδρες)
    const oneWinner = run([30, 30, 30], 5, { 'B|P0': true });
    assert.ok(oneWinner.result.tieDetected);
    assert.strictEqual(oneWinner.result.tieData.contestedSeats, 1);
    const resolved = run([30, 30, 30], 5, { 'B|P0': true, 'B|P2': true });
    assert.ok(!resolved.result.tieDetected);
    assert.deepStrictEqual(resolved.seats, [2, 1, 2]);
    assert.ok(resolved.parties[0].wonByTie && resolved.parties[2].wonByTie);
});

test('Επιλογή κλήρωσης της Γ΄ δεν μετράει στη Β΄', () => {
    const r = run([30, 30, 30], 5, { 'C|P0': true });
    assert.ok(r.result.tieDetected);
    assert.strictEqual(r.result.tieData.phaseKey, 'B');
    assert.strictEqual(r.result.tieData.contestedSeats, 2);
});

test('Ίσα υπόλοιπα με διαφορετικές ψήφους στη Β΄: κλήρωση, όχι οι ψήφοι', () => {
    // 7 έδρες, μέτρο 40: P0 140 (3, υπόλοιπο 20), P1 100 (2, υπόλοιπο 20) για 1 έδρα
    const { result } = run([140, 100, 40], 7);
    assert.ok(result.tieDetected);
    assert.strictEqual(result.tieData.phaseKey, 'B');
    assert.deepStrictEqual(result.tieData.parties.map(p => p.name).sort(), ['P0', 'P1']);
    assert.strictEqual(result.tieData.contestedSeats, 1);
    const won = run([140, 100, 40], 7, { 'B|P1': true });
    assert.ok(!won.result.tieDetected);
    assert.deepStrictEqual(won.seats, [3, 3, 1]);
});

test('Ίσα υπόλοιπα με διαφορετικές ψήφους στη Γ΄: κλήρωση, όχι οι ψήφοι', () => {
    // 7 έδρες, 278 έγκυρα, μέτρο 39, όριο 13: κανείς στη Β΄, 1 έδρα στη Γ΄
    // P2 88 ψήφοι (2 έδρες, υπόλοιπο 10) και P3 10 ψήφοι (0 έδρες, υπόλοιπο 10)
    const { result } = run([86, 48, 88, 10, 46], 7);
    assert.ok(result.tieDetected);
    assert.strictEqual(result.tieData.phaseKey, 'C');
    assert.deepStrictEqual(result.tieData.parties.map(p => p.name).sort(), ['P2', 'P3']);
    const won = run([86, 48, 88, 10, 46], 7, { 'C|P3': true });
    assert.deepStrictEqual(won.seats, [2, 1, 2, 1, 1]);
});

test('Συνδυασμός χωρίς ψήφους δεν παίρνει έδρα ούτε μπαίνει σε κλήρωση', () => {
    const { result, seats } = run([140, 100, 40, 0, 0], 7, { 'B|P0': true });
    assert.ok(!result.tieDetected);
    assert.deepStrictEqual(seats.slice(3), [0, 0]);
});

test('Αντιπρόσωποι ΟΛΜΕ: όρια του άρθρου 9 §3', () => {
    const cases = { 0: 0, 49: 0, 50: 1, 51: 1, 99: 1, 100: 1, 149: 1, 150: 1, 151: 2, 200: 2, 250: 2, 251: 3, 1050: 10, 1051: 11 };
    for (const [voters, expected] of Object.entries(cases)) {
        assert.strictEqual(olmeDelegates(Number(voters)), expected, `ψηφίσαντες ${voters}`);
    }
});

console.log(`\n${passed} tests πέρασαν.`);
