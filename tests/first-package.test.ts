import test from 'node:test';
import assert from 'node:assert/strict';
import { freeNodePosition, ports, portName } from '../src/graph';

test('canvas impact zones: the active footprint finds a deterministic nearby gap without moving obstacles', () => {
  const node = { x: 100, y: 100, width: 480, height: 600 },
    obstacles = [{ ...node }, { x: 604, y: 100, width: 720, height: 500 }],
    before = structuredClone(obstacles);
  const position = freeNodePosition(node, obstacles);
  assert.notDeepEqual(position, { x: 100, y: 100 });
  assert.deepEqual(obstacles, before);
  const clear = (a: typeof node, b: typeof node) =>
    a.x + a.width + 24 <= b.x || b.x + b.width + 24 <= a.x || a.y + a.height + 24 <= b.y || b.y + b.height + 24 <= a.y;
  assert.ok(obstacles.every(b => clear({ ...node, ...position }, b)));
  assert.deepEqual(
    freeNodePosition({ ...node, ...position }, obstacles),
    position,
    'a settled node does not keep drifting',
  );
  assert.deepEqual(freeNodePosition({ ...node, x: 0, y: 0 }, []), { x: 0, y: 0 });
});

test('canvas impact zones: resizing uses the full footprint, exact gaps remain stable and graph coordinate limits are respected', () => {
  const obstacle = { x: 0, y: 0, width: 400, height: 600 },
    normal = { x: 424, y: 0, width: 300, height: 200 };
  assert.deepEqual(freeNodePosition(normal, [obstacle]), { x: 424, y: 0 });
  const expanded = { x: 424, y: 0, width: 900, height: 800 },
    other = { x: 800, y: 0, width: 300, height: 400 };
  assert.notDeepEqual(freeNodePosition(expanded, [obstacle, other]), { x: 424, y: 0 });
  const corner = { x: 999990, y: -999990, width: 500, height: 700 },
    result = freeNodePosition(corner, [{ ...corner }]);
  assert.ok(Math.abs(result.x) <= 1000000 && Math.abs(result.y) <= 1000000);
});

test('canvas port labels: A/B remain distinguishable in both languages', () => {
  const [a, b] = ports('diff').inputs;
  assert.equal(portName(a, 'en'), 'A · complete');
  assert.equal(portName(b, 'en'), 'B · complete');
  assert.equal(portName(a, 'vi'), 'A · đầy đủ');
  assert.equal(portName(b, 'vi'), 'B · đầy đủ');
});
