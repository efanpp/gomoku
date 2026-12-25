'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const htmlPath = path.join(__dirname, '..', '五子棋.html');
const html = fs.readFileSync(htmlPath, 'utf8');
const scriptMatches = [...html.matchAll(/<script(?:\s[^>]*)?>([\s\S]*?)<\/script>/gi)];
assert.equal(scriptMatches.length, 1, '五子棋.html 应仅包含一个内联 <script>');

function makeClassList() {
  const classes = new Set();

  return {
    add(...names) {
      names.forEach((name) => classes.add(name));
    },
    remove(...names) {
      names.forEach((name) => classes.delete(name));
    },
    toggle(name, force) {
      const enabled = force === undefined ? !classes.has(name) : Boolean(force);
      if (enabled) classes.add(name);
      else classes.delete(name);
      return enabled;
    }
  };
}

function makeElement() {
  return {
    children: [],
    classList: makeClassList(),
    dataset: {},
    disabled: false,
    hidden: false,
    innerHTML: '',
    textContent: '',
    appendChild(child) {
      this.children.push(child);
      return child;
    },
    addEventListener() {},
    querySelectorAll() {
      return [];
    },
    setAttribute(name, value) {
      this[name] = String(value);
    }
  };
}

const elements = new Map();
function getElement(key) {
  if (!elements.has(key)) elements.set(key, makeElement());
  return elements.get(key);
}

const documentStub = {
  createElement: makeElement,
  createElementNS: makeElement,
  getElementById: getElement,
  querySelector: getElement,
  querySelectorAll() {
    return [];
  }
};

const windowStub = {
  localStorage: {
    getItem() {
      return null;
    },
    setItem() {}
  }
};

const sandbox = {
  document: documentStub,
  window: windowStub
};
vm.runInNewContext(scriptMatches[0][1], sandbox, { filename: htmlPath });

const core = windowStub.__GOMOKU_CORE__;
assert.ok(core, '五子棋.html 应导出 window.__GOMOKU_CORE__');

const {
  SIZE,
  BLACK,
  WHITE,
  EMPTY,
  isPlacementLegal,
  getForbiddenTypeAfterPlacement,
  classifyPlacedMove,
  chooseBestMove,
  describeWinningLine,
  classifyMatchOutcome,
  parseMatchStats,
  DIFFICULTIES
} = core;

assert.equal(SIZE, 15);
assert.equal(BLACK, 1);
assert.equal(WHITE, 2);
assert.equal(EMPTY, 0);

const idx = (r, c) => r * SIZE + c;

function createState(stones) {
  const state = new Int8Array(SIZE * SIZE);
  for (const [r, c, player] of stones) {
    const target = idx(r, c);
    assert.equal(state[target], EMPTY, `重复设置落点 (${r}, ${c})`);
    state[target] = player;
  }
  return state;
}

function testRenjuOpenFourThreeWins() {
  const target = idx(7, 8);
  const before = createState([
    [7, 5, BLACK],
    [7, 6, BLACK],
    [7, 7, BLACK],
    [6, 8, BLACK],
    [8, 8, BLACK],
    [7, 4, WHITE]
  ]);
  const placed = new Int8Array(before);
  placed[target] = BLACK;

  assert.equal(isPlacementLegal(before, target, BLACK, 'renju'), true);
  assert.equal(getForbiddenTypeAfterPlacement(placed, target), null);
  const decision = classifyPlacedMove(placed, target, BLACK, 'renju');
  assert.equal(decision.legal, true);
  assert.equal(decision.result, null);
}

function testRenjuOverlineForbidden() {
  const target = idx(7, 10);
  const before = createState([
    [7, 6, BLACK],
    [7, 7, BLACK],
    [7, 8, BLACK],
    [7, 9, BLACK],
    [7, 11, BLACK],
    [7, 5, WHITE],
    [7, 12, WHITE]
  ]);
  const placed = new Int8Array(before);
  placed[target] = BLACK;

  assert.equal(getForbiddenTypeAfterPlacement(placed, target), 'overline');
  assert.equal(isPlacementLegal(before, target, BLACK, 'renju'), false);
  assert.equal(
    classifyPlacedMove(placed, target, BLACK, 'renju').forbiddenType,
    'overline'
  );
}

function testAntiFiveLoses() {
  const target = idx(7, 9);
  const state = createState([
    [7, 5, WHITE],
    [7, 6, WHITE],
    [7, 7, WHITE],
    [7, 8, WHITE],
    [7, 4, BLACK],
    [7, 9, WHITE]
  ]);
  const decision = classifyPlacedMove(state, target, WHITE, 'anti');

  assert.equal(decision.result, 'loss');
  assert.equal(decision.winner, BLACK);
}

function testStandardFiveWins() {
  const target = idx(7, 9);
  const state = createState([
    [7, 5, BLACK],
    [7, 6, BLACK],
    [7, 7, BLACK],
    [7, 8, BLACK],
    [7, 4, WHITE],
    [7, 9, BLACK]
  ]);
  const decision = classifyPlacedMove(state, target, BLACK, 'standard');

  assert.equal(decision.result, 'win');
  assert.equal(decision.winner, BLACK);
}

function testMasterAiBlocksOpenFour() {
  const state = createState([
    [7, 5, BLACK],
    [7, 6, BLACK],
    [7, 7, BLACK],
    [7, 8, BLACK],
    [7, 4, WHITE]
  ]);
  const move = chooseBestMove(DIFFICULTIES.master, state);

  assert.ok(move, 'AI 应返回合法落点');
  assert.equal(move.r, 7);
  assert.equal(move.c, 9);
}

