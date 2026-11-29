import { Router } from 'express'
import { requireAuth } from '../middleware/requireAuth.js'
import { requireRole } from '../middleware/requireRole.js'
import { Bookmark, Comment, Notification, Post, Rating, User } from '../models/index.js'

const router = Router()

export const formatPost = (p) => ({
  id: p._id.toString(),
  authorId: p.author.toString(),
  title: p.title,
  body: p.body,
  photo: p.photo || '',
  cityId: p.city.toString(),
  district: p.district,
  hidden: Boolean(p.hidden),
  createdAt: p.createdAt,
  updatedAt: p.updatedAt,
})

export const formatComment = (c) => ({
  id: c._id.toString(),
  postId: c.post.toString(),
  userId: c.user.toString(),
  body: c.body,
  hidden: Boolean(c.hidden),
  createdAt: c.createdAt,
})

router.post('/', requireAuth, requireRole('akim', 'admin'), async (req, res) => {
  const { title, body, photo = '', cityId, district } = req.body
  if (!title?.trim() || !body?.trim() || !cityId || !district?.trim()) {
    return res.status(400).json({ message: 'Title, body, cityId, and district are required' })
  }

  const post = await Post.create({
    author: req.user._id,
    title: title.trim(),
    body: body.trim(),
    photo: photo.trim(),
    city: cityId,
    district: district.trim(),
  })

  const residents = await User.find({ city: cityId, role: 'resident' }).select('_id').lean()
  if (residents.length > 0) {
    await Notification.insertMany(
      residents.map((r) => ({
        user: r._id,
        author: req.user._id,
        post: post._id,
        title: `New post from ${req.user.name}`,
        excerpt: body.trim().slice(0, 140),
        to: `/posts/${post._id}`,
      })),
    )
  }

  res.status(201).json({ post: formatPost(post) })
})

router.patch('/:id', requireAuth, async (req, res) => {
  const post = await Post.findById(req.params.id)
  if (!post) return res.status(404).json({ message: 'Post not found' })

  const isOwner = post.author.toString() === req.user._id.toString()
  if (!isOwner && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Forbidden' })
  }

  if (req.body.title !== undefined) post.title = req.body.title.trim()
  if (req.body.body !== undefined) post.body = req.body.body.trim()
  if (req.body.photo !== undefined) post.photo = req.body.photo.trim()
  if (req.body.hidden !== undefined && req.user.role === 'admin') {
    post.hidden = Boolean(req.body.hidden)
  }

  await post.save()
  res.json({ post: formatPost(post) })
})

router.delete('/:id', requireAuth, async (req, res) => {
  const post = await Post.findById(req.params.id)
  if (!post) return res.status(404).json({ message: 'Post not found' })

  const isOwner = post.author.toString() === req.user._id.toString()
  if (!isOwner && req.user.role !== 'admin') {
    return res.status(403).json({ message: 'Forbidden' })
  }

  await Promise.all([
    Post.deleteOne({ _id: post._id }),
    Rating.deleteMany({ post: post._id }),
    Comment.deleteMany({ post: post._id }),
    Bookmark.deleteMany({ post: post._id }),
  ])

  res.json({ ok: true })
})

router.post('/:id/rate', requireAuth, async (req, res) => {
  if (req.user.role === 'admin') {
    return res.status(403).json({ message: 'Admins cannot rate posts' })
  }

  const value = Number(req.body.value)
  if (!Number.isInteger(value) || value < 1 || value > 5) {
    return res.status(400).json({ message: 'Rating must be an integer between 1 and 5' })
  }

  const post = await Post.findById(req.params.id)
  if (!post) return res.status(404).json({ message: 'Post not found' })

  const rating = await Rating.findOneAndUpdate(
    { post: post._id, user: req.user._id },
    { value },
    { new: true, upsert: true, setDefaultsOnInsert: true },
  )

  if (post.author.toString() !== req.user._id.toString()) {
    await Notification.create({
      user: post.author,
      author: req.user._id,
      post: post._id,
      title: `${req.user.name} rated your post`,
      excerpt: `Your work received a ${value}-star rating.`,
      to: `/posts/${post._id}`,
    })
  }

  res.json({
    rating: {
      id: rating._id.toString(),
      postId: rating.post.toString(),
      userId: rating.user.toString(),
      value: rating.value,
    },
  })
})

router.post('/:id/comments', requireAuth, async (req, res) => {
  const body = req.body.body?.trim()
  if (!body) return res.status(400).json({ message: 'Comment body is required' })

  const post = await Post.findById(req.params.id)
  if (!post) return res.status(404).json({ message: 'Post not found' })

  const comment = await Comment.create({
    post: post._id,
    user: req.user._id,
    body,
  })

  res.status(201).json({ comment: formatComment(comment) })
})

router.post('/:id/bookmark', requireAuth, async (req, res) => {
  const existing = await Bookmark.findOne({ user: req.user._id, post: req.params.id })
  if (existing) {
    await Bookmark.deleteOne({ _id: existing._id })
    return res.json({ bookmarked: false })
  }

  await Bookmark.create({ user: req.user._id, post: req.params.id })
  res.json({ bookmarked: true })
})

export default router
