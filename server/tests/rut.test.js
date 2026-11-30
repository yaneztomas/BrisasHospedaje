import assert from 'node:assert/strict';
import test from 'node:test';
import {
  computeRutVerifier,
  formatRut,
  normalizeRut,
  validateRut,
} from '../src/lib/rut.js';

test('validateRut accepts valid Chilean RUTs (numeric, 0, and K verifiers)', () => {
  const samples = [
    ['11111111', computeRutVerifier('11111111')],
    ['12345678', computeRutVerifier('12345678')],
    ['76086428', computeRutVerifier('76086428')],
    ['9876543', computeRutVerifier('9876543')],
  ];

  assert.equal(computeRutVerifier('12345678'), '5');
  assert.equal(validateRut('12.345.678-5'), true);
  assert.equal(validateRut('12345678-5'), true);
  assert.equal(validateRut('123456785'), true);

  assert.equal(computeRutVerifier('11111112'), 'K');
  assert.equal(validateRut('11.111.112-k'), true);
  assert.equal(validateRut('11111112-K'), true);

  assert.equal(computeRutVerifier('10000004'), '0');
  assert.equal(validateRut('10.000.004-0'), true);

  for (const [body, dv] of samples) {
    assert.equal(validateRut(`${body}-${dv}`), true);
  }
});

test('validateRut rejects invalid RUTs and malformed strings', () => {
  assert.equal(validateRut('12.345.678-9'), false);
  assert.equal(validateRut('11.111.112-0'), false);
  assert.equal(validateRut('00000000-0'), false);
  assert.equal(validateRut('123-4'), false);
  assert.equal(validateRut('abcdefgh-k'), false);
  assert.equal(validateRut(''), false);
});

test('formatRut and normalizeRut produce canonical Chilean representations', () => {
  assert.equal(formatRut('123456785'), '12.345.678-5');
  assert.equal(formatRut('11111112k'), '11.111.112-K');
  assert.equal(normalizeRut('12.345.678-5'), '12345678-5');
  assert.equal(normalizeRut('11.111.112-k'), '11111112-K');
});
