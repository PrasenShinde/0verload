const { Schema, model } = require('mongoose');

const organisationSchema = new Schema(
  {
    name: { type: String, required: true, unique: true, trim: true },
    slug: { type: String, required: true, unique: true, lowercase: true, trim: true },
    order: { type: Number, default: 0 },
    // Brand colour as an HSL triplet ("222 88% 55%"); `foreground` is the text colour on top of it
    // and `ink` a darker shade that stays readable as text on light backgrounds.
    theme: {
      primary: { type: String, trim: true },
      foreground: { type: String, trim: true },
      ink: { type: String, trim: true },
    },
  },
  { timestamps: true }
);

organisationSchema.set('toJSON', {
  versionKey: false,
});

module.exports = model('Organisation', organisationSchema);
