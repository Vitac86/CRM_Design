(function (global) {
  'use strict';

  var ns = global.CRMDocumentBuilder = global.CRMDocumentBuilder || {};
  var cache = new WeakMap();
  // Word exports a table border as a row of thin, filled rectangles with
  // small gaps at the intersections. Keep larger gaps genuinely separate.
  var JOIN = 1.25;
  var MIN_SIDE = 7;

  function merged(lines) {
    var out = [];
    lines.sort(function (a, b) { return a.value - b.value || a.from - b.from; });
    lines.forEach(function (line) {
      var last = out[out.length - 1];
      if (last && last.value === line.value && line.from <= last.to + JOIN) {
        last.to = Math.max(last.to, line.to);
      } else out.push(line);
    });
    return out;
  }

  // A cell needs four actual borders, not just the coordinates of lines
  // elsewhere on the page. Stop at the nearest complete bottom border.
  function cellsFor(xs, ys) {
    var cells = [];
    // Bound work on complex illustrations and densely ruled graph paper.
    if (xs.length * ys.length > 100000) return cells;
    ys.forEach(function (row, i) {
      var left = null;
      xs.forEach(function (right) {
        if (right.from > row.value + JOIN || right.to < row.value + MIN_SIDE - JOIN ||
            right.value < row.from - JOIN || right.value > row.to + JOIN) return;
        if (left && right.value - left.value >= MIN_SIDE) {
          var limit = Math.min(left.to, right.to) + JOIN;
          for (var j = i + 1; j < ys.length && ys[j].value <= limit; j += 1) {
            var bottom = ys[j];
            if (bottom.value - row.value < MIN_SIDE || bottom.from > left.value + JOIN ||
                bottom.to < right.value - JOIN) continue;
            cells.push({ left: left.value, top: row.value, width: right.value - left.value,
              height: bottom.value - row.value });
            break;
          }
        }
        left = right;
      });
    });
    return cells;
  }

  function extract(list, pdfjs, page) {
    var ops = pdfjs.OPS;
    var lines = { x: [], y: [] };
    var stack = [];
    var state = { matrix: page.displayMatrix || [1, 0, 0, -1, 0, page.height], width: 1, stroke: true, fill: true };

    function add(axis, value, a, b) {
      var from = Math.max(0, Math.min(a, b));
      var to = Math.min(axis === 'x' ? page.height : page.width, Math.max(a, b));
      if (to - from >= MIN_SIDE && value >= 0 && value <= (axis === 'x' ? page.width : page.height)) {
        lines[axis].push({ axis: axis, value: Number(value.toFixed(3)), from: from, to: to });
      }
    }

    // Vendored PDF.js 5.x constructPath data: paint operator, [DrawOPS], bounds.
    // Ignore clips, Beziers, text and images. Never modify PDF.js's buffers.
    function path(args) {
      var paint = args[0], data = args[1][0];
      if (paint === ops.endPath || !data || !data.length) return;
      var m = state.matrix;
      var stroke = paint !== ops.fill && paint !== ops.eoFill;
      if (stroke ? !state.stroke : !state.fill) return;
      var points = [], first, prev;
      for (var i = 0; i < data.length;) {
        var op = data[i++], point;
        if (op === 4) point = first; // closePath
        else if (op === 0 || op === 1) { // moveTo / lineTo
          var x = data[i++], y = data[i++];
          point = [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
          if (op === 0) first = point;
        } else return;
        if (!point) return;
        if (prev && op !== 0) {
          var vertical = Math.abs(prev[0] - point[0]) < 0.01;
          var horizontal = Math.abs(prev[1] - point[1]) < 0.01;
          if (!vertical && !horizontal) return;
          if (stroke) {
            if (vertical && state.width * Math.hypot(m[0], m[2]) <= 2) add('x', point[0], prev[1], point[1]);
            if (horizontal && state.width * Math.hypot(m[1], m[3]) <= 2) add('y', point[1], prev[0], point[0]);
          }
        }
        prev = point;
        if (!stroke && op !== 4) points.push(point);
      }
      if (!stroke && points.length === 4) {
        var a = points[0], b = points[2];
        if (Math.abs(a[1] - b[1]) <= 2) add('y', (a[1] + b[1]) / 2, a[0], b[0]);
        else if (Math.abs(a[0] - b[0]) <= 2) add('x', (a[0] + b[0]) / 2, a[1], b[1]);
      }
    }

    for (var i = 0; i < list.fnArray.length; i += 1) {
      var fn = list.fnArray[i], args = list.argsArray[i];
      if (fn === ops.save || fn === ops.paintFormXObjectBegin || fn === ops.beginGroup) {
        stack.push(Object.assign({}, state));
        if (fn === ops.paintFormXObjectBegin && args[0]) state.matrix = pdfjs.Util.transform(state.matrix, args[0]);
      } else if (fn === ops.restore || fn === ops.paintFormXObjectEnd || fn === ops.endGroup) {
        state = stack.pop() || state;
      } else if (fn === ops.transform) state.matrix = pdfjs.Util.transform(state.matrix, args);
      else if (fn === ops.setLineWidth) state.width = args[0];
      else if (fn === ops.setStrokeRGBColor) state.stroke = args[0] !== '#ffffff';
      else if (fn === ops.setFillRGBColor) state.fill = args[0] !== '#ffffff';
      else if (fn === ops.setStrokeTransparent) state.stroke = false;
      else if (fn === ops.setFillTransparent) state.fill = false;
      else if (fn === ops.constructPath) path(args);
    }
    var xs = merged(lines.x), ys = merged(lines.y);
    return { guides: xs.concat(ys), cells: cellsFor(xs, ys) };
  }

  ns.pdfRules = function (page, pdfjs, dimensions) {
    if (!cache.has(page)) {
      cache.set(page, page.getOperatorList({ annotationMode: pdfjs.AnnotationMode.DISABLE })
        .then(function (list) { return extract(list, pdfjs, dimensions); })
        .catch(function () { return { guides: [], cells: [] }; }));
    }
    return cache.get(page);
  };
}(typeof window !== 'undefined' ? window : this));
