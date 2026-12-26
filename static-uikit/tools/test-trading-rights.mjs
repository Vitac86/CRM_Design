// Run from the repository root with node static-uikit/tools/test-trading-rights.mjs
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';

const read = path => readFileSync(new URL(path, import.meta.url), 'utf8');
const window = {};
runInNewContext(read('../assets/js/pages/trading-rights-model.js'), { window });
const registry = read('../pages/trading.html');
const profiles = Array.from(
  registry.matchAll(/<tr\b[^>]*data-entity="trading-profile"[^>]*>([\s\S]*?)<\/tr>/g),
  ([, body]) => Array.from(body.matchAll(/<td\b[^>]*>([\s\S]*?)<\/td>/g),
    ([, cell]) => cell.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim())
);

function fixture() {
  const model = window.CRMTradingRights.create(profiles);
  const get = uid => model.rows.find(row => row.uid === uid);
  return { ...model, get };
}

test('Bulk review counts every terminal and a second run is a no-op', () => {
  const { rows, matches, plan, apply } = fixture();
  assert.equal(profiles.length, 65);
  assert.equal(rows.length, 67);
  assert.equal(new Set(rows.map(r => r.uid)).size, rows.length);
  const count = name => rows.filter(r => matches(r, name)).length;
  assert.equal(count('locked'), 2);
  assert.equal(count('review'), 21);
  assert.equal(count('multi'), 2);
  assert.equal(count('change'), 6);
  const plans = rows.map(r => [r, plan(r)]);
  assert.equal(plans.filter(([r, p]) => apply(r, p)).length, 6);
  assert.equal(count('change'), 0);
  assert.equal(count('review'), 21);
  assert.ok(rows.every(r => r.actualUP === '59 · UP_FAKE'));
  for (const [r, p] of plans) assert.equal(apply(r, p), false);
});

test('One authority revoked across three UIDs keeps another valid contract intact', () => {
  const { get, linked, plan, apply } = fixture();
  const grant = get('QD-1011').base;
  grant.reason = 'revoked';
  const group = linked(grant);
  assert.equal(group.length, 3);
  for (const r of group) {
    const p = plan(r);
    assert.equal(p.expired[0].code, 'INV-1011');
    assert.equal(p.lock, r.uid !== 'QM-1011');
    if (p.lock) assert.equal(p.ops[0][0], 'Доступ');
    assert.equal(apply(r, p), true);
    assert.equal(plan(r).ops.length, 0);
    assert.equal(r.locked, r.uid !== 'QM-1011');
    assert.deepEqual([...r.actualCodes], r.locked ? [] : ['ADD-1011']);
    assert.equal(r.actualUP, '59 · UP_FAKE');
  }
  assert.equal(get('QM-1011').actualTerm, '31.12.2027');
  assert.equal(get('5006').actualRoles, '57, 58, 60');
});

test('Authority dates are inclusive and a shared UID deadline is preserved', () => {
  const { get, linked, soon, plan, apply } = fixture();
  const desktop = get('QD-1011');
  const mobile = get('QM-1011');
  desktop.base.term = '26.12.2026';
  assert.equal(soon(desktop), true);
  assert.equal(plan(desktop).lock, false);
  desktop.base.term = '30.09.2027';
  assert.equal(linked(desktop.base).filter(r => apply(r, plan(r))).length, 2);
  assert.equal(desktop.actualTerm, '30.09.2027');
  assert.equal(mobile.actualTerm, '31.12.2027');
  desktop.base.term = '25.12.2026';
  assert.equal(plan(desktop).lock, true);
  assert.equal(plan(mobile).lock, false);
});

test('An expired additional code is removed while the primary remains', () => {
  const { get, plan, apply } = fixture();
  const row = get('5032');
  assert.equal(plan(row).expired[0].code, 'DEMO-07');
  assert.equal(apply(row, plan(row)), true);
  assert.deepEqual([...row.actualCodes], ['INV-1032']);
  assert.equal(row.locked, false);
});

test('Individual access is renewed for one year at the 14-day threshold', () => {
  const { get, plan, apply } = fixture();
  const row = get('5071');
  assert.equal(plan(row).end, '27.12.2027');
  row.actualTerm = '10.01.2027';
  assert.equal(plan(row).ops.length, 0);
  row.actualTerm = '09.01.2027';
  assert.equal(apply(row, plan(row)), true);
  assert.equal(row.actualTerm, '09.01.2028');
  row.base.reason = 'closed';
  assert.equal(plan(row).lock, true);
});

test('A stale preview, another UID, or an unexpected grant cannot overwrite rights', () => {
  const { get, plan, apply, extraGrant } = fixture();
  const row = get('5006');
  const preview = plan(row);
  assert.equal(preview.targetRoles, '57, 58');
  assert.equal(apply(get('5001'), preview), false);
  row.resident = true;
  assert.equal(apply(row, preview), false);
  row.resident = false;
  assert.equal(apply(row, preview), true);
  assert.equal(row.actualRoles, '57, 58');
  const other = get('QD-1011');
  const previous = plan(other);
  other.grants.push(extraGrant('ADD-1011', '31.12.2027'));
  other.actualCodes.push('ADD-1011');
  assert.ok(plan(other).hold.length);
  other.base.reason = 'revoked';
  assert.equal(apply(other, previous), false);
  other.actualCodes.push('UNKNOWN');
  assert.equal(plan(other).ops.length, 0);
  assert.equal(apply(other, plan(other)), false);
  other.actualCodes.pop();
  assert.deepEqual([...other.actualCodes], ['INV-1011', 'ADD-1011']);
});

