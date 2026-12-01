import crypto from 'node:crypto';
import { Router } from 'express';
import { env } from '../../config/env.js';
import { safeEqualText } from '../../lib/adminAuth.js';
import { safeEqualHex } from '../../lib/tokens.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { chatLimiter, webhookLimiter } from '../../middleware/rateLimits.js';
import { validate } from '../../middleware/validate.js';
import {
  chatSessionParamsSchema,
  createIncidentBodySchema,
  postChatMessageBodySchema,
  whatsappWebhookBodySchema,
} from './chat.schemas.js';
import {
  createIncidentTicket,
  getChatSessionHistory,
  handleChatMessage,
  processWhatsappWebhook,
} from './chat.service.js';

const WHATSAPP_SIGNATURE_RE = /^sha256=([0-9a-f]{64})$/i;

/**
 * Verifies Meta's X-Hub-Signature-256 HMAC-SHA256 header against the raw request payload.
 */
export function verifyWhatsAppSignature({ rawBody, signatureHeader, appSecret }) {
  if (!appSecret || typeof appSecret !== 'string') {
    return false;
  }
  if (typeof signatureHeader !== 'string') {
    return false;
  }
  const match = signatureHeader.trim().match(WHATSAPP_SIGNATURE_RE);
  if (!match) {
    return false;
  }

  const payloadBuffer = Buffer.isBuffer(rawBody)
    ? rawBody
    : Buffer.from(typeof rawBody === 'string' ? rawBody : '', 'utf8');

  const expectedHex = crypto
    .createHmac('sha256', appSecret)
    .update(payloadBuffer)
    .digest('hex');

  return safeEqualHex(expectedHex, match[1]);
}

export function createChatRouter({ config = env } = {}) {
  const router = Router();

  router.post(
    '/chat/messages',
    chatLimiter,
    validate({ body: postChatMessageBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await handleChatMessage(req.body);
      res.json(result);
    })
  );

  router.get(
    '/chat/sessions/:sessionToken',
    validate({ params: chatSessionParamsSchema }),
    asyncHandler(async (req, res) => {
      const result = await getChatSessionHistory(req.params.sessionToken);
      res.json(result);
    })
  );

  router.post(
    '/chat/incidents',
    chatLimiter,
    validate({ body: createIncidentBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await createIncidentTicket(req.body);
      res.status(201).json(result);
    })
  );

  router.get('/webhooks/whatsapp', (req, res) => {
    const mode = typeof req.query['hub.mode'] === 'string' ? req.query['hub.mode'] : '';
    const token =
      typeof req.query['hub.verify_token'] === 'string' ? req.query['hub.verify_token'] : '';
    const challenge = req.query['hub.challenge'];

    if (
      config.NODE_ENV === 'production' &&
      (!config.WHATSAPP_VERIFY_TOKEN ||
        config.WHATSAPP_VERIFY_TOKEN === 'brisas-whatsapp-verify-token')
    ) {
      return res.status(503).json({
        error: {
          code: 'WEBHOOK_NOT_CONFIGURED',
          message: 'Webhook de WhatsApp no configurado en producción.',
          requestId: req.id || null,
        },
      });
    }

    if (mode === 'subscribe' && safeEqualText(token, config.WHATSAPP_VERIFY_TOKEN || '')) {
      return res.status(200).type('text/plain').send(String(challenge ?? ''));
    }

    return res.status(403).json({
      error: {
        code: 'FORBIDDEN',
        message: 'Token de verificación de WhatsApp inválido.',
        requestId: req.id || null,
      },
    });
  });

  router.post(
    '/webhooks/whatsapp',
    webhookLimiter,
    (req, res, next) => {
      if (!config.WHATSAPP_APP_SECRET) {
        return res.status(503).json({
          error: {
            code: 'WEBHOOK_NOT_CONFIGURED',
            message: 'Webhook de WhatsApp no configurado.',
            requestId: req.id || null,
          },
        });
      }

      const rawBody =
        Buffer.isBuffer(req.rawBody)
          ? req.rawBody
          : Buffer.from(JSON.stringify(req.body || {}), 'utf8');
      const signatureHeader = req.get('x-hub-signature-256') || '';

      if (
        !verifyWhatsAppSignature({
          rawBody,
          signatureHeader,
          appSecret: config.WHATSAPP_APP_SECRET,
        })
      ) {
        return res.status(403).json({
          error: {
            code: 'INVALID_SIGNATURE',
            message: 'Firma de webhook inválida.',
            requestId: req.id || null,
          },
        });
      }

      return next();
    },
    validate({ body: whatsappWebhookBodySchema }),
    asyncHandler(async (req, res) => {
      const result = await processWhatsappWebhook(req.body);
      res.status(200).json(result);
    })
  );

  return router;
}
