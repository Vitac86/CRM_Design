// In-memory QUIK demo. The fixed date keeps the CRM fixtures reproducible.
(function () {
  'use strict';

  const TODAY = '26.12.2026';
  const rightsUP = '59 · UP_FAKE';
  const labels = {
    locked: 'Блокировка', review: 'На проверку', change: 'К обновлению',
    soon: 'До 14 дней', ok: 'Совпадает'
  };
  const list = values => values.join(', ') || 'Нет';
  const profile = r => r.corp ? 'Представитель ЮЛ' : r.resident ? 'ФЛ · резидент' : 'ФЛ · нерезидент';
  const roles = r => r.corp ? '57' : r.resident ? '57, 58, 60' : '57, 58';

  function timestamp(date) {
    if (!/^\d{2}\.\d{2}\.\d{4}$/.test(date)) return NaN;
    const [day, month, year] = date.split('.').map(Number);
    const value = Date.UTC(year, month - 1, day);
    // Date.UTC silently normalizes nonexistent dates, e.g. 31 February.
    return new Date(value).toISOString().slice(0, 10) === date.split('.').reverse().join('-') ? value : NaN;
  }
  const today = timestamp(TODAY);
  // The reference day never moves. Sorting and queue counts reuse the same dates.
  const daysByDate = new Map();
  function rem(date) {
    if (!daysByDate.has(date)) daysByDate.set(date, (timestamp(date) - today) / 86400000);
    return daysByDate.get(date);
  }

  function nextYear(date) {
    const [day, month, year] = date.split('.').map(Number);
    const last = new Date(Date.UTC(year + 1, month, 0)).getUTCDate();
    const next = new Date(Date.UTC(year + 1, month - 1, Math.min(day, last)));
    return next.toISOString().slice(0, 10).split('-').reverse().join('.');
  }

  function extraGrant(code, term) {
    return {
      code, term, contract: 'BR-D/' + code.split('-').pop(), corp: true, manual: true,
      reason: 'active', review: false, status: 'Активен'
    };
  }

  function demoRows([name, code, qual, risk, contract, agent, channel, term, status]) {
    const n = Number(code.slice(4));
    const corp = /^(АО|ПАО|ООО) /.test(name);
    const expired = rem(term) < 0;
    const review = !['Активен', 'Истёк'].includes(status) || !Number.isFinite(rem(term)) ||
      (status === 'Истёк') !== expired;
    const locked = status === 'Истёк' && expired;
    // The same authority applies to all terminals of this person on this contract.
    const base = { code, contract, corp, term, status, review, manual: false, reason: 'active' };
    const terminals = n === 1011 ? [
      ['QD-1011', 'VMS1011', 'QUIK Desktop'],
      ['QM-1011', 'VMS1011M', 'QUIK Mobile'],
      ['WQ-1011', 'VMSWEB1011', 'WebQUIK']
    ] : [[String(4000 + n), 'QUIK' + n, channel]];

    return terminals.map(([uid, login, mode]) => {
      const row = {
        uid, login, mode, name, code, n, qual, risk, contract, agent, corp, person: corp ? agent : name,
        locked, base, grants: [base], resident: n !== 1006 && n !== 1071,
        actualUP: rightsUP, actualTerm: n === 1033 ? '31.12.2027' : term
      };
      if (uid === 'QM-1011') {
        row.grants.push(extraGrant('ADD-1011', '31.12.2027'));
        row.actualTerm = '31.12.2027';
      }
      if (n === 1032) row.grants.push(extraGrant('DEMO-07', '25.12.2026'));
      row.actualCodes = locked || n === 1001 ? [] : row.grants.map(g => g.code);
      row.actualRoles = locked || n === 1001 ? '' : n === 1006 ? '57, 58, 60' : roles(row);
      return row;
    });
  }

  function invalid(grant) {
    if (grant.review) return '';
    if (grant.reason === 'closed') return 'Договор закрыт';
    if (grant.reason === 'revoked') return 'Доверенность отозвана';
    return grant.corp && rem(grant.term) < 0 ? 'Срок истёк' : '';
  }

  const active = g => !g.review && !invalid(g) && Number.isFinite(rem(g.term));
  const extra = r => r.grants.filter(g => g.manual && r.actualCodes.includes(g.code));
  // A mistyped expiry can be corrected while the code is still assigned.
  // Restoring access after removal or revocation is a separate workflow.
  const editable = (row, g) => !row.locked && row.grants.includes(g) && g.reason === 'active' &&
    (!invalid(g) || row.actualCodes.includes(g.code));
  const basisStatus = g => g.review ? 'На проверку' : invalid(g) || 'Действует';
  const activeAgreements = row => row.grants.filter(active).map(g =>
    g.code + ' · ' + g.contract + (g.corp ? ' до ' + g.term : '')).join(', ') || 'Нет';

  function plan(row) {
    const known = new Set(row.grants.map(g => g.code));
    const unknown = row.actualCodes.filter(code => !known.has(code));
    const valid = row.grants.filter(active);
    const multi = row.actualCodes.length > 1 || valid.length > 1 || valid.some(g => g.manual);
    const result = {
      uid: row.uid, multi, hold: [], ops: [], reason: [], expired: [],
      targetCodes: row.actualCodes.slice(), targetRoles: row.actualRoles,
      lock: row.locked, end: row.actualTerm
    };
    const { hold, reason, ops } = result;
    for (const g of row.grants) {
      if (g.review || !Number.isFinite(rem(g.term))) {
        hold.push('Статус «' + g.status + '» и дата ' + g.term + ' требуют сверки с источником.');
      }
    }
    if (!Number.isFinite(rem(row.actualTerm))) hold.push('Уточните срок доступа в QUIK.');
    if (unknown.length) hold.push('Не определён договор для кода ' + list(unknown) + '.');
    if (row.actualRoles && row.actualRoles.split(', ').some(id => !['57', '58', '60'].includes(id))) {
      hold.push('Есть роли вне шаблона. Проверьте назначение вручную.');
    }
    if (row.actualUP !== rightsUP) hold.push('Уточните назначение кода для класса UP.');
    const expired = row.grants.filter(g => invalid(g) && row.actualCodes.includes(g.code));
    function skip() {
      // The operator must still see a revoked grant if a different issue prevents the update.
      for (const g of expired) {
        hold.push(g.code + ' — ' + invalid(g).toLowerCase() + '. Код остаётся в QUIK. Требуется ручная проверка снятия.');
      }
      return result;
    }
    if (hold.length) return skip();

    // An extra contract is linked manually. Its expiry does not authorize
    // extending the whole UID or restoring another manual assignment.
    if (valid.some(g => g.manual && !row.actualCodes.includes(g.code))) {
      hold.push('Проверьте ручное назначение кода договора.');
    }
    if (multi && valid.length && row.actualRoles !== roles(row)) {
      hold.push('Проверьте роли по каждому коду отдельно.');
    }
    if (hold.length) return skip();

    // An unresolved common deadline must not keep a confirmed revoked code alive.
    // The only permitted change in that case (or on a blocked UID) is removal.
    let termReview = '';
    if (multi && valid.some(g => g.corp && rem(g.term) > rem(row.actualTerm))) {
      termReview = 'Общий срок UID закончится раньше полномочий по одному из договоров. Проверьте его отдельно.';
    } else if (valid.length === 1 && valid[0].manual && valid[0].term !== row.actualTerm) {
      termReview = 'Проверьте срок UID. Доверенность по коду ' + valid[0].code + ' действует до ' + valid[0].term + '.';
    }
    if (termReview && !expired.length) {
      hold.push(termReview);
      return result;
    }
    if (row.locked && !expired.length) return result;
    const removeOnly = row.locked || !!termReview;
    result.expired = expired.map(g => ({ ...g }));
    const remaining = row.actualCodes.filter(code => !expired.some(g => g.code === code));
    if (!removeOnly) {
      for (const grant of valid) {
        if (!remaining.includes(grant.code)) remaining.push(grant.code);
      }
    }
    result.targetCodes = remaining;
    if (!row.locked && !remaining.length && row.grants.some(invalid)) {
      result.lock = true;
      reason.push('Сначала заблокировать UID. Только после подтверждения снять оставшиеся коды.');
      ops.push(['Доступ', 'Открыт', 'Блокировка']);
    }
    if (expired.length) {
      reason.push(expired.map(g => g.code + ' — ' + invalid(g).toLowerCase()).join('. ') + '.' +
        (remaining.length ? ' Сохранить ' + list(remaining) + '.' : ''));
    }
    if (termReview) reason.push('Срок UID сохранится. ' + termReview);
    if (row.locked) reason.push('Блокировка сохраняется.');
    if (!removeOnly && valid.length === 1 && !valid[0].manual) {
      const grant = valid[0];
      result.targetRoles = roles(row);
      if (grant.corp) result.end = grant.term;
      else if (rem(row.actualTerm) <= 14) result.end = nextYear(rem(row.actualTerm) < 0 ? TODAY : row.actualTerm);
    }
    if (result.targetRoles !== row.actualRoles) {
      reason.push(row.corp ? 'Добавить общие права и код договора.' :
        row.resident ? 'Добавить M2M для резидента.' : 'Снять M2M после смены резидентства.');
      ops.push(['Роли', row.actualRoles || 'Нет', result.targetRoles || 'Нет']);
    }
    if (list(remaining) !== list(row.actualCodes)) ops.push(['Коды', list(row.actualCodes), list(remaining)]);
    if (result.end !== row.actualTerm) {
      const action = rem(result.end) > rem(row.actualTerm) ? 'Продлить' : 'Сократить';
      reason.push(row.corp ? action + ' срок до ' + result.end + '.' : 'Продлить доступ ФЛ на год до ' + result.end + '.');
      ops.push(['Срок', row.actualTerm, result.end]);
    }
    return result;
  }

  function deadlines(r) {
    if (r.locked) return [];
    const dates = [{ key: 'QUIK', date: r.actualTerm }];
    for (const g of r.grants) {
      if (g.corp && !invalid(g)) dates.push({ key: g.code, date: g.term });
    }
    return dates.sort((a, b) => rem(a.date) - rem(b.date));
  }
  const soon = r => deadlines(r).some(t => rem(t.date) >= 0 && rem(t.date) <= 14);
  const firstDate = r => deadlines(r)[0]?.date || r.actualTerm;
  const byDate = (a, b) => rem(firstDate(a)) - rem(firstDate(b));

  function state(r) {
    const p = plan(r);
    if (p.hold.length) return 'review';
    if (p.ops.length) return 'change';
    return r.locked ? 'locked' : soon(r) ? 'soon' : 'ok';
  }
  function matches(r, category) {
    if (category === 'all') return true;
    if (category === 'multi') return r.actualCodes.length > 1;
    if (category === 'locked') return r.locked;
    if (category === 'soon') return soon(r);
    return state(r) === category;
  }
  function rank(r) {
    const p = plan(r);
    if (p.expired.length) return 0;
    if (p.ops.length) return 1;
    if (soon(r)) return 2;
    if (p.hold.length) return 3;
    return r.locked ? 5 : 4;
  }

  function create(profiles) {
    const rows = profiles.flatMap(demoRows);
    const linked = grant => rows.filter(r => r.grants.includes(grant));

    // The demo offers one extra agreement for the same representative.
    function availableGrant(row) {
      if (!rows.includes(row) || !row.corp || row.locked) return null;
      const p = plan(row);
      if (p.hold.length || p.ops.length) return null;
      const code = 'ADD-' + row.n;
      if (row.grants.some(g => g.code === code) || row.actualCodes.includes(code)) return null;
      const known = rows.filter(r => r.person === row.person).flatMap(r => r.grants).find(g => g.code === code);
      if (known && !active(known)) return null;
      return known || extraGrant(code, '31.12.2028');
    }

    function attachGrant(row, expected) {
      const grant = availableGrant(row);
      if (!grant || !expected || grant.code !== expected.code || grant.term !== expected.term) return false;
      row.grants.push(grant);
      row.actualCodes.push(grant.code);
      return true;
    }

    function editGrant(row, grant, { reason, term, resident }) {
      if (!rows.includes(row) || !editable(row, grant)) return false;
      if (!['active', 'closed', 'revoked'].includes(reason) || (!grant.corp && reason === 'revoked')) return false;
      if (reason === 'active') {
        if (grant.corp) {
          if (!Number.isFinite(rem(term))) return false;
          grant.term = term;
        } else {
          if (typeof resident !== 'boolean') return false;
          linked(grant).forEach(user => { user.resident = resident; });
        }
      }
      grant.review = false;
      grant.reason = reason;
      grant.status = invalid(grant) || 'Активен';
      return true;
    }

    // Called only after explicit UI confirmation. Recheck the whole preview
    // against the current CRM and QUIK fixtures before changing this UID.
    function apply(row, preview) {
      if (!preview || !rows.includes(row) || row.uid !== preview.uid) return false;
      const current = plan(row);
      if (current.hold.length || !current.ops.length || JSON.stringify(preview) !== JSON.stringify(current)) {
        return false;
      }
      row.locked = current.lock;
      row.actualCodes = current.targetCodes;
      row.actualRoles = current.targetRoles;
      row.actualTerm = current.end;
      return true;
    }
    return {
      rows, plan, apply, linked, availableGrant, attachGrant, editGrant,
      invalid, active, editable, basisStatus, activeAgreements, roles, profile, extraGrant, deadlines, soon, firstDate,
      rem, byDate, rank, state, matches, labels, rightsUP, TODAY, list, extra
    };
  }

  window.CRMTradingRights = { create };
}());
