const mongoose = require('mongoose');
const ApiError = require('./ApiError');

/**
 * Finds a record by req.params[param] *inside the current scope* (req.scope.filter), so an id
 * from another project or organisation is a 404, never a cross-scope read or write.
 */
async function findInScope(Model, req, param, label) {
  const id = req.params[param];
  if (!mongoose.isValidObjectId(id)) throw new ApiError(400, `Invalid ${label} id`);
  const doc = await Model.findOne({ _id: id, ...req.scope.filter });
  if (!doc) throw new ApiError(404, `${label[0].toUpperCase()}${label.slice(1)} not found`);
  return doc;
}

module.exports = { findInScope };
