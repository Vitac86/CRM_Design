const {schema, sourceCatalog, fixtures, identifierProtection, io} = window.CRMDocumentBuilder;
const {overlayRenderer: renderer, fieldMaps} = window.CRMDocumentEngine;
const defaultProfile = 'ru-resident-normal';
const sourceTitle = {umi: 'UMI', normalized: 'Карточка клиента', 'wizard-input': 'Мастер документов', 'operator-input': 'Ввод в мастере', workflow: 'Данные операции'};
const labels = {
  'field.client-postal-address':'Почтовый адрес клиента',
  'field.client-snils':'СНИЛС клиента',
  'field.client-english-name':'Наименование на английском языке',
  'field.client-legal-form':'Организационно-правовая форма',
  'field.client-kpp':'КПП клиента',
  'field.client-ogrn':'ОГРН клиента',
  'field.client-website':'Сайт клиента',
  'field.representativeSignerLine':'Подпись представителя',
  'field.extra-contract-number':'Номер брокерского договора',
  'field.extra-contract-date':'Дата брокерского договора',
  'field.extra-account-portfolio':'Счёт внутреннего учёта (портфель)',
  'field.extra-stock-portfolio':'Портфель фондового рынка',
  'field.extra-derivatives-portfolio':'Портфель срочного рынка',
  'field.extra-currency-portfolio':'Портфель валютного рынка',
  'field.client-id-or-inn':'Документ клиента или ИНН',
  'check.anketa-role-client':'Анкету заполняет клиент',
  'check.anketa-role-representative':'Анкету заполняет представитель',
  'check.anketa-role-beneficiary':'Выгодоприобретатель',
  'check.anketa-role-beneficial-owner':'Бенефициарный владелец',
  'check.anketa-mode-first':'Первичное заполнение анкеты',
  'check.anketa-mode-change':'Изменение анкетных данных',
  'check.citizenship-rf':'Гражданство РФ',
  'check.citizenship-other':'Иное гражданство',
  'check.tax-resident-rf-yes':'Налоговый резидент РФ',
  'check.tax-resident-rf-no':'Не является налоговым резидентом РФ',
  'check.fatca-yes':'Налогоплательщик США',
  'check.fatca-no':'Не является налогоплательщиком США',
  'check.strategic-company-yes':'Стратегическое предприятие',
  'check.strategic-company-no':'Не относится к стратегическим предприятиям',
  'check.licensed-activity-yes':'Есть лицензируемая деятельность',
  'check.licensed-activity-no':'Нет лицензируемой деятельности',
  'subject.displayName': 'ФИО клиента',
  'subject.phone': 'Телефон клиента',
  'subject.email': 'Электронная почта клиента',
  'field.clientFullName': 'Полное имя клиента',
  'field.client-birth-date': 'Дата рождения клиента',
  'field.client-birth-place': 'Место рождения клиента',
  'field.client-passport-number': 'Номер паспорта клиента',
  'field.passportSeriesNumber': 'Серия и номер паспорта' ,
  'field.client-passport-issued-by': 'Кем выдан паспорт',
  'field.client-registration-address': 'Адрес регистрации',
  'field.documentDateRu': 'Дата заявления'
};
const descriptions = Object.fromEntries(sourceCatalog.collect(window.CRMDocumentEngine).map(info => [info.path, info]));
export const profiles = Object.fromEntries(fixtures.profiles.map((profile, index) => [profile.id, [
  'Короткие значения', 'Обычные значения', 'Длинные значения',
  'Организация', 'Организация · длинные значения', 'Нерезидент · английский',
  'Нерезидент · длинные значения', 'Иностранная организация', 'Иностранная организация · длинные значения',
  'Смешанный русский и английский', 'Без необязательных значений', 'Все флажки', 'Только обязательные значения'
][index]]));
export const dateFormats = {dateRu: 'ДД.ММ.ГГГГ', raw: 'Как введено', dateMonthYearShort: 'ММ.ГГГГ'};
export const numberFormats = {raw: 'Как введено', numberRu: 'С десятичной запятой'};
export const uid = () => crypto.randomUUID();

