const jwt = require('jsonwebtoken');
const env = require('../config/env');

function signToken(user) {
  return jwt.sign({ sub: user._id.toString(), role: user.role }, env.jwtSecret, {
    expiresIn: env.jwtExpiresIn,
  });
}

function verifyJwt(token) {
  return jwt.verify(token, env.jwtSecret);
}

module.exports = { signToken, verifyJwt };