test('Inconsistent status, unknown codes, unexpected roles and invalid dates require review', () => {
  const { get, plan, apply } = fixture();
  const blocked = get('5074');
  assert.equal(apply(blocked, plan(blocked)), false);
  assert.ok(blocked.locked);
  const conflict = get('5020');
  assert.ok(plan(conflict).hold.length);
  conflict.base.review = false;
  conflict.base.status = 'Действует';
  assert.equal(plan(conflict).hold.length, 0);
  for (const patch of [
    { actualRoles: '57, 999' }, { actualCodes: ['UNMAPPED'] },
    { actualUP: '59 · OTHER' }, { actualTerm: '31.02.2027' }
  ]) {
    const row = Object.assign(get('5001'), patch);
    assert.ok(plan(row).hold.length);
    assert.equal(plan(row).ops.length, 0);
    assert.equal(apply(row, plan(row)), false);
    Object.assign(row, { actualRoles: '', actualCodes: [], actualUP: '59 · UP_FAKE', actualTerm: '15.01.2027' });
  }
});

test('A shared deadline does not prevent removal of a confirmed revoked code', () => {
  const { get, availableGrant, attachGrant, editGrant, plan, apply, state } = fixture();
  const desktop = get('QD-1011');
  const mobile = get('QM-1011');
  const grant = availableGrant(desktop);
  assert.equal(grant, mobile.grants[1]);
  assert.equal(availableGrant(mobile), null);
  assert.equal(attachGrant(get('5006'), grant), false);
  assert.equal(attachGrant(desktop, grant), true);
  assert.equal(attachGrant(desktop, grant), false);
  assert.equal(desktop.actualTerm, '31.12.2026');
  assert.equal(editGrant(desktop, desktop.base, { reason: 'revoked' }), true);
  const removal = plan(desktop);
  assert.equal(removal.ops.length, 1);
  assert.equal(removal.ops[0][0], 'Коды');
  assert.match(removal.reason.join(' '), /INV-1011.*отозвана/);
  assert.ok(apply(desktop, removal));
  assert.deepEqual([...desktop.actualCodes], ['ADD-1011']);
  assert.equal(desktop.actualTerm, '31.12.2026');
  assert.equal(desktop.locked, false);
  assert.equal(state(desktop), 'review');
  assert.equal(apply(desktop, plan(desktop)), false);
  assert.deepEqual([...plan(mobile).targetCodes], ['ADD-1011']);
});

test('Closed codes can be removed from a blocked UID without restoring any other right', () => {
  const { get, plan, apply } = fixture();
  const row = get('QD-1011');
  row.locked = true;
  row.actualRoles = '';
  row.base.reason = 'closed';
  const removal = plan(row);
  assert.equal(removal.ops.length, 1);
  assert.equal(removal.ops[0][0], 'Коды');
  assert.ok(apply(row, removal));
  assert.ok(row.locked);
  assert.deepEqual([...row.actualCodes], []);
  assert.equal(row.actualRoles, '');
  assert.equal(row.actualUP, '59 · UP_FAKE');
  assert.equal(plan(row).ops.length, 0);
});

test('After revocation the profile and the remaining manual agreement are distinct', () => {
  const { get, plan, apply, editGrant, basisStatus, activeAgreements, state } = fixture();
  const row = get('QM-1011');
  assert.ok(editGrant(row, row.base, { reason: 'revoked' }));
  assert.ok(apply(row, plan(row)));
  assert.equal(basisStatus(row.base), 'Доверенность отозвана');
  assert.match(activeAgreements(row), /^ADD-1011.*BR-D\/1011.*31.12.2027/);
  assert.doesNotMatch(activeAgreements(row), /INV-1011/);
  assert.ok(editGrant(row, row.grants[1], { reason: 'active', term: '30.06.2027' }));
  assert.equal(state(row), 'review');
  assert.match(plan(row).hold.join(' '), /ADD-1011.*30.06.2027/);
  assert.equal(plan(row).ops.length, 0);
  assert.equal(row.actualTerm, '31.12.2027');
});

test('An incorrect date can be fixed before submission without reactivating revoked access', () => {
  const { get, plan, apply, editGrant, editable } = fixture();
  const row = get('QD-1011');
  const editDate = term => editGrant(row, row.base, { reason: 'active', term });
  assert.ok(editDate('25.12.2026'));
  const stale = plan(row);
  assert.ok(stale.lock);
  assert.ok(editDate('31.12.2026'));
  assert.equal(apply(row, stale), false);
  assert.equal(plan(row).ops.length, 0);
  assert.ok(editGrant(row, row.base, { reason: 'revoked' }));
  assert.equal(editable(row, row.base), false);
  assert.equal(editDate('31.12.2027'), false);
  assert.ok(apply(row, plan(row)));
  assert.ok(row.locked);
});

test('CRM edits reject invalid dates and unrelated grants, and require a separate QUIK confirmation', () => {
  const { get, plan, editGrant } = fixture();
  const desktop = get('QD-1011');
  const person = get('5006');
  assert.equal(editGrant(person, desktop.base, { reason: 'revoked' }), false);
  assert.equal(editGrant(desktop, desktop.base, { reason: 'active', term: '31.02.2027' }), false);
  assert.equal(desktop.base.term, '31.12.2026');
  assert.equal(editGrant(desktop, desktop.base, { reason: 'active', term: '30.09.2027' }), true);
  assert.equal(desktop.actualTerm, '31.12.2026');
  assert.equal(plan(get('WQ-1011')).end, '30.09.2027');
  assert.equal(editGrant(person, person.base, { reason: 'revoked' }), false);
  assert.equal(editGrant(person, person.base, { reason: 'active', resident: true }), true);
  assert.equal(plan(person).ops.length, 0);
});
