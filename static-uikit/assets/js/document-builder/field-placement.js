(function (global) {
  'use strict';

  var ns = global.CRMDocumentBuilder = global.CRMDocumentBuilder || {};
  var RADIUS_PX = 5;

  function clamp(value, min, max) { return Math.max(min, Math.min(max, value)); }
  function precise(value) { return Number(value.toFixed(6)); }

  // All calculations use unrotated PDF points. Only the capture radius is
  // measured on screen. Build the targets once, before any preview moves.
  function Placement(page, scale, fields, text, pageIndex, movingId, rules) {
    this.page = page;
    this.radius = RADIUS_PX / scale;
    this.guides = [];
    this.targets = { x: [], y: [] };
    var targets = this.targets;
    function add(axis, kind, value, pdf) {
      if (Number.isFinite(value)) targets[axis].push({ kind: kind, value: value, pdf: pdf });
    }
    function span(axis, start, length) {
      add(axis, 'edge', start);
      add(axis, 'center', start + length / 2);
      add(axis, 'edge', start + length);
    }
    span('x', 0, page.width);
    span('y', 0, page.height);
    (fields || []).forEach(function (field) {
      if (field.page !== pageIndex || field.id === movingId) return;
      var box = ns.schema.fieldGeometry(field);
      span('x', box.left, box.width);
      span('y', box.top, box.height);
      add('y', 'baseline', box.baseline);
    });
    (rules || []).forEach(function (line) {
      targets[line.axis].push({ kind: 'edge', value: line.value, rule: line });
    });
    (text || []).forEach(function (item) {
      if (!String(item.text || '').trim() || !(item.width > 0)) return;
      add('x', 'edge', item.left, item);
      add('x', 'edge', item.left + item.width, item);
      add('y', 'baseline', item.baselineTop, item);
    });
  }

  // Only compare compatible anchors. On a dense form an unrelated word
  // across the page must not win over a neighbouring mapped field.
  Placement.prototype._match = function (axis, anchors, from, to, min, max) {
    var best = null;
    var radius = this.radius;
    this.targets[axis].forEach(function (target) {
      var pdf = target.pdf, rule = target.rule;
      if (rule && (rule.to < from - radius || rule.from > to + radius)) return;
      if (pdf && (axis === 'x'
        ? pdf.baselineTop < from - 16 || pdf.baselineTop > to + 16
        : pdf.left + pdf.width < from - 100 || pdf.left > to + 100)) return;
      var value = anchors[target.kind];
      if (value == null) return;
      function consider(at) {
        var delta = target.value - at;
        if (Math.abs(delta) > radius || delta < min - 1e-6 || delta > max + 1e-6) return;
        // Keep page and field targets ahead of inferred PDF geometry.
        // Prefer the nearer border or text run inside the second tier.
        var score = Math.abs(delta) + (pdf || rule ? radius + 1e-6 : 0);
        if (!best || score < best.score ||
            (score === best.score && target.kind === 'baseline')) {
          best = { axis: axis, value: target.value, kind: target.kind, delta: delta, score: score };
          if (rule) {
            best.kind = 'rule';
            best.from = rule.from;
            best.to = rule.to;
          }
        }
      }
      if (Array.isArray(value)) value.forEach(consider);
      else consider(value);
    });
    return best;
  };

  Placement.prototype._delta = function (match) {
    if (!match) return 0;
    this.guides.push(match);
    return match.delta;
  };

  Placement.prototype.move = function (field, dx, dy, snap) {
    var box = ns.schema.fieldGeometry(field);
    var xMin = Math.max(-box.left, -field.left);
    var xMax = this.page.width - box.width - box.left;
    var yMin = -Math.min(box.top, field.baselineTop, box.baseline == null ? Infinity : box.baseline);
    var yMax = this.page.height - Math.max(box.top + box.height, field.baselineTop, box.baseline || 0);
    dx = clamp(dx, xMin, xMax);
    dy = clamp(dy, yMin, yMax);
    var x = box.left + dx, y = box.top + dy;
    this.guides = [];
    // Keep a stationary axis stationary, including when the other axis snaps.
    if (snap && dx) dx += this._delta(this._match('x', {
      edge: [x, x + box.width], center: x + box.width / 2
    }, y, y + box.height, xMin - dx, xMax - dx));
    if (snap && dy) dy += this._delta(this._match('y', {
      edge: [y, y + box.height], center: y + box.height / 2,
      baseline: box.baseline == null ? null : box.baseline + dy
    }, x, x + box.width, yMin - dy, yMax - dy));
    var patch = {};
    if (dx) patch.left = precise(Number(field.left) + dx);
    if (dy) {
      patch.top = precise(box.top + dy);
      patch.baselineTop = precise(Number(field.baselineTop) + dy);
    }
    return patch;
  };

  Placement.prototype.baseline = function (field, dy, snap) {
    var box = ns.schema.fieldGeometry(field);
    var min = -Math.min(box.baseline, field.baselineTop);
    var max = this.page.height - Math.max(box.baseline, field.baselineTop);
    dy = clamp(dy, min, max);
    this.guides = [];
    if (snap) dy += this._delta(this._match('y', { baseline: box.baseline + dy },
      box.left, box.left + box.width, min - dy, max - dy));
    return { baselineTop: precise(Number(field.baselineTop) + dy) };
  };

  // A checkbox has one degree of freedom. Apply a single correction, and
  // never show a guide for a second edge unless the square also reaches it.
  Placement.prototype._square = function (x, y, sx, sy, size, min, lift, snap) {
    var max = Math.min(sx > 0 ? this.page.width - x : x, sy > 0 ? this.page.height - lift - y : y);
    size = clamp(size, min, max);
    if (!snap) return size;
    var right = x + sx * size, bottom = y + sy * size;
    var a = this._match('x', { edge: right }, Math.min(y, bottom), Math.max(y, bottom),
      sx > 0 ? min - size : size - max, sx > 0 ? max - size : size - min);
    var b = this._match('y', { edge: bottom }, Math.min(x, right), Math.max(x, right),
      sy > 0 ? min - size : size - max, sy > 0 ? max - size : size - min);
    if (a && b && Math.abs(a.delta * sx - b.delta * sy) < 1e-6) {
      this.guides.push(a, b);
      return size + sx * a.delta;
    }
    return size + (a && (!b || a.score <= b.score) ? sx * this._delta(a) : sy * this._delta(b));
  };

  Placement.prototype.resize = function (field, dx, dy, snap) {
    var box = ns.schema.fieldGeometry(field);
    this.guides = [];
    if (field.type === 'check') {
      var size = this._square(box.left, box.top, 1, 1, box.width + (Math.abs(dx) >= Math.abs(dy) ? dx : dy),
        2, field.baselineTop - box.top - box.height, snap);
      var patch = { boxSize: precise(size), height: precise(size) };
      if (field.width != null) patch.width = patch.boxSize;
      patch.baselineTop = precise(Number(field.baselineTop) + size - box.height);
      return patch;
    }
    var maxW = this.page.width - box.left, maxH = this.page.height - box.top;
    var w = clamp(box.width + dx, 2, maxW), h = clamp(box.height + dy, 2, maxH);
    if (snap && dx) w += this._delta(this._match('x', { edge: box.left + w },
      box.top, box.top + h, 2 - w, maxW - w));
    if (snap && dy) h += this._delta(this._match('y', { edge: box.top + h },
      box.left, box.left + w, 2 - h, maxH - h));
    var result = { width: precise(w), height: precise(h) };
    if (field.multiline && result.height !== box.height) result.maxHeight = result.height;
    return result;
  };

  Placement.prototype.draw = function (start, end, tool, snap, defaultBaseline) {
    var self = this;
    this.guides = [];
    var check = tool === 'check';
    var lift = check ? ns.schema.checkboxBaseline({ boxSize: 0 }, 0) : 0;
    var maxY = this.page.height - lift;
    var baselineOffset = defaultBaseline == null ? ns.schema.policy().preferredFontSize * 0.891 : defaultBaseline;
    function corner(point, isTop) {
      var x = clamp(point.left, 0, self.page.width), y = clamp(point.top, 0, maxY);
      if (snap) {
        x += self._delta(self._match('x', { edge: x, center: x }, y, y, -x, self.page.width - x));
        var anchors = { edge: y, center: y };
        if (isTop && !check) anchors.baseline = y + baselineOffset;
        y += self._delta(self._match('y', anchors, x, x, -y, maxY - y));
      }
      return { x: x, y: y };
    }
    var a = corner(start, start.top <= end.top);
    var b;
    if (check) {
      var sx = end.left < a.x ? -1 : 1, sy = end.top < a.y ? -1 : 1;
      var size = this._square(a.x, a.y, sx, sy, Math.max(Math.abs(end.left - a.x), Math.abs(end.top - a.y)),
        0, lift, snap);
      b = { x: a.x + sx * size, y: a.y + sy * size };
    } else {
      b = corner(end, start.top > end.top);
    }
    return {
      left: precise(Math.min(a.x, b.x)), top: precise(Math.min(a.y, b.y)),
      width: precise(Math.abs(a.x - b.x)), height: precise(Math.abs(a.y - b.y))
    };
  };

  ns.Placement = Placement;
}(typeof window !== 'undefined' ? window : this));
