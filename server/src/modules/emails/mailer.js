import nodemailer from 'nodemailer';
import { env } from '../../config/env.js';

let cachedTransporter = null;

export function createMailer(config = env) {
  if (config.SMTP_MODE === 'json' || config.NODE_ENV === 'test') {
    return nodemailer.createTransport({ jsonTransport: true });
  }

  const transportOptions = {
    host: config.SMTP_HOST,
    port: config.SMTP_PORT,
    secure: Boolean(config.SMTP_SECURE),
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 10_000,
  };

  if (config.SMTP_REQUIRE_TLS) {
    transportOptions.requireTLS = true;
  }

  if (config.SMTP_SECURE || config.SMTP_REQUIRE_TLS) {
    transportOptions.tls = {
      minVersion: 'TLSv1.2',
      rejectUnauthorized:
        typeof config.SMTP_TLS_REJECT_UNAUTHORIZED === 'boolean'
          ? config.SMTP_TLS_REJECT_UNAUTHORIZED
          : true,
    };
  }

  if (config.SMTP_USER && config.SMTP_PASS) {
    transportOptions.auth = {
      user: config.SMTP_USER,
      pass: config.SMTP_PASS,
    };
  }

  return nodemailer.createTransport(transportOptions);
}

export function getMailer() {
  if (!cachedTransporter) {
    cachedTransporter = createMailer(env);
  }
  return cachedTransporter;
}