export function describe(source, raw = {}) {
  const info = descriptions[source] || sourceCatalog.infoFor(source);
  const title = labels[source] || raw.label || (/[а-яё]/i.test(info.label) ? info.label : null);
  const passport = /passport|identity|паспор/i.test(source || '');
  // A checkbox placement may represent one option of a text-valued choice.
  // Only a boolean source itself should use the yes/no input.
  // The trade order prints a combined "number от date" string.
  const isDate = source !== 'extra.extra-contract-number-date' && (info.sourceType === 'Дата' ||
    (raw.format || '').startsWith('date') ||
    /[._-](?:date|birthDate|birthday|datesign|passportIssueDate|documentDateRu)$/i.test(source || ''));
  const type = info.sourceType === 'Кнопка-флажок' || (source || '').startsWith('check.') ? 'check' :
    isDate ? 'date' : info.sourceType === 'Число' ? 'number' : 'text';
  return {id: source, source, name: title || (passport ? 'Реквизит документа' : 'Значение из мастера'),
    origin: sourceTitle[info.sourceKind] || 'Мастер документов', type, required: !!raw.required};
}

export const catalog = Object.values(descriptions)
  .filter(info => info.structure || labels[info.path] || /[а-яё]/i.test(info.label))
  .map(info => describe(info.path))
  .sort((a, b) => a.name.localeCompare(b.name, 'ru'));

export const templates = Object.values(fieldMaps).map(map => ({
  id: map.id, name: map.title || map.id, n: map.expectedPages, count: map.fields.length,
  url: map.templateUrl
})).sort((a, b) => a.name.localeCompare(b.name, 'ru'));

const idPattern = /^[a-zA-Z0-9][a-zA-Z0-9_-]*$/;
const clientMap = {individual: ['individual'], company: ['company'], all: ['individual','company']};

export async function fetchPdf(url) {
  const response = await fetch(url);
  if (!response.ok) throw new Error('Исходный PDF не найден.');
  return new Uint8Array(await response.arrayBuffer());
}

export async function sha(bytes) {
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    byte => byte.toString(16).padStart(2, '0')).join('');
}

function uiField(raw) {
  const geometry = schema.fieldGeometry(raw);
  const size = raw.fontSize || raw.glyphSize || 9;
  return {id: raw.id, v: raw.source || 'static:' + raw.id, p: raw.page,
    geometryVersion: 2, x: geometry.left, y: geometry.top,
    w: geometry.width || size, h: geometry.height,
    size, wrap: !!raw.multiline || !!raw.flowRegions?.length, unbreakable: raw.tokenBreak === 'none',
    align: raw.align || 'left', grow: !!raw.expansion, raw};
}

// In 1.1 the editor stored a glyph frame. Reconstruct the actual printed
// square once, including any edits made before saving. Keep the same IDs,
// values and the raw map. New placements already use visible rectangles.
export function migrateGeometry(d) {
  const known = new Map(variables(d).map(v => [v.id, v]));
  for (const f of [...d.fields, ...d.removed]) {
    if (f.geometryVersion >= 2) continue;
    const raw = f.raw;
    const v = known.get(f.v);
    const legacyText = !raw && !f.kind && f.v.startsWith('umi.');
    if (legacyText && v?.type === 'check') f.kind = 'text';
    if (legacyText && v?.type === 'date' && !f.format) f.format = 'raw';
    if (raw ? raw.type === 'check' : f.kind === 'check' || (!legacyText && v?.type === 'check')) {
      const printed = raw && !f.edited ? raw : {
        ...raw, type:'check', left:f.x, glyphSize:f.h,
        baselineTop:f.y + (raw ? raw.glyphSize || 9 : f.h)
      };
      const box = schema.fieldGeometry(printed);
      Object.assign(f, {x:box.left, y:box.top, w:box.width, h:box.height, size:box.height, kind:'check'});
    }
    f.geometryVersion = 2;
  }
  return d;
}

function uiDocument(base, bytes, sourceName) {
  if (!idPattern.test(base.templateId)) throw new Error('Некорректный файл проекта.');
  const fields = base.fields.filter(f => !f.explanatory).map(uiField);
  const companyOnly = base.appliesTo?.includes('company') && !base.appliesTo.includes('individual');
  return {
    id: uid(), name: base.title, rev: 1, bytes, sourceName, base, n: base.expectedPages,
    fields, vars: [], data: {}, profiles: {}, importedProfiles: {},
    activeProfile: companyOnly ? 'ru-company-normal' : defaultProfile,
    removed: [], pending: [], review: false, when: Date.now()
  };
}

