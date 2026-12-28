(function (global) {
  'use strict';

  var ns = global.CRMDocumentBuilder = global.CRMDocumentBuilder || {};
  var SourceCatalog = {};
  var PATH_RE = /^(subject|field|extra|check|umi)\.[A-Za-z0-9][A-Za-z0-9._-]*$/;

  var LABELS = {
    'subject.displayName': 'Полное имя / наименование',
    'subject.kind': 'Тип субъекта',
    'subject.inn': 'ИНН',
    'subject.email': 'Email',
    'subject.phone': 'Телефон',
    'subject.citizenship': 'Гражданство',
    'subject.birthDate': 'Дата рождения',
    'subject.birthPlace': 'Место рождения',
    'subject.registrationAddress': 'Адрес регистрации',
    'subject.legalAddress': 'Юридический адрес',
    'field.client-full-name': 'ФИО / наименование клиента',
    'field.client-inn': 'ИНН клиента',
    'field.client-code': 'Код клиента',
    'field.client-citizenship': 'Гражданство клиента',
    'field.client-passport-series': 'Серия документа',
    'field.client-passport-number': 'Номер документа',
    'field.client-passport-issue-date': 'Дата выдачи документа',
    'field.client-passport-issued-by': 'Кем выдан документ',
    'field.client-registration-address': 'Адрес регистрации',
    'field.client-legal-address': 'Юридический адрес',
    'umi.address.registration': 'Адрес регистрации целиком',
    'umi.address.legal': 'Юридический адрес целиком',
    'field.clientFullName': 'ФИО / наименование клиента',
    'field.passportSeries': 'Серия документа',
    'field.passportNumber': 'Номер документа',
    'field.passportIssuedBy': 'Кем выдан документ',
    'field.passportIssueDate': 'Дата выдачи документа',
    'field.registrationAddress': 'Адрес регистрации',
    'field.documentDateRu': 'Дата документа',
    'field.representativeFullName': 'ФИО представителя',
    'field.representativeRole': 'Должность представителя'
  };

  function humanize(path) {
    if (LABELS[path]) return LABELS[path];
    var key = String(path || '').split('.').slice(1).join('.')
      .replace(/^extra-/, '').replace(/[-_]+/g, ' ');
    return key ? key.charAt(0).toUpperCase() + key.slice(1) : path;
  }

  function category(path, sourceKind) {
    if (sourceKind === 'operator-input') return 'Workflow / operator input';
    if (path.indexOf('umi.') === 0) return 'Exact UMI variables';
    if (path.indexOf('check.') === 0) return 'Checkbox and choice values';
    if (path.indexOf('extra.') === 0) return 'Wizard-specific values';
    if (/representative|rep|authority/i.test(path)) return 'Representative';
    if (/passport|identity|document|issued|birth/i.test(path)) return 'Identity document';
    if (/address|city|country|citizenship/i.test(path)) return 'Addresses';
    if (/email|phone|website/i.test(path)) return 'Contact data';
    if (/contract|account|portfolio|agreement|bank/i.test(path)) return 'Agreement/account data';
    if (/qualification|qualified|criterion/i.test(path)) return 'Qualification data';
    if (path.indexOf('subject.') === 0) return 'Individual / legal entity';
    return 'CRM normalized values';
  }

  function kindOf(path, metadata) {
    var entry = metadata || {};
    if (entry.operatorInput) return 'operator-input';
    if (entry.kind === 'workflow') return 'workflow';
    if (entry.kind === 'umi' || entry.kind === 'umi-either' ||
        entry.kind === 'composed' || String(path || '').indexOf('umi.') === 0) {
      return 'umi';
    }
    if (String(path || '').indexOf('extra.') === 0 ||
        String(path || '').indexOf('check.') === 0) return 'wizard-input';
    return 'normalized';
  }

  // The generated registry is the authority for exact UMI paths and for the
  // exceptional workflow aliases that deliberately do not come from UMI.
  // Build one searchable index from both exact fields and aliases. Alias
  // targets are included too: composed adapters such as
  // `umi.address.registration` are valid production sources even though no
  // workbook row has that synthetic path by itself.
  // The generated registry is immutable. Keep usage specific to the active
  // template outside this index so one template cannot pollute another.
  var cachedRegistry;
  var cachedIndex;
  function registryIndex(engine) {
    var registry = engine && engine.umiRegistry || {};
    if (registry === cachedRegistry) return cachedIndex;
    var index = {};
    var relative = {};
    var exact = {};
    (registry.fields || []).forEach(function (field) {
      exact[field.source] = field;
      if (field.subjectSource) {
        var variants = relative[field.subjectSource] || (relative[field.subjectSource] = []);
        variants.push(field);
      }
    });

    function add(path, metadata, label) {
      if (typeof path !== 'string' || !PATH_RE.test(path)) return;
      if (index[path]) return;
      var alias = metadata || {};
      var target = typeof alias.umi === 'string' && !alias.operatorInput &&
        (alias.kind === 'umi' || alias.kind === 'composed-address') ? alias.umi : path;
      var variants = relative[target];
      // A relative name shared by individuals and companies is a separate
      // choice. A single-structure shorthand can be shown with its exact path.
      if (variants && variants.length === 1) target = variants[0].source;
      var definition = exact[target];
      // Shared subject names retain their own paths. The input type is
      // unambiguous when every possible subject uses the same UMI type.
      var sourceType = definition && definition.sourceType;
      if (!sourceType && variants && variants.every(function (entry) {
        return entry.sourceType === variants[0].sourceType;
      })) sourceType = variants[0].sourceType;
      var key = target;
      // The registry defines both spellings as the same composition of the
      // subject's name. Keep the three original payload keys selectable.
      if (path === 'field.clientFullName' || path === 'field.client-full-name') key = 'subject.displayName';
      // UMI 428 describes the registration address. Do not list it as an
      // interchangeable citizenship source even though the old registry
      // points both normalized citizenship aliases there.
      if (path === 'subject.citizenship' || path === 'field.client-citizenship') key = 'subject.citizenship';
      var sourceKind = kindOf(path, metadata);
      index[path] = {
        path: path,
        label: LABELS[path] || label || (definition && definition.title) || humanize(path),
        groupKey: key,
        structure: exact[path] && exact[path].structureKey,
        structureName: exact[path] && exact[path].structure,
        umiId: exact[path] && exact[path].umiId,
        sourceType: sourceType,
        category: category(path, sourceKind),
        sourceKind: sourceKind,
        registryKind: metadata && metadata.kind || null,
        operatorInput: !!(metadata && metadata.operatorInput),
        note: metadata && metadata.note || '',
        known: true
      };
    }

    (registry.fields || []).forEach(function (field) {
      add(field.source, { kind: 'umi', title: field.title }, field.title);
      if (field.subjectSource) add(field.subjectSource, { kind: 'umi' }, field.title);
    });
    Object.keys(registry.aliases || {}).forEach(function (path) {
      var alias = registry.aliases[path] || {};
      add(path, alias, alias.title);
      var targets = alias.umi && typeof alias.umi === 'object'
        ? Object.values(alias.umi) : [alias.umi];
      targets.forEach(function (target) {
        add(target, { kind: 'umi', title: alias.title, note: alias.note }, alias.title);
      });
    });
    (registry.unregisteredSources || []).forEach(function (path) {
      if (typeof path !== 'string' || !PATH_RE.test(path) || index[path]) return;
      var sourceKind = kindOf(path, null);
      index[path] = {
        path: path, label: humanize(path), category: category(path, sourceKind),
        sourceKind: sourceKind, registryKind: 'unregistered',
        operatorInput: false, note: '', known: true
      };
    });
    cachedRegistry = registry;
    cachedIndex = index;
    return index;
  }

  function infoFor(path, engine) {
    var value = String(path || '');
    var known = registryIndex(engine || global.CRMDocumentEngine)[value];
    if (known) return known;
    var sourceKind = kindOf(value, null);
    return {
      path: value, label: humanize(value), category: category(value, sourceKind),
      sourceKind: sourceKind, registryKind: null, operatorInput: false,
      note: '', known: false
    };
  }

  function collect(engine, project) {
    var paths = {};
    var registered = registryIndex(engine);
    function add(path, local, label) {
      if (typeof path !== 'string' || !PATH_RE.test(path)) return;
      if (!paths[path]) {
        var info = registered[path] || infoFor(path, engine);
        paths[path] = Object.assign({ groupKey: path }, info, { local: false, uses: 0 });
      }
      var entry = paths[path];
      if (local) entry.local = true;
      if (label && !LABELS[path] && !entry.structure) entry.label = String(label);
      return entry;
    }
    Object.keys(registered).forEach(function (path) { add(path); });
    function visit(owner, local) {
      (owner.fields || []).forEach(function (field) {
        var entry = add(field.source, local, local && field.label);
        if (local && entry) entry.uses += 1;
        if (field.showWhen) add(field.showWhen.source, local);
      });
      (owner.wordFlowBlocks || []).forEach(function (block) {
        if (block.showWhen) add(block.showWhen.source, local);
      });
    }
    var maps = engine && engine.fieldMaps || {};
    Object.keys(maps).forEach(function (id) { visit(maps[id], false); });
    if (project) {
      visit(project, true);
      ['fields', 'checkFields', 'companyFields'].forEach(function (group) {
        ((project.wizard || {})[group] || []).forEach(function (control) {
          add((group === 'checkFields' ? 'check.' : 'extra.') + control.key, true, control.label);
          if (control.showWhen) add(control.showWhen.source, true);
        });
      });
    }
    return Object.keys(paths).sort().map(function (path) { return paths[path]; });
  }

  function normalize(value) {
    return String(value || '').replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase()
      .replace(/ё/g, 'е').replace(/[_.\s-]+/g, ' ').trim();
  }

  // A group is only a navigation aid. Each path still reads its own payload
  // key. Never replace the value stored in an existing binding by an alias.
  function choices(sources, scope, query, selected) {
    var groups = new Map();
    var phrase = normalize(query);
    var words = phrase.split(' ').filter(Boolean);
    var exactQuery = String(query || '').trim().toLowerCase();
    sources.forEach(function (source) {
      if (scope === 'umi' && !source.structure) return;
      if (scope.indexOf('umi:') === 0 && source.structure !== scope.slice(4)) return;
      var key = source.groupKey || source.path;
      var bucket = groups.get(key);
      if (!bucket) {
        bucket = { paths: [], local: false, common: false };
        groups.set(key, bucket);
      }
      bucket.paths.push(source);
      if (source.local) bucket.local = true;
      if (LABELS[source.path]) bucket.common = true;
    });
    var out = [];
    groups.forEach(function (group) {
      if (scope === 'project' && !group.local) return;
      if (scope === 'common' && !group.common) return;
      var score = -1;
      group.paths.forEach(function (source) {
        var matches = !words.length;
        if (!matches) {
          var haystack = normalize([source.label, source.path, source.structureName,
            source.umiId, source.sourceType].join(' ')) + ' ' + source.path.toLowerCase();
          matches = words.every(function (word) { return haystack.indexOf(word) !== -1; });
        }
        if (!matches) return;
        var rank = source.path.toLowerCase() === exactQuery ? 10 :
          phrase && normalize(source.label) === phrase ? 9 :
          source.path === selected ? 8 : source.uses ? 6 : source.local ? 4 :
          source.path === 'subject.displayName' ? 3.5 :
          LABELS[source.path] ? 3 : source.structure ? 2 : 1;
        if (rank > score) { score = rank; group.primary = source; }
      });
      if (group.primary) {
        group.relevance = score >= 9 ? score : phrase && normalize(group.primary.label).startsWith(phrase) ? 1 : 0;
        out.push(group);
      }
    });
    return out.sort(function (a, b) {
      return b.relevance - a.relevance ||
        Number(b.local) - Number(a.local) || a.primary.label.localeCompare(b.primary.label, 'ru');
    });
  }

  SourceCatalog.choices = choices;
  SourceCatalog.PATH_RE = PATH_RE;
  SourceCatalog.isValid = function (path) { return PATH_RE.test(String(path || '')); };
  SourceCatalog.labelFor = humanize;
  SourceCatalog.categoryFor = function (path) {
    var info = infoFor(path, global.CRMDocumentEngine);
    return info.category;
  };
  SourceCatalog.registryIndex = registryIndex;
  SourceCatalog.infoFor = function (path) { return infoFor(path, global.CRMDocumentEngine); };
  SourceCatalog.sourceKindFor = function (path) {
    return infoFor(path, global.CRMDocumentEngine).sourceKind;
  };
  SourceCatalog.isKnownUmi = function (path) {
    var value = String(path || '');
    return value.indexOf('umi.') !== 0 || !!registryIndex(global.CRMDocumentEngine)[value];
  };
  SourceCatalog.collect = collect;
  ns.sourceCatalog = SourceCatalog;
}(typeof window !== 'undefined' ? window : this));
