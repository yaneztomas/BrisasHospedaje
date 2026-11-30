export function notFound(req, res) {
  res.status(404).json({
    error: {
      code: 'NOT_FOUND',
      message: `No existe el recurso ${req.method} ${req.originalUrl}.`,
      requestId: req.id || null,
    },
  });
}
