import { Router } from 'express'
import { requireAuth } from '../middleware/requireAuth.js'
import { requireRole } from '../middleware/requireRole.js'
import { City } from '../models/index.js'

const router = Router()

const formatCity = (city) => ({
  id: city._id.toString(),
  name: city.name,
  districts: city.districts,
})

router.get('/', async (_req, res) => {
  const cities = await City.find().sort({ name: 1 }).lean()
  res.json({ cities: cities.map(formatCity) })
})

router.post('/', requireAuth, requireRole('admin'), async (req, res) => {
  const name = req.body.name?.trim()
  if (!name) return res.status(400).json({ message: 'City name is required' })

  const exists = await City.findOne({ name })
  if (exists) return res.status(409).json({ message: 'City already exists' })

  const city = await City.create({ name, districts: [] })
  res.status(201).json({ city: formatCity(city) })
})

router.post('/:id/districts', requireAuth, requireRole('admin'), async (req, res) => {
  const district = req.body.district?.trim()
  if (!district) return res.status(400).json({ message: 'District name is required' })

  const city = await City.findById(req.params.id)
  if (!city) return res.status(404).json({ message: 'City not found' })

  if (!city.districts.includes(district)) {
    city.districts.push(district)
    await city.save()
  }

  res.json({ city: formatCity(city) })
})

export default router