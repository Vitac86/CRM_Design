(function (global) {
  'use strict';

  var ns = global.CRMDocumentBuilder = global.CRMDocumentBuilder || {};
  var EPSILON = 1e-6;

  // Each alignment uses the first selected field. For distribution keep the
  // two outer fields fixed and equalise the gaps, even for unequal widths.
  var actions = [
    ['left', 'Слева', 'Выровнять по левому краю'],
    ['center-x', 'Центр X', 'Совместить центры по горизонтали'],
    ['right', 'Справа', 'Выровнять по правому краю'],
    ['top', 'Сверху', 'Выровнять по верхнему краю'],
    ['center-y', 'Центр Y', 'Совместить центры по вертикали'],
    ['bottom', 'Снизу', 'Выровнять по нижнему краю'],
    ['baseline', 'По строке', 'Совместить базовые линии текста'],
    ['space-x', 'Интервал X', 'Равные промежутки по горизонтали'],
    ['space-y', 'Интервал Y', 'Равные промежутки по вертикали']
  ];

  function distribute(items, axis, size) {
    items.sort(function (a, b) { return a.box[axis] - b.box[axis]; });
    var first = items[0].box, last = items[items.length - 1].box;
    var free = last[axis] + last[size] - first[axis];
    items.forEach(function (item) { free -= item.box[size]; });
    if (free < -EPSILON) return false;
    var gap = Math.max(0, free) / (items.length - 1);
    var cursor = first[axis] + first[size] + gap;
    items.slice(1, -1).forEach(function (item) {
      item[axis === 'left' ? 'dx' : 'dy'] = cursor - item.box[axis];
      cursor += item.box[size] + gap;
    });
    return true;
  }

  function align(items, action) {
    var x = ['left', 'center-x', 'right'].indexOf(action) !== -1;
    function anchor(box) {
      switch (action) {
        case 'left': return box.left;
        case 'center-x': return box.left + box.width / 2;
        case 'right': return box.left + box.width;
        case 'top': return box.top;
        case 'center-y': return box.top + box.height / 2;
        case 'bottom': return box.top + box.height;
        case 'baseline': return box.baseline;
      }
    }
    var target = anchor(items[0].box);
    items.slice(1).forEach(function (item) {
      item[x ? 'dx' : 'dy'] = target - anchor(item.box);
    });
  }

  // Reuse the single-field placement limits and print geometry. If any field
  // would be clipped, reject the entire operation instead of losing alignment.
  function apply(editor, action, dx, dy) {
    var fields = editor.state.groupFields();
    if (!fields.length || !editor.viewer.viewport || editor.interaction) return false;
    var items = fields.map(function (field) {
      return { field: field, box: ns.schema.fieldGeometry(field), dx: dx || 0, dy: dy || 0 };
    });
    if (action === 'space-x' || action === 'space-y') {
      if (fields.length < 3) return false;
      var x = action === 'space-x';
      if (!distribute(items, x ? 'left' : 'top', x ? 'width' : 'height')) {
        editor.onMessage('Недостаточно места между крайними полями. Раздвиньте их.');
        return false;
      }
    } else if (action !== 'move') {
      if (action === 'baseline' && fields.some(function (field) { return field.type === 'check'; })) return false;
      align(items, action);
    }
    var placement = editor._placement(null, true);
    var valid = items.every(function (item) {
      if (!Number.isFinite(item.dx) || !Number.isFinite(item.dy)) return false;
      if (Math.abs(item.dx) < EPSILON && Math.abs(item.dy) < EPSILON) return true;
      var field = item.field;
      var patch = placement.move(field, item.dx, item.dy, false);
      item.patch = ns.schema.geometryPatch(field, patch);
      var moved = ns.schema.fieldGeometry(Object.assign({}, field, item.patch));
      return Math.abs(moved.left - item.box.left - item.dx) <= EPSILON &&
        Math.abs(moved.top - item.box.top - item.dy) <= EPSILON;
    });
    if (!valid) {
      editor.onMessage('Поле выйдет за границы страницы. Группа не изменена.');
      return false;
    }
    return editor.state.commit('group ' + action, function () {
      items.forEach(function (item) {
        if (item.patch) Object.assign(item.field, item.patch);
      });
    });
  }

  // Snap the field under the pointer. All members share the same displacement,
  // limited by whichever one reaches a page edge first.
  function preview(editor, interaction, dx, dy, snap) {
    var fields = editor.state.groupFields();
    var placement = interaction.placement;
    var primary = interaction.original;
    var move = placement.move(primary, dx, dy, snap);
    dx = move.left == null ? 0 : move.left - primary.left;
    dy = move.baselineTop == null ? 0 : move.baselineTop - primary.baselineTop;
    var bounds = editor._placement(null, true);
    fields.forEach(function (field) {
      var patch = bounds.move(field, dx, dy, false);
      var x = patch.left == null ? 0 : patch.left - field.left;
      var y = patch.baselineTop == null ? 0 : patch.baselineTop - field.baselineTop;
      if (Math.abs(x) < Math.abs(dx)) dx = x;
      if (Math.abs(y) < Math.abs(dy)) dy = y;
    });
    placement.guides = placement.guides.filter(function (guide) {
      return guide.axis === 'x' ? Math.abs(primary.left + dx - move.left) < EPSILON
        : Math.abs(primary.baselineTop + dy - move.baselineTop) < EPSILON;
    });
    interaction.dx = dx;
    interaction.dy = dy;
    interaction.previews = new Map();
    fields.forEach(function (field) {
      var patch = bounds.move(field, dx, dy, false);
      interaction.previews.set(field.id, ns.schema.geometryPatch(field, patch));
    });
  }

  function Toolbar(editor) {
    var container = document.getElementById('dtb-group-tools');
    if (!container) return;
    this.container = container;
    this.count = document.createElement('span');
    this.count.className = 'dtb-group-count';
    container.appendChild(this.count);
    this.buttons = actions.map(function (action) {
      var button = document.createElement('button');
      button.type = 'button';
      button.className = 'dtb-tool';
      button.dataset.groupAction = action[0];
      button.textContent = action[1];
      button.title = action[2];
      button.addEventListener('click', function () { apply(editor, action[0]); });
      container.appendChild(button);
      return button;
    });
    var self = this;
    editor.state.subscribe(function () { self.refresh(editor.state); });
    this.refresh(editor.state);
  }

  Toolbar.prototype.refresh = function (state) {
    var fields = state.groupFields();
    this.container.hidden = !fields.length;
    if (!fields.length) return;
    this.count.textContent = 'Выбрано ' + fields.length;
    this.count.title = 'Опорное поле ' + fields[0].id + '. Esc — снять выделение.';
    var textOnly = fields.every(function (field) { return field.type !== 'check'; });
    this.buttons.forEach(function (button) {
      var key = button.dataset.groupAction;
      button.disabled = key === 'baseline' ? !textOnly : key.indexOf('space-') === 0 && fields.length < 3;
    });
  };

  ns.fieldGroups = { Toolbar: Toolbar, apply: apply, preview: preview,
    actions: actions, align: align, distribute: distribute };
}(typeof window !== 'undefined' ? window : this));
