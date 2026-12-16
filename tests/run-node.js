// Node ile çalıştırma: node tests/run-node.js  (GitHub Actions da bunu çalıştırır)
const assert = require('node:assert');
const GameLogic = require('../game-logic.js');
const defineTests = require('./game-logic.tests.js');

let passed = 0, failed = 0;
defineTests(GameLogic, (name, fn) => {
    try { fn(); passed++; console.log('✓ ' + name); }
    catch (e) { failed++; console.log('✗ ' + name + '\n    ' + e.message); }
}, (actual, expected) => assert.strictEqual(actual, expected));

console.log(`\n${passed} geçti, ${failed} başarısız`);
process.exit(failed ? 1 : 0);
