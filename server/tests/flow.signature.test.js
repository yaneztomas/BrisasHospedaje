import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import test from 'node:test';
import { signFlowParams, verifyFlowSignature } from '../src/modules/payments/flow.signature.js';

test('signFlowParams matches known HMAC-SHA256 vector with alphabetically sorted keys', () => {
  const secretKey = 'demo-secret-key-min-16';
  const params = {
    subject: 'Reserva BQ-7K3M9P',
    amount: 122500,
    apiKey: 'demo-key',
    currency: 'CLP',
    commerceOrder: 'BQ-7K3M9P-1',
    email: 'marcela@ejemplo.com',
  };

  const expectedString =
    'amount122500apiKeydemo-keycommerceOrderBQ-7K3M9P-1currencyCLPemailmarcela@ejemplo.comsubjectReserva BQ-7K3M9P';
  const expectedHmac = crypto
    .createHmac('sha256', secretKey)
    .update(expectedString, 'utf8')
    .digest('hex');

  assert.equal(signFlowParams(params, secretKey), expectedHmac);
});

test('signFlowParams ignores s, undefined, and null and is insertion-order independent', () => {
  const secretKey = 'secret-flow-test-key';
  const paramsA = {
    z: 'last',
    a: 'first',
    s: 'old-signature-ignored',
    optionalNull: null,
    optionalUndefined: undefined,
    m: 42,
  };
  const paramsB = {
    m: 42,
    a: 'first',
    z: 'last',
  };

  const sigA = signFlowParams(paramsA, secretKey);
  const sigB = signFlowParams(paramsB, secretKey);
  assert.equal(sigA, sigB);
  assert.equal(sigA.length, 64);
});

test('verifyFlowSignature validates authentic payloads and rejects tampering', () => {
  const secretKey = 'secret-flow-test-key';
  const params = {
    apiKey: 'flow-key-123',
    token: 'tok_abc_999',
  };
  const s = signFlowParams(params, secretKey);

  assert.equal(verifyFlowSignature({ ...params, s }, secretKey), true);
  assert.equal(verifyFlowSignature({ ...params, token: 'tok_tampered', s }, secretKey), false);
  assert.equal(verifyFlowSignature({ ...params, s: '0'.repeat(64) }, secretKey), false);
  assert.equal(verifyFlowSignature(params, secretKey), false);
});
