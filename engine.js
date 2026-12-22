// Discrete planning and continuous playback share the same action effects.
(() => {
  'use strict';

  const roadLines = [
    [[5, 14], [5, 9], [10, 9], [10, 10], [21, 10], [21, 7], [26, 7]],
    [[11, 10], [11, 5]],
    [[11, 10], [11, 17], [21, 17], [21, 10]]
  ];
  const start = { x: 5, y: 14 }, depot = { x: 5, y: 9 };
  const base = { x: 26, y: 7 }, timber = { x: 11, y: 5 };
  const banks = [{ x: 13, y: 10 }, { x: 18, y: 10 }];
  const speed = 1.45;
  const key = p => p.x + ',' + p.y;
  const same = (a, b) => !!a && !!b && a.x === b.x && a.y === b.y;
  const distance = (a, b) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y);
  const overRiver = p => (p.y === 10 || p.y === 17) && p.x > 13 && p.x < 18;
  const roads = new Map();
  for (const line of roadLines) {
    for (let i = 1; i < line.length; i++) {
      let [x, y] = line[i - 1];
      const [tx, ty] = line[i];
      for (;;) {
        roads.set(key({ x, y }), { x, y });
        if (x === tx && y === ty) break;
        x += Math.sign(tx - x);
        y += Math.sign(ty - y);
      }
    }
  }
  // The road to the timber pile touches the warehouse road at (11, 9).
  // If a bridge fails before that turn, the courier can save two steps.
  const adjacent = p => [
    { x: p.x, y: p.y + 1 }, { x: p.x - 1, y: p.y },
    { x: p.x + 1, y: p.y }, { x: p.x, y: p.y - 1 }
  ].filter(tile => roads.has(key(tile)));

  // An interruption may happen between two grid cells. Seed the BFS from
  // the closer end of this edge first, keeping the exact fractional position.
  function routes(s, excludedCrossing) {
    const open = p => !same(p, s.block) && !same(p, s.enemy) &&
      !(p.y === excludedCrossing && overRiver(p)) &&
      (s.bridge || p.y !== 10 || !overRiver(p));
    const paths = new Map();
    const queue = [];
    function add(p, path) {
      if (!open(p) || paths.has(key(p))) return;
      paths.set(key(p), path);
      queue.push(p);
    }
    const p = s.pos;
    const ends = [
      { x: Math.floor(p.x), y: Math.floor(p.y) },
      { x: Math.ceil(p.x), y: Math.ceil(p.y) }
    ].sort((a, b) => distance(a, p) - distance(b, p));
    for (const end of ends) add(end, same(p, end) ? [end] : [p, end]);
    for (const tile of queue) {
      for (const next of adjacent(tile)) {
        add(next, [...paths.get(key(tile)), next]);
      }
    }
    return paths;
  }

  // Each operator has logical preconditions, possible locations, an action
  // cost, and effects. Reaching the location adds a variable movement cost.
  // Fighting carries a risk penalty so a short safe detour is preferable.
  const actions = {
    pickup: {
      label: '物資を積む', cost: 2, log: '物資を積みました',
      can: s => !!s.cargo && !s.carrying, targets: s => [s.cargo],
      travel: s => same(s.cargo, depot) ? '倉庫へ移動' : '物資へ移動',
      effects: { cargo: null, carrying: true }
    },
    deliver: {
      label: '物資を届ける', cost: 2, log: '拠点に物資を届けました',
      can: s => s.carrying, targets: () => [base], travel: () => '拠点へ移動',
      effects: { carrying: false, delivered: true }
    },
    gather: {
      label: '木材を集める', cost: 2, log: '木材を集めました',
      can: s => !s.bridge && !s.wood, targets: () => [timber], travel: () => '木材置き場へ移動',
      effects: { wood: true }
    },
    repair: {
      label: '橋を修理する', cost: 3, log: '木材を使って橋を修理しました',
      can: s => !s.bridge && s.wood, targets: () => banks, travel: () => '橋へ移動',
      effects: { wood: false, bridge: true }
    },
    fight: {
      label: '敵を追い払う', cost: 16, log: '敵を追い払いました',
      can: s => !!s.enemy, targets: s => adjacent(s.enemy), travel: () => '敵に接近',
      effects: { enemy: null }
    }
  };

  // Split a route at the far bank so the selected crossing is visible in UI.
  function moves(path, label) {
    const result = [];
    function append(points, text) {
      if (points.length < 2) return;
      const cost = points.length - 2 + distance(points[0], points[1]);
      result.push({ kind: 'move', label: text, path: points, cost });
    }
    for (let i = path.length - 2; i >= 0; i--) {
      if (!overRiver(path[i])) continue;
      append(path.slice(0, i + 2), path[i].y === 10 ? '橋を渡る' : '浅瀬を渡る');
      path = path.slice(i + 1);
      break;
    }
    append(path, label);
    return result;
  }

  // Uniform-cost GOAP. The world has just a handful of symbolic flags,
  // so a sorted frontier and one BFS per expanded state suffice.
  function search(game, excludedCrossing) {
    const { pos, cargo, carrying, delivered, wood, bridge, enemy, block } = game;
    const state = { pos, cargo, carrying, delivered, wood, bridge, enemy, block };
    const frontier = [{ state, cost: 0, plan: [] }];
    const expanded = new Set();
    while (frontier.length) {
      frontier.sort((a, b) => a.cost - b.cost);
      const { state: s, cost, plan } = frontier.shift();
      if (s.delivered) return plan;
      const id = [key(s.pos), s.carrying, s.wood, s.bridge, !!s.enemy].join('/');
      if (expanded.has(id)) continue;
      expanded.add(id);
      const paths = routes(s, excludedCrossing);
      for (const [kind, op] of Object.entries(actions)) {
        if (!op.can(s)) continue;
        for (const target of op.targets(s)) {
          const path = paths.get(key(target));
          if (!path) continue;
          const steps = moves(path, op.travel(s));
          steps.push({ kind, label: op.label, cost: op.cost });
          frontier.push({
            state: { ...s, pos: target, ...op.effects },
            cost: cost + steps.reduce((sum, step) => sum + step.cost, 0),
            plan: plan.concat(steps)
          });
        }
      }
    }
    return [];
  }

  function walk(game, path, amount) {
    while (path.length > 1) {
      const [from, to] = path;
      const d = distance(from, to);
      if (amount < d) {
        const t = amount / d;
        path[0] = { x: from.x + t * (to.x - from.x), y: from.y + t * (to.y - from.y) };
        break;
      }
      amount -= d;
      path.shift();
    }
    game.pos = path[0];
  }

  const arrivals = {
    '倉庫へ移動': '倉庫に到着しました', '物資へ移動': '物資を見つけました',
    '木材置き場へ移動': '木材置き場に到着しました', '拠点へ移動': '拠点に到着しました',
    '橋へ移動': '橋に到着しました', '敵に接近': '敵に接近しました',
    '橋を渡る': '橋を渡りました', '浅瀬を渡る': '浅瀬を渡りました'
  };

  class Game {
    constructor() {
      Object.assign(this, {
        pos: { ...start }, cargo: { ...depot }, carrying: false, delivered: false,
        bridge: true, wood: false, enemy: null, block: null,
        time: 0, replans: 0, events: [], progress: 0, status: 'active'
      });
      this.plan = search(this);
      this.log('倉庫から拠点までの配送計画を作成しました');
    }

    log(text) {
      this.events.push({ time: this.time, text });
    }

    // For the log only. From the west bank, solve the same delivery task
    // twice with one crossing excluded to show the player the tradeoff.
    compareRoutes() {
      if (this.pos.x > 13 || !this.plan.length) return null;
      const cost = steps => steps.length
        ? Math.round(10 * steps.reduce((sum, s) => sum + s.cost, 0)) / 10
        : null;
      return { bridge: cost(search(this, 17)), ford: cost(search(this, 10)) };
    }

    update(seconds) {
      if (!Number.isFinite(seconds) || seconds <= 0 || this.delivered) return;
      if (this.status === 'waiting') {
        this.time += seconds;
        return;
      }
      while (seconds > 0 && this.plan.length) {
        const step = this.plan[0];
        const moving = step.kind === 'move';
        const duration = moving ? step.cost / speed : Math.min(2, step.cost);
        const remaining = duration * (1 - this.progress);
        const dt = Math.min(seconds, remaining);
        this.time += dt;
        seconds -= dt;
        const complete = dt >= remaining;
        if (moving) walk(this, step.path, complete ? Infinity : dt * speed);
        if (!complete) {
          this.progress += dt / duration;
          break;
        }
        if (moving) this.log(arrivals[step.label]);
        else {
          Object.assign(this, actions[step.kind].effects);
          this.log(actions[step.kind].log);
        }
        this.plan.shift();
        this.progress = 0;
      }
      if (this.delivered) {
        this.status = 'done';
        this.progress = 1;
      }
    }

    validate(type, x, y) {
      if (this.delivered) return '配送が完了しています';
      if (type === 'bridge') return '';
      if (type !== 'cargo' && type !== 'block' && type !== 'enemy') return '操作を選択してください';
      if (type !== 'cargo' && x == null) return this[type] ? '' : '取り除く対象がありません';
      const p = { x, y };
      if (!Number.isInteger(x) || !Number.isInteger(y) || !roads.has(key(p))) return '道の上を選んでください';
      if (overRiver(p)) return '橋や浅瀬には置けません';
      if (same(this[type], p)) return 'すでに同じ場所にあります';
      if (distance(this.pos, p) <= 0.5) return '配達員のいる場所には置けません';
      if ([this.cargo, this.block, this.enemy].some(item => same(item, p))) return 'ほかの物がある場所には置けません';
      if (type !== 'cargo' && [depot, base, timber].some(site => same(site, p))) return '施設の上には置けません';
      return '';
    }

    valid(type, x, y) {
      return this.validate(type, x, y) === '';
    }

    intervene(type, x, y) {
      const error = this.validate(type, x, y);
      if (error) return error;
      let reason;
      if (type === 'bridge') {
        this.bridge = !this.bridge;
        reason = this.bridge ? '橋が復旧しました' : '橋が壊れました';
        if (!this.bridge && this.pos.y === 10 && overRiver(this.pos)) {
          // Rescue the courier on the closest unoccupied bank tile.
          const safe = [...roads.values()].filter(p => p.y === 10 && !overRiver(p) &&
            !same(p, this.block) && !same(p, this.enemy));
          safe.sort((a, b) => distance(a, this.pos) - distance(b, this.pos));
          this.pos = safe[0];
          reason = '橋が壊れ、配達員が岸に戻りました';
        }
      } else {
        this[type] = x == null ? null : { x, y };
        if (type === 'cargo') {
          this.carrying = false;
          reason = '物資が移動しました';
        } else if (type === 'enemy') reason = this.enemy ? '敵が現れました' : '敵が去りました';
        else reason = this.block ? '道が通行止めになりました' : '通行止めが解除されました';
      }
      const previous = this.plan[0];
      this.plan = search(this);
      this.replans++;
      this.status = this.plan.length ? 'active' : 'waiting';
      // Preserve work already done on a still-valid stationary action.
      if (!previous || previous.kind === 'move' || previous.kind !== this.plan[0]?.kind ||
          (previous.kind === 'fight' && type === 'enemy')) this.progress = 0;
      this.log(reason + (this.plan.length ? '。計画を更新しました' : '。経路がなく待機中です'));
      return '';
    }
  }

  globalThis.DeliveryEngine = { roadLines, create: () => new Game() };
})();
