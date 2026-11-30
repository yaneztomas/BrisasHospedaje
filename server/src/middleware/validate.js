import { ZodError } from 'zod';
import { validationError } from '../lib/errors.js';

function formatZodIssues(issues, prefix) {
  return issues.map((issue) => {
    const path = issue.path.length > 0 ? issue.path.join('.') : prefix;
    return { path, message: issue.message };
  });
}

export function validate(schemas = {}) {
  return (req, _res, next) => {
    try {
      if (schemas.params) {
        const parsed = schemas.params.safeParse(req.params);
        if (!parsed.success) {
          return next(
            validationError('Parámetros de ruta inválidos.', formatZodIssues(parsed.error.issues, 'params'))
          );
        }
        req.params = parsed.data;
      }

      if (schemas.query) {
        const parsed = schemas.query.safeParse(req.query);
        if (!parsed.success) {
          return next(
            validationError('Parámetros de consulta inválidos.', formatZodIssues(parsed.error.issues, 'query'))
          );
        }
        req.query = parsed.data;
      }

      if (schemas.body) {
        const parsed = schemas.body.safeParse(req.body ?? {});
        if (!parsed.success) {
          return next(
            validationError('Los datos enviados no son válidos.', formatZodIssues(parsed.error.issues, 'body'))
          );
        }
        req.body = parsed.data;
      }

      return next();
    } catch (err) {
      if (err instanceof ZodError) {
        return next(
          validationError('Los datos enviados no son válidos.', formatZodIssues(err.issues, 'body'))
        );
      }
      return next(err);
    }
  };
}
