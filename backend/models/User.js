const { Schema, model } = require('mongoose');
const bcrypt = require('bcryptjs');

const SALT_ROUNDS = 12;

const userSchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 80 },
    email: { type: String, required: true, unique: true, lowercase: true, trim: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['admin', 'user'], default: 'user' },
    organisations: [{ type: Schema.Types.ObjectId, ref: 'Organisation' }],
    // Set when the person proves they own the address (e.g. by registering through an emailed invitation link).
    emailVerifiedAt: { type: Date, default: null },
    // In-app notification preferences.
    notificationPrefs: {
      chatMentions: { type: Boolean, default: true },
      chatMessages: { type: Boolean, default: false },
    },
  },
  { timestamps: true }
);

userSchema.methods.comparePassword = function comparePassword(password) {
  return bcrypt.compare(password, this.passwordHash);
};

userSchema.statics.hashPassword = function hashPassword(password) {
  return bcrypt.hash(password, SALT_ROUNDS);
};

userSchema.set('toJSON', {
  versionKey: false,
  transform: (_doc, ret) => {
    delete ret.passwordHash;
    return ret;
  },
});

module.exports = model('User', userSchema);