function testDescribeWinningLineDirections() {
  const cases = [
    {
      line: [[5, 2], [5, 3], [5, 4], [5, 5], [5, 6]],
      direction: 'horizontal',
      label: '横向五连',
      start: { r: 5, c: 2 },
      end: { r: 5, c: 6 }
    },
    {
      line: [[2, 7], [3, 7], [4, 7], [5, 7], [6, 7]],
      direction: 'vertical',
      label: '纵向五连',
      start: { r: 2, c: 7 },
      end: { r: 6, c: 7 }
    },
    {
      line: [[2, 2], [3, 3], [4, 4], [5, 5], [6, 6]],
      direction: 'diagonal-down',
      label: '斜向五连（左上→右下）',
      start: { r: 2, c: 2 },
      end: { r: 6, c: 6 }
    },
    {
      line: [[2, 10], [3, 9], [4, 8], [5, 7], [6, 6]],
      direction: 'diagonal-up',
      label: '斜向五连（右上→左下）',
      start: { r: 2, c: 10 },
      end: { r: 6, c: 6 }
    }
  ];

  for (const item of cases) {
    const line = item.line.map(([r, c]) => idx(r, c)).reverse();
    const result = describeWinningLine(line);
    assert.equal(result.direction, item.direction);
    assert.equal(result.label, item.label);
    assert.equal(result.start.r, item.start.r);
    assert.equal(result.start.c, item.start.c);
    assert.equal(result.end.r, item.end.r);
    assert.equal(result.end.c, item.end.c);
    assert.equal(
      result.text,
      `${item.label} · (${item.start.r},${item.start.c})→(${item.end.r},${item.end.c})`
    );
  }
}

function testDescribeWinningLineOverline() {
  const line = [[4, 3], [4, 4], [4, 5], [4, 6], [4, 7], [4, 8]]
    .map(([r, c]) => idx(r, c))
    .reverse();
  const result = describeWinningLine(line);

  assert.equal(result.direction, 'horizontal');
  assert.equal(result.label, '横向五连');
  assert.equal(result.start.r, 4);
  assert.equal(result.start.c, 3);
  assert.equal(result.end.r, 4);
  assert.equal(result.end.c, 8);
  assert.equal(result.text, '横向五连 · (4,3)→(4,8)');
}

function testDescribeWinningLineRejectsInvalidInput() {
  const tooShort = [[0, 0], [0, 1], [0, 2], [0, 3]].map(([r, c]) => idx(r, c));
  const notStraight = [[0, 0], [0, 1], [0, 2], [0, 3], [1, 0]].map(([r, c]) => idx(r, c));

  assert.throws(() => describeWinningLine(tooShort), /至少需要包含 5/);
  assert.throws(() => describeWinningLine(notStraight), /不在同一直线上/);
}

function testClassifyMatchOutcome() {
  const classify = (winner, mode, gameplay) => ({
    ...classifyMatchOutcome(winner, { mode, gameplay })
  });
  const zero = { total: 0, win: 0, loss: 0, draw: 0 };

  assert.deepEqual(classify('black', 'casual', 'standard'), { ...zero, total: 1, win: 1 });
  assert.deepEqual(classify('white', 'casual', 'standard'), { ...zero, total: 1, loss: 1 });
  assert.deepEqual(classify('draw', 'casual', 'standard'), { ...zero, total: 1, draw: 1 });
  assert.deepEqual(classify('black', 'casual', 'pvp'), { ...zero, total: 1 });
  assert.deepEqual(classify('draw', 'casual', 'pvp'), { ...zero, total: 1, draw: 1 });
  assert.deepEqual(classify('black', 'casual', 'anti'), { ...zero, total: 1, win: 1 });
  assert.deepEqual(classify('white', 'casual', 'anti'), { ...zero, total: 1, loss: 1 });
  assert.deepEqual(classify('black', 'campaign', 'standard'), { ...zero, total: 1, win: 1 });
  assert.deepEqual(classify('white', 'campaign', 'standard'), { ...zero, total: 1, loss: 1 });
}

function testParseMatchStats() {
  const zero = { total: 0, win: 0, loss: 0, draw: 0 };
  const parse = (raw) => ({ ...parseMatchStats(raw) });

  assert.deepEqual(parse(null), zero);
  assert.deepEqual(parse(''), zero);
  assert.deepEqual(parse('{"total":'), zero);
  assert.deepEqual(parse('{"wins":3,"losses":1}'), zero);
  assert.deepEqual(
    parse('{"total":1e400,"win":"2","loss":-1,"draw":4}'),
    { total: 0, win: 0, loss: 0, draw: 4 }
  );
  assert.deepEqual(
    parse('{"total":8,"win":5,"loss":2,"draw":1}'),
    { total: 8, win: 5, loss: 2, draw: 1 }
  );
}

testRenjuOpenFourThreeWins();
testRenjuOverlineForbidden();
testAntiFiveLoses();
testStandardFiveWins();
testMasterAiBlocksOpenFour();
testDescribeWinningLineDirections();
testDescribeWinningLineOverline();
testDescribeWinningLineRejectsInvalidInput();
testClassifyMatchOutcome();
testParseMatchStats();

console.log('10/10 core tests passed');
