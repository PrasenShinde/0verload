/**
 * Validates and normalises request parts with zod schemas.
 * Parsed body replaces req.body; parsed query lands on req.validatedQuery.
 */
const validate = (schemas) => (req, _res, next) => {
  try {
    if (schemas.params) schemas.params.parse(req.params);
    if (schemas.query) req.validatedQuery = schemas.query.parse(req.query);
    if (schemas.body) req.body = schemas.body.parse(req.body ?? {});
    next();
  } catch (err) {
    next(err);
  }
};

module.exports = validate;
