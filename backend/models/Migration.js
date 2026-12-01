const { Schema, model } = require('mongoose');

/** Records which data migrations (utils/migrations.js) have already run on this database. */
const migrationSchema = new Schema(
  {
    key: { type: String, required: true, unique: true },
    ranAt: { type: Date, default: Date.now },
    result: { type: Schema.Types.Mixed, default: null },
  },
  { versionKey: false }
);

module.exports = model('Migration', migrationSchema);
