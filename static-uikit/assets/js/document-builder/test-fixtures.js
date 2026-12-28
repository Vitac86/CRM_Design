(function (global) {
  'use strict';

  var ns = global.CRMDocumentBuilder = global.CRMDocumentBuilder || {};
  var Fixtures = {};

  var PROFILES = [
    { id: 'ru-resident-short', title: 'Russian resident — short values', language: 'ru', kind: 'individual', resident: true, length: 'short' },
    { id: 'ru-resident-normal', title: 'Russian resident — normal values', language: 'ru', kind: 'individual', resident: true, length: 'normal' },
    { id: 'ru-resident-long', title: 'Russian resident — long values', language: 'ru', kind: 'individual', resident: true, length: 'long' },
    { id: 'ru-company-normal', title: 'Russian legal entity — normal values', language: 'ru', kind: 'company', resident: true, length: 'normal' },
    { id: 'ru-company-long', title: 'Russian legal entity — long values', language: 'ru', kind: 'company', resident: true, length: 'long' },
    { id: 'en-nonresident-normal', title: 'English nonresident individual — normal values', language: 'en', kind: 'individual', resident: false, length: 'normal' },
    { id: 'en-nonresident-long', title: 'English nonresident individual — long values', language: 'en', kind: 'individual', resident: false, length: 'long' },
    { id: 'en-company-normal', title: 'Foreign legal entity — normal English values', language: 'en', kind: 'company', resident: false, length: 'normal' },
    { id: 'en-company-long', title: 'Foreign legal entity — long English values', language: 'en', kind: 'company', resident: false, length: 'long' },
    { id: 'mixed-ru-en', title: 'Mixed Russian / English data', language: 'mixed', kind: 'individual', resident: true, length: 'normal' },
    { id: 'missing-optional', title: 'Missing optional values', language: 'ru', kind: 'individual', resident: true, length: 'normal', missingOptional: true },
    { id: 'maximum-checkboxes', title: 'Maximum checkbox selections', language: 'ru', kind: 'individual', resident: true, length: 'normal', maximumChecks: true },
    { id: 'minimum-required', title: 'Minimum required values only', language: 'ru', kind: 'individual', resident: true, length: 'short', minimumOnly: true }
  ];

  function clone(value) { return ns.schema.clone(value); }

  function basePayload(profile) {
    var en = profile.language === 'en';
    var mixed = profile.language === 'mixed';
    var company = profile.kind === 'company';
    var long = profile.length === 'long';
    var short = profile.length === 'short';

    var ruPerson = long
      ? 'Александров-Смирнов Максимилиан Константинович'
      : short ? 'Иванов И.И.' : 'Соколов Алексей Михайлович';
    var enPerson = long
      ? "Maximilian-Alexander O'Connor-Smith-Jones"
      : "Patrick O'Connor-Smith";
    var ruCompany = long
      ? 'Акционерное общество «Международные инвестиционные технологии и инфраструктурные решения»'
      : 'АО «Тестовые инвестиции»';
    var enCompany = long
      ? 'International Securities Infrastructure and Investment Technologies Holdings Limited'
      : 'North Star Investments Ltd.';
    var display = company ? (en ? enCompany : ruCompany) : (en ? enPerson : ruPerson);
    if (mixed) display = "Александр O'Connor-Смирнов";

    var ruAddress = long
      ? '125009, Российская Федерация, город Москва, внутригородская территория муниципальный округ Пресненский, улица Большая Никитская, дом 128, корпус 4, строение 7, квартира 385'
      : '125009, Россия, г. Москва, ул. Тверская, д. 14, кв. 38';
    var enAddress = long
      ? 'Apartment 148, Building 27, Saint Christopher International Business Park, King George the Fifth Avenue, London, United Kingdom, SW1A 2AA'
      : '27 King Street, London, SW1A 2AA, United Kingdom';
    var authority = en
      ? (long ? 'Department of Immigration and Citizenship Services of the United Kingdom Overseas Territories Administration' : 'United Kingdom Passport Office')
      : (long ? 'Отделение по вопросам миграции Управления Министерства внутренних дел Российской Федерации по Центральному административному округу города Москвы' : 'ОВМ МВД России по г. Москве');

    var subject = {
      id: 'synthetic-' + profile.id,
      kind: company ? 'company' : 'individual',
      displayName: display,
      shortName: display,
      fullLegalName: display,
      englishName: enCompany,
      inn: company ? '7701234567' : '772201234567',
      kpp: '770101001',
      ogrn: '1217700011256',
      snils: '123-456-789 01',
      code: 'INV-TEST-2026-00000017',
      email: long ? 'compliance.notifications.international.department@example.test' : 'client@example.test',
      phone: en ? '+44 20 7946 0958' : '+7 (903) 215-44-89',
      citizenship: profile.resident ? 'Россия' : 'United Kingdom',
      birthDate: '1988-03-15',
      birthPlace: en ? 'London, United Kingdom' : 'г. Москва',
      registrationAddress: en ? enAddress : ruAddress,
      postalAddress: en ? enAddress : ruAddress,
      legalAddress: en ? enAddress : ruAddress,
      registrationDate: '2021-01-18',
      registrationAuthority: authority,
      website: 'https://example.test',
      qualificationStatus: 'Неквалифицированный инвестор'
    };

    var fields = {
      clientFullName: display,
      'client-full-name': display,
      representativeFullName: en ? "Anna-Marie O'Neil" : 'Петрова Анна Сергеевна',
      representativeRole: company ? (en ? 'Chief Executive Officer' : 'Генеральный директор') : '',
      representativeAuthority: company ? (en ? 'Articles of Association' : 'Устав общества') : '',
      passportSeries: en ? 'AB' : '4510',
      passportNumber: 'AB-7789',
      passportIssuedBy: authority,
      passportIssueDate: '2008-04-20',
      passportDeptCode: profile.resident ? '770-001' : '',
      registrationAddress: en ? enAddress : ruAddress,
      // Canonical `umi.address.registration` falls back to this legacy payload
      // key when a synthetic fixture does not supply individual UMI address
      // components.  The focused qualification-notice QA supplies components
      // as well and verifies that they are formatted exactly once.
      'client-registration-address': en ? enAddress : ruAddress,
      postalAddress: en ? enAddress : ruAddress,
      documentDateRu: '2026-07-29',
      'extra-contract-number': long ? 'BR-2026/00444-INTERNATIONAL-00000000000000017' : 'BR-2026/00444',
      'extra-contract-date': '29.07.2026',
      'extra-account-portfolio': long ? '30601-000-4401-INTERNATIONAL-CLIENT-PORTFOLIO-00017' : '30601-000-4401',
      'extra-stock-portfolio': 'STOCK-00000017',
      'extra-derivatives-portfolio': 'DERIVATIVES-00000017',
      'extra-currency-portfolio': 'CURRENCY-00000017'
    };

    return { subject: subject, fields: fields, extraValues: {}, checks: {} };
  }

  // Synthesise a value for a source path the profile does not carry explicitly.
  //
  // The point of the long profiles is to find real layout defects, so a value
  // must stay plausible for the slot it lands in: a "long" ОКПО is still eight
  // digits and a "long" expiry is still a date. Feeding a 75-character sentence
  // into a code cell only manufactures overflow that no manager will ever hit
  // and hides the fields that genuinely need more room.
  function defaultValue(path, profile, field) {
    var key = path.split('.').slice(1).join('.');
    var long = profile.length === 'long';
    var short = profile.length === 'short';
    var en = profile.language === 'en';

    if (path.indexOf('umi.') === 0) {
      var info = ns.sourceCatalog.infoFor(path);
      if (!info.sourceType && key.indexOf('.') === -1) {
        // id_v_lk is numeric for individuals and text for companies.
        var scope = global.CRMDocumentEngine.umiAdapter.structureForSubject(profile.kind);
        if (scope) info = ns.sourceCatalog.infoFor('umi.' + scope + '.' + key);
      }
      if (info.sourceType === 'Кнопка-флажок') return !!profile.maximumChecks;
      if (info.sourceType === 'Число') return 17;
      if (/\.birthday$/.test(path)) return '1988-03-15';
      if (info.sourceType === 'Дата') return '2026-07-29';
      if (/bo_num|nomer_dogovora/.test(key)) return long ? 'TEST-2026/0000000017' : 'TEST-17';
    }

    // ── Fixed-shape values: never lengthened ────────────────────────────────
    if (path === 'extra.extra-residence-permit-from') return '2025-01-15';
    if (path === 'extra.extra-residence-permit-to') return '2027-01-15';
    if (/expiry|expire|validity|valid-until|deadline/i.test(key)) return '2027-12-31';
    // Keep the depository date distinct from the document/brokerage dates.
    // Otherwise a map accidentally wired to the generic date still looks right
    // in every synthetic render and the legal pair cannot be audited by eye.
    if (/(depository|depositary|depo-contract).*date|date.*(depository|depositary|depo-contract)/i.test(key)) {
      return '2026-08-02';
    }
    if (/date/i.test(key)) return '2026-07-29';
    if (/okpo/i.test(key)) return '12345678';
    if (/okved/i.test(key)) return '64.99';
    if (/okato|oktmo/i.test(key)) return '45286585000';
    if (/\bbik\b|\bbic\b/i.test(key)) return '044525225';
    if (/snils/i.test(key)) return '123-456-789 01';
    if (/kpp/i.test(key)) return '770101001';
    if (/inn|tax-?(id|identifier|number)/i.test(key)) return '772201234567';
    if (/ogrn/i.test(key)) return '1217700011256';
    if (/passport.*series|series/i.test(key)) return en ? 'AB' : '4510';
    if (/passport.*number|pass_number/i.test(key)) return en ? 'AB-7789' : '234567';
    // A passport slot that names neither the series nor the number holds both —
    // unless it names what about the passport it wants, such as who issued it.
    if (/passport|udostoverenie/i.test(key) &&
        !/issued|issuer|authority|date|code|name|kind|type|address/i.test(key)) {
      return en ? 'AB AB-7789' : '4510 234567';
    }
    if (/percent|share-?of|percentage/i.test(key)) return '100 %';
    if (/tariff/i.test(key)) return long ? 'Стандартный' : 'Базовый';
    if (/website|site|url/i.test(key)) return 'https://example.test';
    if (/policy|polis/i.test(key)) return '1234 5678 9012 3456';
    if (/lots|quantity/i.test(key)) return long ? '1 000 000' : '150';
    if (/rate|price|nkd/i.test(key)) return long ? '1 234,5678' : '98,45';
    // Fields whose printed label already says "млн руб." hold a compact
    // number of millions, not a full currency amount with kopecks.
    if (/millions/i.test(key)) return long ? '9 999' : '150';
    if (/amount|capital|income|turnover|assets|sum|value|premium|strike/i.test(key)) {
      return long ? '9 999 999 999,99' : '150 000,00';
    }
    if (/period|settlement/i.test(key)) return long ? 'Т+2 (расчёты на второй рабочий день)' : 'Т+2';

    // ── Identifiers: long but still identifier-shaped ───────────────────────
    if (/registration-number|identifier/i.test(key)) {
      return long ? 'REG-GB-2026-00000000007789' : '1217700011256';
    }
    // The internal accession table prints the client code, the brokerage
    // agreement and the depository agreement in three stacked rows. The generic
    // identifier below would give all three the same string, and a reviewer
    // reading three identical values cannot tell a correct map from one that
    // bound the same source three times. Each gets its own shape.
    if (/client-code|clientcode/i.test(key)) {
      return long ? 'INV-2026-00000000017' : 'INV-1006';
    }
    // Cyrillic is wider than Latin at the same point size, so the long
    // depository number is the longest one that still fits the printed cell —
    // 107.8 pt of the 126 pt the narrower of the two internal tables allows.
    // Lengthening it further would only manufacture an overflow no registrar
    // will ever type.
    if (/depository|depositary|depo-contract/i.test(key)) {
      return long ? 'ДЕПО-2026/000417-СПБ-01' : 'ДЕПО-2026/0417';
    }
    if (/account|portfolio|contract|agreement|number|code/i.test(key)) {
      return long ? 'BR-2026/00444-INTL-00000017' : 'AB-7789';
    }

    // ── Free text: genuinely long in the long profiles ──────────────────────
    if (/email/i.test(key)) {
      return long ? 'international.client.notifications.department@example.test'
        : 'client@example.test';
    }
    if (/phone/i.test(key)) return en ? '+44 20 7946 0958' : '+7 (903) 215-44-89';
    if (/citizenship/i.test(key)) return en ? 'United Kingdom' : 'Россия';
    // «countries» and «residency» are as common in these maps as the singular.
    if (/countr(y|ies)|residenc[ey]/i.test(key)) {
      return en ? 'United Kingdom of Great Britain and Northern Ireland'
        : 'Российская Федерация';
    }
    // The issuer of a security is a company, not the authority that issued a
    // document — and this has to be tested before the issuing-authority rule,
    // which matches «issuer» too.
    if (/issuer|emitent/i.test(key)) {
      return en ? 'North Star Investments Ltd.' : 'ПАО «Газпром»';
    }
    // The document a representative acts under — «Устава», «Доверенности № …».
    // This has to be tested before the issuing-authority rule below, because a
    // key such as `client-rep-authority` matches both and only this one is
    // right: feeding it «ГУ МВД России по г. Москве» invents an overflow on a
    // slot that never holds an issuing authority.
    if (/authority-?basis|rep(resentative)?-?authority|\bbasis\b|osnovanie/i.test(key)) {
      return en
        ? (long ? 'the Articles of Association' : 'the Articles of Association')
        : (long ? 'Устава общества' : 'Устава');
    }
    if (/authority|issued|issuer/i.test(key)) {
      return en
        ? (long ? 'Department of Immigration and Citizenship Services of the United Kingdom' : 'United Kingdom Passport Office')
        : (long ? 'Отделение по вопросам миграции ОМВД России по Пресненскому району города Москвы' : 'ГУ МВД России по г. Москве');
    }
    if (/counterparty|broker|bank-name/i.test(key)) {
      return en ? 'North Star Investments Ltd.' : 'АО «Инвестиционный Банк»';
    }
    if (/kind|type/i.test(key)) return en ? 'Purchase' : 'Покупка';
    // A position is a job title. It matches the personal-name rule below, which
    // would otherwise put a double surname in a «должность» slot.
    if (/position|dolzhnost|job-?title/i.test(key)) {
      return en
        ? (long ? 'Chief Executive Officer' : 'Director')
        : (long ? 'Генеральный директор' : 'Директор');
    }
    // A city is a city and an authority basis is a document name — the long
    // profiles must stretch them realistically, not replace them with prose.
    if (/\bcity\b|город/i.test(key)) {
      return en ? 'London' : (long ? 'Санкт-Петербург' : 'Москва');
    }
    if (/authority-?basis|basis|osnovanie/i.test(key)) {
      return en ? 'the Articles of Association' : (long ? 'Устава общества' : 'Устава');
    }
    // A place of birth is a settlement and a country, never a street address —
    // and `birth-place` matches the address rule below, which is how a 65 pt
    // street address ended up in a place-of-birth cell.
    if (/birth-?place|place-?of-?birth|mesto-?rozhdeniya/i.test(key)) {
      return en
        ? (long ? 'Kingston upon Thames, United Kingdom' : 'London, United Kingdom')
        : (long ? 'город Санкт-Петербург, Российская Федерация' : 'г. Москва');
    }
    if (/address|place/i.test(key)) return en
      ? '27 King George the Fifth Avenue, London, United Kingdom, SW1A 2AA'
      : '125009, Россия, г. Москва, ул. Тверская, д. 14, кв. 38';
    if (/name|fio|client|representative|director|position/i.test(key)) return en
      ? (long ? "Maximilian-Alexander O'Connor-Smith-Jones" : "Patrick O'Connor-Smith")
      : (long ? 'Александров-Смирнов Максим Константинович' : (short ? 'Иванов И.И.' : 'Соколов Алексей Михайлович'));
    if (field && field.equals != null) return Array.isArray(field.equals) ? field.equals[0] : field.equals;
    return long
      ? (en ? 'Synthetic long English test value for document layout validation' : 'Синтетическое длинное тестовое значение для проверки размещения в документе')
      : (en ? 'Synthetic test value' : 'Тестовое значение');
  }

  // Use exactly the same slots as the production adapter. Composed
  // addresses come from components or the existing formatted CRM values.
  function payloadSlot(payload, path) {
    var dot = path.indexOf('.');
    if (dot === -1) return;
    var namespace = path.slice(0, dot);
    var key = path.slice(dot + 1);
    var target = namespace === 'subject' ? payload.subject :
      namespace === 'field' ? payload.fields :
      namespace === 'extra' ? payload.extraValues :
      namespace === 'check' ? payload.checks : null;
    if (namespace === 'umi') {
      var info = ns.sourceCatalog.infoFor(path);
      if (!info.known || (key.indexOf('.') !== -1 && !info.structure)) return;
      var root = payload.umi || (payload.umi = {});
      var structure = info.structure;
      if (structure) key = key.slice(key.indexOf('.') + 1);
      else structure = global.CRMDocumentEngine.umiAdapter.structureForSubject(payload.subject && payload.subject.kind);
      target = structure ? (root[structure] || (root[structure] = {})) : root;
    }
    if (target && typeof target === 'object' && key !== '__proto__') return { target: target, key: key };
  }

  function assignPath(payload, path, value, overwrite) {
    var slot = payloadSlot(payload, path);
    if (slot && (overwrite || !Object.prototype.hasOwnProperty.call(slot.target, slot.key))) {
      slot.target[slot.key] = value;
    }
  }

  function ensureProjectSources(payload, profile, project) {
    (project.fields || []).forEach(function (field) {
      if (field.source) {
        var value = field.source.indexOf('check.') === 0
          ? !!profile.maximumChecks
          : defaultValue(field.source, profile, field);
        assignPath(payload, field.source, value);
      }
      if (field.showWhen && field.showWhen.source) {
        var expected = Object.prototype.hasOwnProperty.call(field.showWhen, 'equals')
          ? (Array.isArray(field.showWhen.equals) ? field.showWhen.equals[0] : field.showWhen.equals)
          : true;
        assignPath(payload, field.showWhen.source, expected);
      }
    });
    ['fields', 'companyFields'].forEach(function (group) {
      (((project.wizard || {})[group]) || []).forEach(function (control) {
        assignPath(payload, 'extra.' + control.key, control.default != null
          ? control.default
          : defaultValue('extra.' + control.key, profile, control));
      });
    });
    (((project.wizard || {}).checkFields) || []).forEach(function (control) {
      assignPath(payload, 'check.' + control.key, !!profile.maximumChecks || !!control.default);
    });
    if (profile.missingOptional || profile.minimumOnly) {
      (project.fields || []).forEach(function (field) {
        if (!field.source || (profile.minimumOnly ? field.required : !field.optional)) return;
        var slot = payloadSlot(payload, field.source);
        if (slot) delete slot.target[slot.key];
      });
    }
    return payload;
  }

  function applyOverrides(payload, overrides) {
    Object.keys(overrides || {}).forEach(function (path) { assignPath(payload, path, overrides[path], true); });
    return payload;
  }

  Fixtures.profiles = PROFILES;
  Fixtures.profile = function (id) { return PROFILES.find(function (item) { return item.id === id; }) || PROFILES[1]; };
  Fixtures.payloadFor = function (profileId, project, overrides) {
    var profile = Fixtures.profile(profileId);
    var payload = ensureProjectSources(basePayload(profile), profile, project);
    var id = project.templateId || project.id;
    if (global.CRMOrderForms && global.CRMOrderForms.kinds[id]) {
      var s = payload.subject;
      s.umi = {bo_num:payload.fields['extra-contract-number'], datesign:'2026-07-29'};
      var raw;
      if (id === 'order-trade') {
        raw = {'extra-trade-kind':'buy','extra-order-market':'stock','extra-order-kind':'limit',
          'extra-order-validity-mode':'cancelled','extra-settlement-period':'T+1','extra-security-asset-id':'A-100001',
          'extra-security-quantity':'10','extra-security-price':'272.50','extra-repo-ccp':'no'};
      } else if (id === 'order-venue-transfer') {
        raw = {'extra-move-from':'stock','extra-move-to':'spb-stock','extra-move-currency':'RUB',
          'extra-move-amount':profile.length === 'long' ? '99999999.99' : '1000.50'};
      } else {
        s.bankRequisites = [{id:'fixture-rub',currency:'RUB',recipient:s.displayName,bankName:'Демонстрационный банк',
          bic:'044500001',account:'40702810000000000001',correspondentAccount:'30101810000000000001'}];
        raw = {selectedRequisiteId:'fixture-rub','extra-payout-from':'stock','extra-payout-currency':'RUB',
          'extra-payout-amount-mode':'amount','extra-payout-amount':'1000.50'};
      }
      var order = global.CRMOrderForms.prepare(id,s,raw);
      if (order.errors.length) throw new Error(order.errors[0].message);
      payload.orderInput = order.input;
      payload.extraValues = order.extraValues;
      payload.checks = order.checkValues;
    }
    return applyOverrides(payload, overrides || {});
  };
  Fixtures.assignPath = assignPath;
  Fixtures.defaultValue = defaultValue;
  Fixtures.exportData = function (project) {
    return {
      schemaVersion: 1,
      templateId: project.templateId,
      synthetic: true,
      profiles: PROFILES.map(function (profile) {
        return { id: profile.id, title: profile.title, payload: Fixtures.payloadFor(profile.id, project) };
      })
    };
  };
  Fixtures.importData = function (data) {
    if (!data || data.schemaVersion !== 1 || !Array.isArray(data.profiles) || data.synthetic !== true) {
      throw new Error('Некорректный файл синтетических тестовых данных.');
    }
    return clone(data);
  };
  ns.fixtures = Fixtures;
}(typeof window !== 'undefined' ? window : this));
