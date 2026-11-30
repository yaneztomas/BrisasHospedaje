import { Router } from 'express';
import { env } from '../../config/env.js';
import { asyncHandler } from '../../middleware/asyncHandler.js';
import { chatLimiter, webhookLimiter } from '../../middleware/rateLimits.js';
import { validate } from '../../middleware/validate.js';
import {
  chatSessionParamsSchema,
  createIncidentBodySchema,
  postChatMessageBodySchema,
} from './chat.schemas.js';
import {
  createIncidentTicket,
  getChatSessionHistory,
  handleChatMessage,
  processWhatsappWebhook,
} from './chat.service.js';

export function createChatRouter() {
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
    const mode = req.query['hub.mode'];
    const token = req.query['hub.verify_token'];
    const challenge = req.query['hub.challenge'];

    if (mode === 'subscribe' && token === env.WHATSAPP_VERIFY_TOKEN) {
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
    asyncHandler(async (req, res) => {
      const result = await processWhatsappWebhook(req.body);
      res.status(200).json(result);
    })
  );

  return router;
}
