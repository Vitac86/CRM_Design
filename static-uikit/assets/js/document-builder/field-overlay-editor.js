(function (global) {
  'use strict';

  var ns = global.CRMDocumentBuilder = global.CRMDocumentBuilder || {};
  var SVG = 'http://www.w3.org/2000/svg';

  function svg(name, attrs) {
    var node = document.createElementNS(SVG, name);
    Object.keys(attrs || {}).forEach(function (key) { node.setAttribute(key, attrs[key]); });
    return node;
  }

  function isEditingTarget(target) {
    return !!(target.closest && target.closest('input, textarea, select, [contenteditable="true"]'));
  }

  function OverlayEditor(options) {
    this.state = options.state;
    this.viewer = options.viewer;
    this.svg = options.svg;
    this.getPayload = options.getPayload || function () { return null; };
    // Region assignments from the production layout engine, when the last
    // analysis run has produced them.
    this.getAssignments = options.getAssignments || function () { return null; };
    this.onCoordinates = options.onCoordinates || function () {};
    this.onRendered = options.onRendered;
    this.onGuides = options.onGuides || function () {};
    this.onMessage = options.onMessage || function () {};
    this.interaction = null;
    this.fieldClipboard = null;
    this.guides = [];
    this._wire();
    this.groupTools = new ns.fieldGroups.Toolbar(this);
  }

  OverlayEditor.prototype._wire = function () {
    var self = this;
    this.svg.addEventListener('pointermove', function (event) {
      var point = self._eventPoint(event);
      self.onCoordinates(point);
      if (self.interaction && self.interaction.pointerId === event.pointerId) self._move(event, point);
      else if (!self.interaction) self._highlightCell(event.altKey ? null : point);
    });
    this.svg.addEventListener('pointerleave', function () { self._highlightCell(null); });
    this.svg.addEventListener('pointerdown', function (event) { self._down(event); });
    this.svg.addEventListener('pointerup', function (event) { self._up(event); });
    function abort(event) {
      if (self.interaction && self.interaction.pointerId === event.pointerId) self.cancel();
    }
    this.svg.addEventListener('pointercancel', abort);
    this.svg.addEventListener('lostpointercapture', abort);
    global.addEventListener('blur', function () { if (self.interaction) self.cancel(); });
    global.addEventListener('keydown', function (event) { self._key(event); });
    global.addEventListener('keyup', function (event) {
      if (event.key === 'Alt' && self.interaction) self._move(event, self.interaction.current);
    });
  };

  // Preview a detected cell without creating a field or changing the PDF.
  OverlayEditor.prototype._highlightCell = function (point) {
    var hit;
    if (point && this.state.snapping && this.state.rules !== false &&
        ['text', 'multiline', 'static', 'check'].indexOf(this.state.tool) !== -1) {
      hit = (this.viewer.cells || []).find(function (cell) {
        return point.left >= cell.left && point.left <= cell.left + cell.width &&
          point.top >= cell.top && point.top <= cell.top + cell.height;
      });
    }
    if (this.hoverCell === hit) return;
    if (this.hoverRect) this.hoverRect.remove();
    this.hoverCell = hit;
    this.hoverRect = null;
    if (!hit) return;
    var rect = this.viewer.rectToCss(hit.left, hit.top, hit.width, hit.height);
    this.hoverRect = svg('rect', { x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      class: 'dtb-cell-hint', 'pointer-events': 'none' });
    this.svg.appendChild(this.hoverRect);
  };

  OverlayEditor.prototype._eventPoint = function (event) {
    var bounds = this.svg.getBoundingClientRect();
    return this.viewer.cssToPdf(event.clientX - bounds.left, event.clientY - bounds.top);
  };

  OverlayEditor.prototype._placement = function (field, keyboard) {
    var page = this.viewer.pages[this.state.pageIndex];
    var viewport = this.viewer.viewport;
    var scale = Math.hypot(viewport.transform[0], viewport.transform[1]);
    var state = this.state;
    var fields = keyboard ? [] : state.project.fields;
    if (field && state.extraFieldIds.length) {
      fields = fields.filter(function (item) { return !state.isSelectedField(item.id); });
    }
    return new ns.Placement(page, scale, fields,
      keyboard ? [] : this.viewer.textGuides, state.pageIndex, field && field.id,
      !keyboard && state.rules !== false ? this.viewer.ruleGuides : []);
  };

  OverlayEditor.prototype.toggleGroupField = function (id) {
    if (!this.state.toggleGroupField(id)) {
      this.onMessage('Для группы выберите доступные поля одной страницы без ссылок Word-flow.');
    }
  };

  OverlayEditor.prototype._down = function (event) {
    if (this.interaction || event.button !== 0 || this.state.tool === 'pan' ||
        !this.viewer.viewport || !this.viewer.pages[this.state.pageIndex]) return;
    var blockNode = event.target.closest('[data-word-flow-block-id]');
    var blockId = blockNode && blockNode.getAttribute('data-word-flow-block-id');
    if (blockId) {
      this.state.selectWordFlowBlock(blockId);
      event.preventDefault();
      return;
    }
    var fieldNode = event.target.closest('[data-field-id]');
    var fieldId = fieldNode && fieldNode.getAttribute('data-field-id');
    var role = event.target.getAttribute('data-handle');
    var point = this._eventPoint(event);
    if (fieldId) {
      if (event.shiftKey) {
        this.toggleGroupField(fieldId);
        this.svg.focus({ preventScroll: true });
        event.preventDefault();
        return;
      }
      var group = this.state.isSelectedField(fieldId) && this.state.groupFields();
      if (!group || !group.length) this.state.selectField(fieldId);
      var field = this.state.field(fieldId);
      if (!field || field.locked) return;
      this.interaction = {
        kind: group && group.length ? 'group' :
          role === 'resize' ? 'resize' : role === 'baseline' ? 'baseline' : 'move',
        fieldId: fieldId,
        start: point,
        original: ns.schema.clone(field)
      };
    } else if (['text', 'multiline', 'check', 'static'].indexOf(this.state.tool) !== -1) {
      this.state.selectField(null);
      this.interaction = { kind: 'draw', tool: this.state.tool, start: point, current: point };
    } else {
      this.state.selectField(null);
      return;
    }
    var interaction = this.interaction;
    interaction.pointerId = event.pointerId;
    interaction.placement = this._placement(interaction.original);
    interaction.current = point;
    interaction.page = this.state.pageIndex;
    interaction.zoom = this.viewer.zoom;
    interaction.project = this.state.project;
    this.svg.focus({ preventScroll: true });
    this.svg.setPointerCapture(event.pointerId);
    event.preventDefault();
  };

  OverlayEditor.prototype._move = function (event, point) {
    var interaction = this.interaction;
    var placement = interaction.placement;
    var snap = this.state.snapping && !event.altKey;
    interaction.current = point;
    var dx = point.left - interaction.start.left;
    var dy = point.top - interaction.start.top;
    if (interaction.kind === 'draw') {
      interaction.preview = placement.draw(interaction.start, point, interaction.tool, snap);
    } else if (interaction.kind === 'group') {
      ns.fieldGroups.preview(this, interaction, dx, dy, snap);
    } else {
      var field = interaction.original;
      var patch = interaction.kind === 'baseline' ? placement.baseline(field, dy, snap)
        : interaction.kind === 'resize' ? placement.resize(field, dx, dy, snap)
        : placement.move(field, dx, dy, snap);
      interaction.patch = patch;
      interaction.preview = ns.schema.geometryPatch(field, patch);
    }
    this.guides = placement.guides;
    this.onGuides(this.guides, snap);
    this.render();
  };

  OverlayEditor.prototype._release = function () {
    var interaction = this.interaction;
    this.interaction = null;
    this.guides = [];
    this.onGuides(this.guides);
    if (interaction && this.svg.hasPointerCapture(interaction.pointerId)) {
      this.svg.releasePointerCapture(interaction.pointerId);
    }
  };

  OverlayEditor.prototype._up = function (event) {
    var interaction = this.interaction;
    if (!interaction || (interaction.pointerId != null && event.pointerId !== interaction.pointerId)) return;
    if (interaction.placement) {
      var point = this._eventPoint(event);
      if (point.left === interaction.start.left && point.top === interaction.start.top) {
        this.cancel();
        if (interaction.kind === 'group') this.state.selectField(interaction.fieldId);
        return;
      }
      // The final pointer position or Alt state may differ from the last move.
      this._move(event, point);
      if (this.interaction !== interaction) return;
    }
    this._release();
    if (interaction.kind === 'draw') {
      var rect = interaction.preview || this._placement().draw(interaction.start, interaction.current, interaction.tool, false);
      var left = rect.left, top = rect.top, width = rect.width, height = rect.height;
      if (width < 4 || height < 4) {
        this.render();
        this.onMessage('Растяните поле минимум до 4 × 4 pt. Для точной разметки удерживайте Alt.');
        return;
      }
      var id = this.state.uniqueFieldId(interaction.tool === 'check' ? 'checkbox' : interaction.tool === 'static' ? 'static-text' : 'text-field');
      // New text fields follow the readability policy: 12 pt preferred, 9 pt
      // floor, and a leading that suits 12 pt text. A region tall enough for
      // more than one line of that text wraps by default — an extra line is
      // always better than smaller text.
      var policy = ns.schema.policy();
      var preferred = policy.preferredFontSize;
      var defaultLeading = Number((preferred * 1.15).toFixed(2));
      var fitsTwoLines = height >= defaultLeading * 2;
      var field = {
        id: id,
        type: interaction.tool === 'multiline' ? 'text' : interaction.tool,
        source: interaction.tool === 'static' ? undefined : '',
        text: interaction.tool === 'static' ? 'Статический overlay-текст' : undefined,
        page: this.state.pageIndex,
        left: left,
        top: top,
        height: height,
        baselineTop: interaction.tool === 'check'
          ? ns.schema.checkboxBaseline({ boxSize: width }, top)
          : Math.min(this.viewer.pages[this.state.pageIndex].height, Number((top + preferred * 0.891).toFixed(6))),
        width: interaction.tool === 'check' ? undefined : width,
        font: 'legalSerif',
        fontSize: interaction.tool === 'check' ? undefined : preferred,
        minFontSize: interaction.tool === 'check' ? undefined : policy.minFontSize,
        align: 'left',
        multiline: interaction.tool === 'multiline' ||
          (interaction.tool === 'text' && fitsTwoLines),
        lineHeight: interaction.tool === 'check' ? undefined : defaultLeading,
        maxHeight: interaction.tool === 'multiline' || (interaction.tool === 'text' && fitsTwoLines)
          ? height : undefined,
        // With fixed leading, the production layout derives capacity from
        // maxHeight. An explicit maxLines would freeze it after resizing.
        glyphSize: interaction.tool === 'check' ? 8.5 : undefined,
        boxSize: interaction.tool === 'check' ? width : undefined,
        markStyle: interaction.tool === 'check' ? 'check' : undefined,
        locked: false,
        reviewStatus: 'unreviewed',
        anchorNote: ''
      };
      Object.keys(field).forEach(function (key) { if (field[key] === undefined) delete field[key]; });
      this.state.addField(field);
    } else if (interaction.kind === 'group') {
      ns.fieldGroups.apply(this, 'move', interaction.dx, interaction.dy);
    } else if (interaction.patch) {
      this.state.updateField(interaction.fieldId, interaction.patch, interaction.kind + ' field');
    }
    this.render();
  };

  OverlayEditor.prototype.cancel = function () {
    this._release();
    this.render();
  };

  OverlayEditor.prototype._key = function (event) {
    if (event.key === 'Alt') this._highlightCell(null);
    if (this.interaction) {
      if (event.key === 'Alt') this._move(event, this.interaction.current);
      if (event.key !== 'Escape') return;
    }
    if (isEditingTarget(event.target)) return;
    var command = event.ctrlKey || event.metaKey;
    var key = event.key.toLowerCase();
    if (command && key === 'z') {
      event.preventDefault();
      if (event.shiftKey) this.state.redo(); else this.state.undo();
      return;
    }
    if (command && key === 'y') { event.preventDefault(); this.state.redo(); return; }
    if (this.state.extraFieldIds.length && (event.key === 'Delete' || event.key === 'Backspace' ||
        (command && (key === 'c' || key === 'v')) || (event.altKey && event.key.indexOf('Arrow') === 0))) {
      event.preventDefault();
      this.onMessage('Для этой операции выберите одно поле.');
      return;
    }
    if (command && key === 'c') {
      var selected = this.state.field();
      if (selected) { this.fieldClipboard = ns.schema.clone(selected); this.onMessage('Поле скопировано.'); event.preventDefault(); }
      return;
    }
    if (command && key === 'v' && this.fieldClipboard) {
      this.state.duplicateField(this.fieldClipboard);
      event.preventDefault();
      return;
    }
    if (event.key === 'Escape') {
      if (!this.interaction && this.state.extraFieldIds.length) this.state.selectField(null);
      this.cancel();
      this.state.tool = 'select';
      this.state.emit('tool');
      return;
    }
    if (event.key === 'Delete' || event.key === 'Backspace') { this.state.deleteSelected(); event.preventDefault(); return; }
    if (['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown'].indexOf(event.key) !== -1) {
      var field = this.state.field();
      if (!field || field.locked) return;
      var step = event.shiftKey ? 1 : 0.25;
      var horizontal = event.key === 'ArrowLeft' ? -step : event.key === 'ArrowRight' ? step : 0;
      var vertical = event.key === 'ArrowUp' ? -step : event.key === 'ArrowDown' ? step : 0;
      if (field.page !== this.state.pageIndex || !this.viewer.viewport) return;
      if (this.state.extraFieldIds.length) {
        event.preventDefault();
        ns.fieldGroups.apply(this, 'move', horizontal, vertical);
        return;
      }
      var placement = this._placement(field, true);
      var patch = event.altKey ? placement.resize(field, horizontal, vertical, false)
        : placement.move(field, horizontal, vertical, false);
      this.state.updateField(field.id, patch, event.altKey ? 'keyboard resize' : 'keyboard nudge');
      event.preventDefault();
    }
  };

  OverlayEditor.prototype.render = function () {
    var self = this;
    var active = this.interaction;
    if (active && (active.page !== this.state.pageIndex || active.project !== this.state.project ||
        active.zoom !== this.viewer.zoom)) {
      this._release();
      active = null;
    }
    this._highlightCell(null);
    this.svg.textContent = '';
    if (!this.viewer.viewport || !this.state.project) return;
    this.svg.appendChild(svg('rect', { x: 0, y: 0, width: '100%', height: '100%', fill: 'transparent', class: 'dtb-overlay-hit' }));
    var visibleFields = [];
    if (this.state.outlinesVisible) {
      (this.state.project.wordFlowBlocks || []).filter(function (block) {
        return Number(block.page) === self.state.pageIndex;
      }).forEach(function (block) {
        self._renderWordFlowBlock(block);
      });
      var selected = this.state.field();
      var pagePayload = this.getPayload();
      function draw(field) {
        var preview = active && (active.previews ? active.previews.get(field.id)
          : active.fieldId === field.id && active.preview);
        var visible = preview ? Object.assign({}, field, preview) : field;
        visibleFields.push(visible);
        self._renderField(visible, pagePayload);
      }
      (this.state.project.fields || []).forEach(function (field) {
        if (field.page === self.state.pageIndex && field !== selected) draw(field);
      });
      if (selected && selected.page === this.state.pageIndex) draw(selected);
    }
    // Transform both endpoints so guides also follow rotated PDF pages.
    var page = this.viewer.pages[this.state.pageIndex];
    this.guides.forEach(function (guide) {
      var x = guide.axis === 'x';
      var from = guide.kind === 'rule' ? guide.from : 0;
      var to = guide.kind === 'rule' ? guide.to : x ? page.height : page.width;
      var a = self.viewer.pdfToCss(x ? guide.value : from, x ? from : guide.value);
      var b = self.viewer.pdfToCss(x ? guide.value : to, x ? to : guide.value);
      self.svg.appendChild(svg('line', {
        x1: a.x, y1: a.y, x2: b.x, y2: b.y, class: 'dtb-snap-guide', 'data-anchor': guide.kind
      }));
    });
    if (active && active.kind === 'draw' && active.preview) {
      var box = active.preview;
      var preview = this.viewer.rectToCss(box.left, box.top, box.width, box.height);
      this.svg.appendChild(svg('rect', { x: preview.x, y: preview.y, width: preview.width, height: preview.height, class: 'dtb-field-box is-drawing' }));
    }
    if (this.onRendered) this.onRendered(visibleFields, pagePayload);
  };

  OverlayEditor.prototype._renderWordFlowBlock = function (block) {
    var frame = block.frame || {};
    var size = Number(block.fontSize || 10);
    var leading = Number(block.lineHeight || size * 1.15);
    var lines = Math.max(1, Number(block.initialLineCount || frame.initialLineCount || 1));
    var top = Number(frame.baselineTop || 0) - size;
    var height = Math.max(leading, lines * leading);
    var rect = this.viewer.rectToCss(Number(frame.left || 0), top,
      Number(frame.width || 0), height);
    var replacement = block.sourceReplacement || block.originalContentRange || {};
    var pending = replacement.reviewStatus !== 'approved' ||
      block.expansion && block.expansion.reviewStatus !== 'approved';
    var group = svg('g', {
      'data-word-flow-block-id': block.id,
      tabindex: '0',
      role: 'button',
      'aria-label': 'Word-flow ' + block.id
    });
    group.appendChild(svg('rect', {
      x: rect.x, y: rect.y, width: rect.width, height: rect.height,
      class: 'dtb-word-flow-frame' +
        (block.id === this.state.selectedWordFlowBlockId ? ' is-selected' : '') +
        (pending ? ' needs-review' : ''),
      'data-word-flow-block-id': block.id
    }));
    var label = svg('text', {
      x: rect.x + 3,
      y: Math.max(10, rect.y - 3),
      class: 'dtb-word-flow-label',
      'data-word-flow-block-id': block.id
    });
    label.textContent = block.id + ' · ' + lines + ' lines' +
      (pending ? ' · review' : '');
    group.appendChild(label);
    this.svg.appendChild(group);
  };

  OverlayEditor.prototype._renderField = function (field, payload) {
    var isSelected = this.state.isSelectedField(field.id);
    var type = field.type || 'text';
    var geometry = ns.schema.fieldGeometry(field);
    var rect = this.viewer.rectToCss(geometry.left, geometry.top, geometry.width, geometry.height);
    var group = svg('g', {
      class: 'dtb-field ' + (type === 'check' ? 'is-check' : 'is-text') +
        (field.layoutMode === 'flow-reference' ? ' is-flow-reference' : '') +
        (isSelected ? ' is-selected' : '') +
        (this.state.extraFieldIds.length && field.id === this.state.selectedFieldId ? ' is-anchor' : '') +
        (field.locked ? ' is-locked' : '') +
        (field.reviewStatus === 'required' ? ' needs-review' : ''),
      'data-field-id': field.id,
      tabindex: '0',
      role: 'button',
      'aria-label': field.id
    });
    group.appendChild(svg('rect', { x: rect.x, y: rect.y, width: rect.width, height: rect.height, class: 'dtb-field-box', 'data-field-id': field.id }));
    if (type !== 'check') {
      var baseline = this.viewer.pdfToCss(field.left, geometry.baseline);
      var baselineEnd = this.viewer.pdfToCss(Number(field.left) + Number(field.width || 0), geometry.baseline);
      group.appendChild(svg('line', { x1: baseline.x, y1: baseline.y, x2: baselineEnd.x, y2: baselineEnd.y, class: 'dtb-baseline', 'data-field-id': field.id }));
      // Continuation lines belong to this field: draw each of them, highlight
      // them together whenever the field is selected, and show the value split
      // across them exactly as the production engine assigned it.
      var assignments = this.getAssignments ? this.getAssignments(field.id) : null;
      var regions = field.flowRegions && field.flowRegions.length ? field.flowRegions : [field];

      regions.forEach(function (region, regionIndex) {
        if (regionIndex === 0 || Number(region.page) !== this.state.pageIndex) return;
        var lineTop = Number(region.baselineTop) - Number(region.baselineShift || 0);
        var start = this.viewer.pdfToCss(region.left, lineTop);
        var end = this.viewer.pdfToCss(Number(region.left) + Number(region.width || 0),
          lineTop);
        group.appendChild(svg('line', {
          x1: start.x, y1: start.y, x2: end.x, y2: end.y,
          class: 'dtb-flow-baseline' +
            (region.reviewStatus === 'suggested' ? ' is-suggested' : '') +
            (isSelected ? ' is-selected' : ''),
          'data-field-id': field.id
        }));
        if (region.drawUnderline) {
          var offset = region.underlineOffset != null ? Number(region.underlineOffset) : 2;
          var ruleTop = region.underlineTop != null
            ? Number(region.underlineTop) : Number(region.baselineTop) + offset;
          var ruleLeft = region.underlineLeft != null
            ? Number(region.underlineLeft) : Number(region.left);
          var ruleWidth = region.underlineWidth != null
            ? Number(region.underlineWidth) : Number(region.width || 0);
          var a = this.viewer.pdfToCss(ruleLeft, ruleTop);
          var b = this.viewer.pdfToCss(ruleLeft + ruleWidth, ruleTop);
          group.appendChild(svg('line', {
            x1: a.x, y1: a.y, x2: b.x, y2: b.y,
            class: 'dtb-flow-rule' +
              (region.reviewStatus === 'suggested' ? ' is-suggested' : ''),
            'data-field-id': field.id
          }));
        }
        var caption = svg('text', {
          x: start.x + 2, y: start.y - 2, class: 'dtb-flow-label',
          'data-field-id': field.id
        });
        caption.textContent = 'Строка ' + (regionIndex + 1) +
          (region.reviewStatus === 'suggested' ? ' · не подтверждена' : '');
        group.appendChild(caption);
      }, this);

      // Page expansion: show the anchor, the movable block, the reserve and
      // where the inserted rows would land, so the geometry can be judged on
      // the page rather than from numbers alone.
      if (field.expansion && Number(field.expansion.page) === this.state.pageIndex) {
        this._renderExpansion(group, field, isSelected);
      }

      var viewer = this.viewer;
      function drawText(region, line) {
        var indent = Number(line.indent || 0);
        var align = line.align || field.align;
        var fraction = align === 'center' ? 0.5 : align === 'right' ? 1 : 0;
        var x = Number(region.left) + indent + (Number(region.width) - indent) * fraction;
        var top = Number(region.baselineTop) - Number(region.baselineShift || 0) + (line.lineOffset || 0);
        var at = viewer.pdfToCss(x, top);
        var text = svg('text', {
          transform: 'translate(' + at.x + ' ' + at.y + ') rotate(' + viewer.viewport.rotation +
            ') scale(' + (line.widthScale || 1) + ' 1)',
          class: 'dtb-fast-text',
          'font-size': Number(line.fontSize || field.fontSize || 12) *
            Math.hypot(viewer.viewport.transform[0], viewer.viewport.transform[1]),
          'text-anchor': fraction === 1 ? 'end' : fraction ? 'middle' : 'start',
          'data-field-id': field.id
        });
        text.textContent = line.text;
        group.appendChild(text);
      }
      if (assignments) {
        assignments.forEach(function (line) {
          if (Number(line.page) === this.state.pageIndex) drawText(regions[line.regionIndex] || field, line);
        }, this);
      } else if (field.layoutMode !== 'flow-reference') {
        var raw = type === 'static' ? field.text : payload && global.CRMDocumentEngine.overlayRenderer.resolve(field.source, payload);
        var formatted = ns.validation && ns.validation.format ? ns.validation.format(field.format, raw) : raw;
        if (formatted) drawText(field, { text: String(formatted).replace(/\s+/g, ' '), indent: field.firstLineIndent });
      }
    } else {
      var rawCheck = payload && global.CRMDocumentEngine.overlayRenderer.resolve(field.source, payload);
      var selected = Object.prototype.hasOwnProperty.call(field, 'equals')
        ? (Array.isArray(field.equals) ? field.equals.indexOf(rawCheck) !== -1 : rawCheck === field.equals)
        : !!rawCheck;
      if (field.invert) selected = !selected;
      if (selected) this._drawMark(group, field);
    }
    var label = svg('text', { x: rect.x + 2, y: Math.max(10, rect.y - 3), class: 'dtb-field-label', 'data-field-id': field.id });
    label.textContent = field.id;
    group.appendChild(label);
    if (isSelected && !this.state.extraFieldIds.length && !field.locked) {
      var corner = this.viewer.pdfToCss(geometry.left + geometry.width, geometry.top + geometry.height);
      group.appendChild(svg('rect', {
        x: corner.x - 4, y: corner.y - 4, width: 8, height: 8,
        class: 'dtb-handle dtb-resize-handle', 'data-field-id': field.id, 'data-handle': 'resize'
      }));
      if (type !== 'check') {
        var handle = this.viewer.pdfToCss(Number(field.left) + Number(field.width || 0) / 2, geometry.baseline);
        group.appendChild(svg('circle', {
          cx: handle.x, cy: handle.y, r: 5, class: 'dtb-handle dtb-baseline-handle',
          'data-field-id': field.id, 'data-handle': 'baseline'
        }));
      }
    }
    this.svg.appendChild(group);
  };

  // Reuse the print renderer for ticks, crosses, filled squares and tuning.
  OverlayEditor.prototype._drawMark = function (group, field) {
    var viewer = this.viewer;
    var mark = svg('g', { class: 'dtb-check-preview' });
    var scale = Math.hypot(viewer.viewport.transform[0], viewer.viewport.transform[1]);
    global.CRMDocumentEngine.checkbox.mark({
      drawLine: function (line) {
        var start = viewer.pdfToCss(line.start.x, -line.start.y);
        var end = viewer.pdfToCss(line.end.x, -line.end.y);
        mark.appendChild(svg('line', {
          x1: start.x, y1: start.y, x2: end.x, y2: end.y,
          stroke: '#0b5c2f', 'stroke-width': line.thickness * scale
        }));
      },
      drawRectangle: function (square) {
        var rect = viewer.rectToCss(square.x, -square.y - square.height, square.width, square.height);
        mark.appendChild(svg('rect', Object.assign(rect, { fill: '#0b5c2f' })));
      }
    }, field.left, -field.baselineTop, field.glyphSize || 8.5,
    Object.assign({}, field, { style: field.markStyle }));
    group.appendChild(mark);
  };

  // Draw the expansion rule on the canvas: the insertion anchor, the block of
  // page content that would move, the declared bottom reserve and a preview of
  // each row that could be inserted.
  OverlayEditor.prototype._renderExpansion = function (group, field, isSelected) {
    var spec = field.expansion;
    var pageWidth = (this.viewer.pages[this.state.pageIndex] || {}).width || 595.32;
    var pending = spec.reviewStatus !== 'approved';
    var page = spec.page != null ? Number(spec.page) : Number(field.page);
    var pageLayout = (this.state.project.pageLayout || {})[page] || null;
    var self = this;

    function horizontal(top, className) {
      var a = self.viewer.pdfToCss(0, top);
      var b = self.viewer.pdfToCss(pageWidth, top);
      group.appendChild(svg('line', {
        x1: a.x, y1: a.y, x2: b.x, y2: b.y,
        class: className + (pending ? ' is-suggested' : '') +
          (isSelected ? ' is-selected' : ''),
        'data-field-id': field.id
      }));
    }

    horizontal(Number(spec.insertionTop), 'dtb-expansion-anchor');
    horizontal(Number(pageLayout ? pageLayout.shiftToTop : spec.shiftToTop),
      'dtb-expansion-block-end');
    if (pageLayout) {
      horizontal(Number(pageLayout.fixedHeaderUntil || 0), 'dtb-expansion-block-end');
      if (pageLayout.fixedFooterFrom != null) {
        horizontal(Number(pageLayout.fixedFooterFrom), 'dtb-expansion-block-end');
      }
      if (pageLayout.crossPageFlow) {
        horizontal(Number(pageLayout.crossPageFlow.sourceFromTop), 'dtb-expansion-anchor');
        horizontal(Number(pageLayout.crossPageFlow.sourceToTop), 'dtb-expansion-block-end');
      }
    }

    // The rows that could open, previewed at their maximum count.
    var rows = Number(spec.maxExtraRows || 1);
    var height = Number(spec.rowHeight || 14);
    var line = spec.line || {};
    for (var index = 0; index < rows; index += 1) {
      var top = Number(spec.insertionTop) + index * height;
      var rect = this.viewer.rectToCss(Number(line.left || field.left), top,
        Number(line.width || field.width), height);
      group.appendChild(svg('rect', {
        x: rect.x, y: rect.y, width: rect.width, height: rect.height,
        class: 'dtb-expansion-row' + (pending ? ' is-suggested' : ''),
        'data-field-id': field.id
      }));
    }

    var caption = this.viewer.pdfToCss(Number(line.left || field.left),
      Number(spec.insertionTop));
    var label = svg('text', {
      x: caption.x + 2, y: caption.y - 3, class: 'dtb-expansion-label',
      'data-field-id': field.id
    });
    var budget = pageLayout
      ? ns.schema.pageBudgetOf(Object.assign({}, pageLayout, {
          pageHeight: (this.viewer.pages[page] || {}).height || 841.92
        })).total
      : (spec.bottomReserve || 0);
    label.textContent = 'Расширение: до ' + rows + '×' + height + ' pt' +
      ' (запас ' + budget + ' pt)' +
      (pageLayout && pageLayout.crossPageFlow
        ? ' · целый блок → стр. ' + (Number(pageLayout.crossPageFlow.targetPage) + 1) : '') +
      (pending ? ' · не подтверждено' : '');
    group.appendChild(label);
  };

  ns.OverlayEditor = OverlayEditor;
}(typeof window !== 'undefined' ? window : this));
