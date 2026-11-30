import crypto from 'node:crypto';
import { safeEqualHex } from '../../lib/tokens.js';

export function signFlowParams(params, secretKey) {
  if (!params || typeof params !== 'object') {
    throw new Error('Los parámetros de Flow deben ser un objeto.');
  }
  if (!secretKey || typeof secretKey !== 'string') {
    throw new Error('Se requiere secretKey para firmar parámetros de Flow.');
  }

  const toSign = Object.keys(params)
    .filter((k) => k !== 's' && params[k] !== undefined && params[k] !== null)
    .sort()
    .map((k) => `${k}${params[k]}`)
    .join('');

  return crypto.createHmac('sha256', secretKey).update(toSign, 'utf8').digest('hex');
}

export function verifyFlowSignature(params, secretKey) {
  if (!params || typeof params.s !== 'string') {
    return false;
  }
  const expected = signFlowParams(params, secretKey);
  return safeEqualHex(expected, params.s);
}
