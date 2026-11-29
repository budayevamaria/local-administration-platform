import jwt from 'jsonwebtoken'
import { User } from '../models/index.js'

export async function optionalAuth(req, _res, next) {
  const header = req.headers.authorization || ''
  const [scheme, token] = header.split(' ')

  if (scheme === 'Bearer' && token) {
    try {
      const payload = jwt.verify(token, process.env.JWT_SECRET)
      const user = await User.findById(payload.userId)
      if (user) req.user = user
    } catch {
    }
  }
  next()
}