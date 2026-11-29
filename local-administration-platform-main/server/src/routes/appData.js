import { Router } from 'express'
import { optionalAuth } from '../middleware/optionalAuth.js'
import { requireAuth } from '../middleware/requireAuth.js'
import { Bookmark, City, Comment, Notification, Post, Rating, User } from '../models/index.js'
import { formatComment, formatPost } from './posts.js'

const router = Router()

const formatUser = (u) => ({
  id: u._id.toString(),
  name: u.name,
  email: u.email,
  role: u.role,
  cityId: u.city?._id ? u.city._id.toString() : u.city?.toString() || '',
  cityName: u.city?.name || '',
  district: u.district || '',
  title: u.title || '',
  avatar: u.avatar || '',
  cover: u.cover || '',
  headerPhoto: u.headerPhoto || '',
  bio: u.bio || '',
})

router.get('/bootstrap', optionalAuth, async (req, res) => {
  const [cities, users, posts, ratings, comments] = await Promise.all([
    City.find().sort({ name: 1 }).lean(),
    User.find().select('-password').populate('city', 'name').lean(),
    Post.find().sort({ createdAt: -1 }).lean(),
    Rating.find().lean(),
    Comment.find().sort({ createdAt: 1 }).lean(),
  ])

  let notifications = []
  let bookmarks = []

  if (req.user) {
    const [userNotifs, userBookmarks] = await Promise.all([
      Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).lean(),
      Bookmark.find({ user: req.user._id }).lean(),
    ])

    notifications = userNotifs.map((n) => ({
      id: n._id.toString(),
      userId: n.user.toString(),
      authorId: n.author ? n.author.toString() : '',
      postId: n.post ? n.post.toString() : '',
      title: n.title,
      excerpt: n.excerpt || '',
      to: n.to || '/',
      read: Boolean(n.read),
      createdAt: n.createdAt,
    }))

    bookmarks = userBookmarks.map((b) => b.post.toString())
  }

  res.json({
    cities: cities.map((c) => ({ id: c._id.toString(), name: c.name, districts: c.districts })),
    users: users.map(formatUser),
    posts: posts.map(formatPost),
    ratings: ratings.map((r) => ({
      id: r._id.toString(),
      postId: r.post.toString(),
      userId: r.user.toString(),
      value: r.value,
    })),
    comments: comments.map(formatComment),
    notifications,
    bookmarks,
  })
})

router.patch('/comments/:id', requireAuth, async (req, res) => {
  const comment = await Comment.findById(req.params.id)
  if (!comment) return res.status(404).json({ message: 'Comment not found' })

  const isOwner = comment.user.toString() === req.user._id.toString()
  if (!isOwner && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Forbidden' })
  }

  if (req.body.body !== undefined && isOwner) comment.body = req.body.body.trim()
  if (req.body.hidden !== undefined && req.user.role === 'admin') {
    comment.hidden = Boolean(req.body.hidden)
  }

  await comment.save()
  res.json({ comment: formatComment(comment) })
})

router.delete('/comments/:id', requireAuth, async (req, res) => {
  const comment = await Comment.findById(req.params.id)
  if (!comment) return res.status(404).json({ message: 'Comment not found' })

  const isOwner = comment.user.toString() === req.user._id.toString()
  if (!isOwner && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Forbidden' })
  }

  await Comment.deleteOne({ _id: comment._id })
  res.json({ ok: true })
})

router.patch('/notifications/read', requireAuth, async (req, res) => {
  await Notification.updateMany({ user: req.user._id, read: false }, { read: true })
  res.json({ ok: true })
})

router.patch('/users/:id', requireAuth, async (req, res) => {
  const isSelf = req.params.id === req.user._id.toString()
  if (!isSelf && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Forbidden' })
  }

  const target = await User.findById(req.params.id)
  if (!target) return res.status(404).json({ message: 'User not found' })

  const allowedSelfFields = ['name', 'bio', 'title', 'avatar', 'cover', 'headerPhoto', 'district']
  for (const field of allowedSelfFields) {
    if (req.body[field] !== undefined) target[field] = req.body[field]
  }
  if (req.body.cityId !== undefined) target.city = req.body.cityId
  if (req.body.role !== undefined && req.user.role === 'admin') {
    target.role = req.body.role
  }

  await target.save()
  await target.populate('city', 'name')
  res.json({ user: formatUser(target) })
})

export default router