export function create(bytes, name, sourceName, dims, client) {
  const id = 'doc-' + uid();
  const base = schema.emptyProject({
    templateId: id, title: name, appliesTo: clientMap[client], expectedPages: dims.length,
    outputFilename: name.replace(/[\\/:?"<>|*]/g, '-') + '.pdf', sourcePdfName: sourceName
  });
  base.productionProperties.displayCoordinates = true;
  return uiDocument(base, bytes, sourceName);
}

export async function supplied(id) {
  const template = fieldMaps[id];
  if (!template || !Object.hasOwn(fieldMaps, id)) throw new Error('Шаблон не найден в каталоге.');
  const registry = window.CRMDocumentCatalog;
  let entry;
  for (const owner of registry.documents) {
    const registered = [owner, ...(owner.packageDocuments || [])].find(item => item.overlayTemplateId === id);
    if (!registered) continue;
    entry = {
      ...registered, description: registered.description || owner.description,
      category: registered.category || owner.category,
      appliesTo: registered.appliesTo || owner.appliesTo,
      catalogOwner: owner, normalization: registry.normalization
    };
    break;
  }
  const base = schema.fromProduction(template, entry);
  return uiDocument(base, await fetchPdf(template.templateUrl), base.sourcePdf.name);
}

export function field(variable, p, x, y, w, h, kind) {
  const check = kind === 'check' || variable.type === 'check';
  if (check) w = h = Math.min(w, h);
  return {id: 'placement-' + uid(), v: variable.id, geometryVersion: 2, p, x, y, w, h,
    kind: check ? 'check' : 'text', size: check ? h : 12, wrap: !!variable.wrap, align: 'left'};
}

export async function sample() {
  const sourceName = 'IIS_v1.pdf';
  const d = create(await fetchPdf('../assets/document-manager-samples/' + sourceName),
    'Заявление на открытие ИИС', sourceName, [{}, {}, {}], 'individual');
  d.demo = 1;
  const sampleVars = [
    ['subject.displayName','ФИО клиента','text','Соколов Алексей Михайлович'],
    ['subject.birthDate','Дата рождения','date','1988-03-15'],
    ['field.passportSeriesNumber','Серия и номер паспорта','text','45 12 345678'],
    ['field.passportIssuedBy','Кем выдан паспорт','text','ОВД района Сокол г. Москвы'],
    ['field.client-registration-address','Адрес регистрации','text','г. Москва, ул. Садовая, д. 18, кв. 47'],
    ['subject.phone','Телефон клиента','text','+7 (900) 000-00-01'],
    ['subject.email','Электронная почта клиента','text','sokolov@example.org'],
    ['check.demo-notify-mail','Уведомления по почте','check',true],
    ['check.demo-account','Личный кабинет','check',false],
    ['field.documentDateRu','Дата заявления','date','2026-12-14'],
    ['check.demo-consent','Согласие на обработку','check',true]
  ];
  const definitions = sampleVars.map(([source, name, type]) => {
    if (!source.startsWith('check.demo-')) return {...describe(source), name, type};
    const id = 'v-' + uid();
    return {id, source:'extra.docwiz-'+id, name, type, custom:true, required:false,
      note:'Выбор в учебном бланке ИИС'};
  });
  d.vars = definitions.filter(v => v.custom);
  d.definitions = definitions.filter(v => !v.custom);
  d.defaults = Object.fromEntries(definitions.map((v,index) => [v.source,sampleVars[index][3]]));
  const add = (i, p, x, y, w = 333, h = 23) => {
    const v = definitions[i];
    const f = field(v, p, x, y, w, h);
    f.wrap = i === 4;
    d.fields.push(f);
    return f;
  };
  [0,1,2,3,4].forEach((i) => add(i, 0, 213, 202 + 35*i));
  add(5,0,213,424); add(6,0,213,459); add(7,0,41,540,10,10); add(8,0,251,540,10,10); add(9,0,40,726,123);
  [0,2,6].forEach((id, i) => add(id,1,213,202+35*i));
  add(10,1,41,641,10,10); add(9,1,40,726,123);
  [0,9,5].forEach((id, i) => add(id,2,213,223+35*i));
  return d;
}

export function variables(d) {
  const byId = new Map(catalog.map(v => [v.id,v]));
  const wizardLabels = new Map();
  for (const group of ['fields','checkFields','companyFields']) {
    for (const input of d.base.wizard?.[group] || []) {
      const prefix = group === 'checkFields' ? 'check.' : 'extra.';
      if (input.label) wizardLabels.set(prefix + input.key, input.label);
    }
  }
  for (const f of [...d.fields, ...d.removed]) {
    const raw = f.raw;
    if (!raw) continue;
    if (!raw.source) {
      byId.set(f.v, {id:f.v, name: raw.label || 'Постоянный текст', type:'text', origin:'Текст бланка', static:true});
      continue;
    }
    const prior = byId.get(f.v);
    const info = describe(raw.source, raw);
    if (wizardLabels.has(raw.source) && !raw.label && !labels[raw.source]) {
      info.name = wizardLabels.get(raw.source);
    }
    byId.set(f.v, {...info, required: prior?.required || !!raw.required,
      type: raw.type === 'check' && (!Object.hasOwn(raw,'equals') || typeof raw.equals === 'boolean')
        ? 'check' : info.type === 'text' && prior ? prior.type : info.type});
  }
  for (const v of [...(d.definitions || []), ...d.vars]) byId.set(v.id, v);
  return [...byId.values()];
}

export function defaultValues(d, profile = d.activeProfile) {
  const payload = basePayload(d, profile);
  return Object.fromEntries(variables(d)
    .filter(v => !v.static)
    .map(v => [v.id, v.custom ? (payload.extraValues?.[v.source.slice(6)] ?? '') :
      Object.hasOwn(payload.sourceOverrides || {},v.source) ? payload.sourceOverrides[v.source] :
      renderer.resolve(v.source, payload) ?? '']));
}

function basePayload(d, profile) {
  if (Object.hasOwn(d.importedProfiles || {}, profile)) return structuredClone(d.importedProfiles[profile].payload);
  const rawSources = d.fields.filter(f => f.p >= 0 && !d.vars.some(v => v.id === f.v))
    .map(f => ({...(f.raw || {source:f.v}),showWhen:f.condition===undefined?f.raw?.showWhen:f.condition}));
  const payload = fixtures.payloadFor(profile, {...d.base, fields: rawSources});
  if (d.defaults) {
    for (const [source, value] of Object.entries(d.defaults)) {
      if (profile === defaultProfile || source.startsWith('check.')) fixtures.assignPath(payload, source, value, true);
    }
  }
  return payload;
}

export function values(d, profile = d.activeProfile) {
  return {...defaultValues(d, profile), ...(profile === d.activeProfile ? d.data : d.profiles[profile])};
}

function toEngineField(d, f, variable) {
  const raw = f.raw;
  const check = f.kind === 'check' || (!f.kind && variable.type === 'check');
  const result = raw ? structuredClone(raw) : {id: f.id, label: variable.name, type: check ? 'check' : 'text',
    source: variable.source, optional: !variable.required, required: !!variable.required};
  if (raw && !f.edited) return result;
  if (!raw) result.preserveWhitespace = true;
  if (variable.custom) { result.optional = !variable.required; result.required = !!variable.required; }
  result.page = f.p < 0 ? f.was : f.p;
  result.left = f.x;
  if (f.condition) result.showWhen = structuredClone(f.condition);
  else if (f.condition === null) delete result.showWhen;
  if (result.type === 'check') {
    result.left = f.x - (raw?.offsetX || 0);
    result.glyphSize = raw?.glyphSize || f.h;
    result.boxSize = f.h;
    result.baselineTop = schema.checkboxBaseline(result, f.y);
    result.top = f.y;
    result.height = f.h;
    if (!raw || Object.hasOwn(f,'expected')) result.equals = f.expected ?? (variable.type === 'check' ? true : '');
    return result;
  }
  const original = raw && schema.fieldGeometry(raw);
  const firstBaseline = raw ? raw.baselineTop - original.top : Math.min(f.h - 1, f.size + 2);
  result.baselineTop = Math.max(f.y, f.y + firstBaseline);
  result.top = f.y;
  result.height = f.h;
  result.width = f.w;
  result.fontSize = f.size;
  result.align = f.align;
  if (!raw || f.size !== raw.fontSize && raw.fontSize != null) {
    result.minFontSize = raw?.minFontSize === raw?.fontSize && raw ? f.size :
      Math.min(f.size, raw?.minFontSize ?? 9);
  }
  if (!raw || f.layoutEdited) {
    const lineHeight = f.size * 1.15;
    result.multiline = !!f.wrap;
    result.maxLines = f.wrap ? Math.max(1, Math.floor(f.h / lineHeight + 0.0001)) : 1;
    result.maxHeight = f.h;
    result.lineHeight = lineHeight;
    result.tokenBreak = f.unbreakable ? 'none' : f.wrap ? 'anywhere' : 'none';
    if (f.wrap) result.preserveWhitespace = true;
    if (f.fixed) {
      delete result.flowRegions;
      delete result.expansion;
      delete result.overflowStrategy;
      delete result.ownership;
    }
  }
  if (result.flowRegions?.length) {
    // Only the first printed region belongs to the field frame. Continuations
    // may live in a different row or page and keep their reviewed positions.
    Object.assign(result, schema.geometryPatch(raw, {
      page: result.page, left: result.left, width: result.width, baselineTop: result.baselineTop
    }));
    const first = result.flowRegions[0];
    if (first.underlineLeft != null) first.underlineLeft += result.left - raw.left;
    if (first.underlineTop != null) first.underlineTop += result.baselineTop - raw.baselineTop;
    if (result.align !== raw.align && first.align != null) first.align = result.align;
  }
  const format = f.format ?? (!raw && (variable.format || (variable.type === 'date' ? 'dateRu' : undefined)));
  if (format && format !== 'raw') result.format = format;
  else if (format === 'raw') delete result.format;
  if (f.growth) {
    result.multiline = true;
    result.maxLines = Math.max(1, result.maxLines || 1);
    result.overflowStrategy = 'expand-layout';
    result.expansion = structuredClone(f.growth);
    delete result.ownership;
  }
  return result;
}

export function effective(d, {inactive = false, templateUrl} = {}) {
  const base = structuredClone(d.base);
  const vars = new Map(variables(d).map(v => [v.id,v]));
  const all = [...d.fields, ...d.removed];
  const ids = new Set();
  const annotations = d.base.fields.filter(f => f.explanatory);
  const customKeys = new Set(d.vars.map(v => v.id));
  if (customKeys.size !== d.vars.length) throw new Error('В проекте повторяется ключ новой переменной.');
  for (const f of all) {
    if (!f.id || ids.has(f.id) || !vars.has(f.v) || (f.raw && f.raw.id !== f.id)) {
      throw new Error('Нарушена связь между полями и переменными.');
    }
    ids.add(f.id);
  }
  // Keep the entire ledger in a portable project. Missing entries must be
  // explicitly recorded in removed, even for newly authored forms.
  for (const f of [...d.base.fields, ...(d.priorPlacements || [])]) {
    if (f.explanatory ? ids.has(f.id) : !ids.has(f.id)) throw new Error('Не удалось восстановить размещение «' + (f.label || f.id) + '».');
  }
  base.fields = all.map(f => {
    const v = vars.get(f.v);
    const printed = toEngineField(d, f, v);
    if (printed.id !== f.id || printed.explanatory || (printed.source || null) !== (v.source || null)) {
      throw new Error('Для поля «' + v.name + '» не совпадает источник печати.');
    }
    return printed;
  }).concat(annotations);
  base.title = d.name;
  if (d.name !== d.base.title) base.outputFilename = d.name.replace(/[\\/:?"<>|*]/g, '-') + '.pdf';
  base.expectedPages = d.n;
  base.templateUrl = templateUrl || '../assets/document-pdf-templates/' + base.templateId + '.pdf';
  identifierProtection.assertPreserved(base);
  if (!inactive) {
    if (d.fields.some(f => !Number.isInteger(f.p) || f.p < 0 || f.p >= d.n)) {
      throw new Error('Разместите оставшиеся поля или явно снимите их с бланка.');
    }
    const excluded = new Set(d.removed.map(f => f.id));
    if (excluded.size && !d.replaced) {
      // Removing one inline placement must not drop its neighbours or the
      // reviewed replacement of the original printed paragraph.
      for (const block of base.wordFlowBlocks) {
        block.runs = block.runs.filter(run => run.type !== 'fieldRef' || !excluded.has(run.fieldId));
      }
      if (base.cellOwnership) base.cellOwnership = base.cellOwnership.filter(cell => !excluded.has(cell.fieldId));
      if (base.ownershipExemptions) base.ownershipExemptions = base.ownershipExemptions.filter(cell => !excluded.has(cell.fieldId));
      if (base.sourcePathSuppressions) base.sourcePathSuppressions = base.sourcePathSuppressions.filter(rule => {
        if (!rule.fieldIds?.length) return true;
        rule.fieldIds = rule.fieldIds.filter(id => !excluded.has(id));
        return rule.fieldIds.length;
      });
    }
    if (d.replaced) {
      base.wordFlowBlocks = [];
      base.pageLayout = {};
      for (const key of schema.ROOT_LAYOUT_KEYS) delete base[key];
    } else {
      for (const layout of Object.values(base.pageLayout || {})) {
        layout.anchors = layout.anchors?.filter(id => !excluded.has(id) && !d.fields.find(f => f.id === id)?.fixed);
      }
    }
  }
  return base;
}

export function mapping(d, targetUrl) {
  const base = effective(d, {templateUrl:targetUrl});
  const active = new Map(d.fields.map(f => [f.id, f]));
  const removed = new Set(d.removed.map(f => f.id));
  const map = schema.toProduction(base);
  map.fields = map.fields.filter(f => !removed.has(f.id));
  if (map.fields.length !== active.size || map.fields.some(f => active.get(f.id)?.p !== f.page)) {
    throw new Error('Список печатаемых полей расходится с активной разметкой.');
  }
  const dependencies = new Set();
  for (const block of map.wordFlowBlocks || []) for (const run of block.runs) {
    if (run.type !== 'fieldRef') continue;
    if (!active.has(run.fieldId)) throw new Error('В текстовом блоке потеряна ссылка на поле.');
    dependencies.add(run.fieldId);
  }
  for (const f of map.fields) {
    if (f.layoutMode === 'flow-reference' && !dependencies.has(f.id)) {
      throw new Error('Поле «' + (f.label || f.id) + '» потеряло связь с текстовым блоком. Проверьте его размещение.');
    }
  }
  return map;
}

export function payloadFor(d, template) {
  const payload = basePayload(d, d.activeProfile);
  for (const key of ['subject', 'fields', 'extraValues', 'checks']) payload[key] ||= {};
  payload.sourceOverrides = {...payload.sourceOverrides};
  const known = new Map(variables(d).map(v => [v.id,v]));
  for (const [key, value] of Object.entries(d.data)) {
    const v = known.get(key);
    if (!v || v.static || !v.source) continue;
    fixtures.assignPath(payload, v.source, value, true);
    if (v.custom) delete payload.sourceOverrides[v.source];
    else payload.sourceOverrides[v.source] = value;
  }
  for (const v of d.vars) if (!Object.hasOwn(payload.extraValues, v.source.slice(6))) payload.extraValues[v.source.slice(6)] = '';
  const order = template.orderDocument || /^order-(trade|venue-transfer|bank-withdrawal)$/.test(template.id);
  const replay = {
    subject: {kind:payload.subject?.kind}, umi:{}, fields:{}, extraValues:{}, checks:{},
    sourceOverrides:{}, orderInput:{}, orderMetadata:{}, printOverrides:{}
  };
  const clauses = [...template.fields,...(template.wordFlowBlocks || []),...(template.sourcePathSuppressions || [])];
  if (order) {
    // Order preparation rebuilds the calculated fields from the actual inputs.
    // Keep its dependencies, not every unrelated value in the client profile.
    const subject = payload.subject;
    replay.orderInput = payload.orderInput || payload.extraValues;
    replay.subject.id = subject.id;
    replay.subject.code = subject.code;
    replay.subject.umi = {};
    for (const name of ['bo_num','datesign','num_investika']) {
      const value = renderer.resolve('umi.' + name, {subject, umi:subject.umi || payload.umi});
      if (value !== undefined) replay.subject.umi[name] = value;
    }
    if (subject.additionalOrderVenues) replay.subject.additionalOrderVenues = subject.additionalOrderVenues;
    if (template.id === 'order-bank-withdrawal') {
      replay.subject.bankRequisites = (subject.bankRequisites || []).filter(r => r.id === replay.orderInput.selectedRequisiteId);
    }
  }
  for (const f of clauses) {
    for (const path of [f.source,f.showWhen?.source]) {
      if (!path) continue;
      const value = renderer.resolve(path,payload);
      if (value === undefined) continue;
      if (!path.startsWith('umi.')) fixtures.assignPath(replay,path,value,true);
      if (path.startsWith('umi.') || (order && (path.startsWith('extra.docwiz-') || Object.hasOwn(payload.sourceOverrides,path)))) {
        replay.sourceOverrides[path] = value;
      }
    }
    if (f.allowPrintOverride && Object.hasOwn(payload.printOverrides || {},f.id)) {
      replay.printOverrides[f.id] = payload.printOverrides[f.id];
    }
  }
  return replay;
}

export const needsRule = f => !!f.needsRule;

export function replacement(d, bytes, filename, dims, demo) {
  const next = {...structuredClone({...d, bytes:undefined, view:undefined}), bytes, id:uid(),
    sourceName:filename, demo, n:dims.length, rev:d.rev+1, previous:d.id, replaced:true,
    pending:dims.map((_,i) => i), review:true};
  next.base.sourcePdfSha256 = '';
  next.base.productionProperties.displayCoordinates = true;
  next.priorPlacements = d.fields.map(({id,v,p,x,y,w,h}) => ({id,v,p,x,y,w,h}));
  const layoutPages = new Set([
    ...Object.keys(next.base.pageLayout || {}).map(Number),
    ...(next.base.sourcePathSuppressions || []).map(rule => rule.page),
    ...(next.base.wordFlowBlocks || []).map(block => block.page)
  ]);
  for (const f of next.fields) {
    const p = f.p >= 0 ? f.p : f.was;
    const size = dims[p];
    if (!size || f.x + f.w > size.w + .1 || f.y + f.h > size.h + .1) {
      f.was = p;
      f.p = -1;
    }
    if (f.growth || f.raw?.expansion || f.raw?.ownership || f.raw?.flowRegions || f.raw?.layoutMode || layoutPages.has(p)) {
      f.needsRule = true;
      if (f.raw?.layoutMode || (next.base.wordFlowBlocks || []).some(block => block.runs?.some(run => run.fieldId === f.id))) f.sourceDependent = true;
    }
  }
  return next;
}

export function projectFile(d, portable = true) {
  const base = effective(d, {inactive:true});
  const manager = {
    version:1, revision:d.rev, replaced:!!d.replaced, fields:d.fields, variables:d.vars,
    definitions:d.definitions || [], removed:d.removed, pending:d.pending, review:d.review,
    sourceName:d.sourceName, priorPlacements:d.priorPlacements
  };
  if (portable) Object.assign(manager, {
    activeProfile:d.activeProfile, profiles:{...d.profiles, [d.activeProfile]:d.data},
    importedProfiles:d.importedProfiles, defaults:d.defaults, demo:d.demo
  });
  return {...base, manager};
}

export function fromFile(data, bytes, filename) {
  const {manager, embeddedPdf, ...raw} = data;
  const {project} = io.importProjectText(JSON.stringify(raw));
  identifierProtection.assertPreserved(project);
  const d = uiDocument(project, bytes, filename || manager?.sourceName || project.sourcePdf?.name);
  if (!manager) return d;
  if (manager.version !== 1 || !Array.isArray(manager.fields) || !Array.isArray(manager.variables) || !Array.isArray(manager.removed)) {
    throw new Error('Версия рабочего проекта не поддерживается.');
  }
  const invalidField = f => !f || !idPattern.test(f.id) || !/^[a-zA-Z0-9_:.-]+$/.test(f.v) ||
    !Number.isInteger(f.p) || f.p < -1 || (f.p === -1 && (!Number.isInteger(f.was) || f.was < 0)) ||
    ![f.x,f.y,f.w,f.h,f.size].every(Number.isFinite) || f.w <= 0 || f.h <= 0;
  // Removed entries may refer to a page that no longer exists in the new PDF.
  if ([...manager.fields,...manager.removed].some(invalidField) || manager.fields.some(f => f.p >= d.n) ||
      !Array.isArray(manager.pending || []) || (manager.pending || []).some(p => !Number.isInteger(p) || p < 0 || p >= d.n) ||
      (manager.definitions || []).some(v => !/^[a-zA-Z0-9_.-]+$/.test(v.id)) ||
      manager.variables.some(v => !/^v-[a-f0-9-]+$/.test(v.id) || v.source !== 'extra.docwiz-' + v.id)) {
    throw new Error('В проекте повреждены ключи новых переменных.');
  }
  Object.assign(d, {
    rev:manager.revision, replaced:manager.replaced, fields:manager.fields, vars:manager.variables,
    definitions:manager.definitions, removed:manager.removed, pending:manager.pending || [], review:manager.review,
    activeProfile:manager.activeProfile || d.activeProfile, profiles:manager.profiles || {},
    importedProfiles:manager.importedProfiles || {}, defaults:manager.defaults, demo:manager.demo,
    priorPlacements:manager.priorPlacements
  });
  d.data = d.profiles[d.activeProfile] || {};
  const saved = new Map(project.fields.filter(f => !f.explanatory).map(f => [f.id, f]));
  const placements = [...d.fields, ...d.removed];
  if (saved.size !== placements.length || placements.some(f => {
    const raw = saved.get(f.id);
    return !raw || raw.page !== (f.p < 0 ? f.was : f.p) ||
      (raw.type !== 'check' && Math.abs(raw.left - f.x) > .001);
  })) throw new Error('В файле две разные версии разметки. Проверьте проект перед импортом.');
  migrateGeometry(d);
  // A work-in-progress must reopen even when final printing is still blocked.
  const restored = effective(d, {inactive:true});
  if (restored.fields.some(f => !f.explanatory && saved.get(f.id)?.source !== f.source)) {
    throw new Error('В файле расходятся сохранённые источники полей.');
  }
  return d;
}

export function pack(d, result) {
  if (d.pending.length || d.fields.some(needsRule)) throw new Error('Проверьте все страницы и правила размещения перед передачей.');
  if (!result?.report?.ok || !result.bytes?.length || !result.sha ||
      result.report.templateSha256 !== 'sha256:' + result.sha || d.base.sourcePdfSha256 !== result.sha) {
    throw new Error('Не удалось подтвердить проверку текущего PDF. Повторите заполнение.');
  }
  const id = d.base.templateId;
  const path = {
    source:'source/' + id + '.pdf', project:'mapping/' + id + '.builder.json',
    map:'mapping/' + id + '.js', registry:'mapping/' + id + '.registry.json',
    variables:'variables.json', preview:'preview/filled.pdf', data:'preview/test-data.json'
  };
  const working = effective(d);
  const marker = '  global.CRMDocumentEngine =';
  // The standard exporter keeps all protected bindings. The active map is the
  // same audited object that was passed to the renderer for this snapshot.
  const wrapper = io.productionJs(working);
  const map = mapping(d);
  if (!result.template || !io.semanticEqual({...result.template, templateUrl:map.templateUrl}, map) ||
      !io.semanticEqual(result.payload, payloadFor(d, map))) {
    throw new Error('Разметка или тестовые значения изменились. Повторите заполнение.');
  }
  if (!wrapper.includes('  var TEMPLATE = ') || !wrapper.includes(marker)) {
    throw new Error('Формат экспорта изменился. Передача остановлена.');
  }
  const js = wrapper.slice(0, wrapper.indexOf('  var TEMPLATE = ')) +
    '  var TEMPLATE = ' + io.stableStringify(map).trimEnd() + ';\n\n' + wrapper.slice(wrapper.lastIndexOf(marker));
  const uses = v => d.fields.filter(f => f.v === v).map(f => ({id:f.id, page:f.p+1}));
  const dependencies = [...map.fields,...(map.wordFlowBlocks || []),...(map.sourcePathSuppressions || [])];
  const conditions = v => dependencies.filter(item => item.showWhen?.source === v.source)
    .map(item => ({id:item.id, page:item.page+1}));
  const vars = d.vars.filter(v => uses(v.id).length || conditions(v).length).map(v => ({
    key:v.id, source:v.source, title:v.name, type:v.type, required:v.required, note:v.note,
    status:'pending-connection', placements:uses(v.id), conditions:conditions(v)
  }));
  return {
    [path.source]:d.bytes,
    [path.project]:{...projectFile(d, false), fixtures:[], sourcePdfSha256:result.sha, templateUrl:path.source},
    [path.map]:js,
    [path.registry]:io.registryFragment(working),
    [path.variables]:vars,
    [path.preview]:result.bytes,
    [path.data]:{schemaVersion:1, templateId:id, synthetic:true, profiles:[
      {id:d.activeProfile, title:'Проверенный пример', payload:result.payload}
    ]},
    'manifest.json':{
      version:1, templateId:id, title:d.name, revision:d.rev, sourcePdfSha256:result.sha, files:path,
      changes:{sourceReplaced:!!d.replaced, removed:d.removed.map(f => ({id:f.id, variable:f.v,
        formerPage:(f.p >= 0 ? f.p : f.was)+1, remaining:uses(f.v)})),
        active:d.fields.flatMap(f => {
          const prior = d.priorPlacements?.find(item => item.id === f.id);
          if (prior && ['p','x','y','w','h','v'].every(key => prior[key] === f[key])) return [];
          if (!prior && !f.edited && f.raw) return [];
          return [{id:f.id, page:f.p+1, variable:f.v,
            ...(prior ? {formerPage:prior.p+1, formerVariable:prior.v} : {})}];
        })},
      validation:{ok:true, fingerprint:result.report.fingerprint},
      actions:vars.map(v => ({action:'connect-variable', key:v.key, source:v.source}))
    }
  };
}
