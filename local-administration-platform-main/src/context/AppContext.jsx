import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { api, getToken, setToken, toClientUser } from '../api'

const AppContext = createContext(null)

function average(values) {
  if (!values.length) return 0
  return values.reduce((sum, n) => sum + n, 0) / values.length
}

export function AppProvider({ children }) {
  const [users, setUsers] = useState([])
  const [posts, setPosts] = useState([])
  const [ratings, setRatings] = useState([])
  const [comments, setComments] = useState([])
  const [notifications, setNotifications] = useState([])
  const [cities, setCities] = useState([])
  const [bookmarks, setBookmarks] = useState([])
  const [currentUser, setCurrentUser] = useState(null)
  const [authReady, setAuthReady] = useState(false)
  const [search, setSearch] = useState('')

  const loadBootstrap = useCallback(async () => {
    const data = await api('/api/bootstrap')
    setCities(data.cities || [])
    setUsers(data.users || [])
    setPosts(data.posts || [])
    setRatings(data.ratings || [])
    setComments(data.comments || [])
    setNotifications(data.notifications || [])
    setBookmarks(data.bookmarks || [])
  }, [])

  useEffect(() => {
    let cancelled = false

    async function init() {
      try {
        if (getToken()) {
          try {
            const { user } = await api('/api/auth/me')
            if (!cancelled) setCurrentUser(toClientUser(user))
          } catch {
            setToken(null)
            if (!cancelled) setCurrentUser(null)
          }
        }
        await loadBootstrap()
      } finally {
        if (!cancelled) setAuthReady(true)
      }
    }

    init()
    return () => {
      cancelled = true
    }
  }, [loadBootstrap])

  async function login(email, password) {
    try {
      const data = await api('/api/auth/login', {
        method: 'POST',
        body: { email, password },
      })
      setToken(data.token)
      setCurrentUser(toClientUser(data.user))
      await loadBootstrap()
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error.message }
    }
  }

  async function register({ name, email, password, cityId, district }) {
    try {
      const data = await api('/api/auth/register', {
        method: 'POST',
        body: { name, email, password, cityId, district },
      })
      setToken(data.token)
      setCurrentUser(toClientUser(data.user))
      await loadBootstrap()
      return { ok: true }
    } catch (error) {
      return { ok: false, error: error.message }
    }
  }

  function logout() {
    setToken(null)
    setCurrentUser(null)
    setNotifications([])
    setBookmarks([])
  }

  async function ratePost(postId, value) {
    if (!currentUser || currentUser.role === 'admin') return
    const ratingValue = Number(value)
    if (!Number.isInteger(ratingValue) || ratingValue < 1 || ratingValue > 5) return

    const { rating } = await api(`/api/posts/${postId}/rate`, {
      method: 'POST',
      body: { value: ratingValue },
    })

    setRatings((prev) => {
      const exists = prev.some((r) => r.postId === postId && r.userId === currentUser.id)
      return exists
        ? prev.map((r) => (r.postId === postId && r.userId === currentUser.id ? rating : r))
        : [...prev, rating]
    })
  }

  async function addComment(postId, body) {
    if (!currentUser) return
    const { comment } = await api(`/api/posts/${postId}/comments`, {
      method: 'POST',
      body: { body },
    })
    setComments((prev) => [...prev, comment])
  }

  async function editComment(id, body) {
    const { comment } = await api(`/api/comments/${id}`, {
      method: 'PATCH',
      body: { body },
    })
    setComments((prev) => prev.map((c) => (c.id === id ? comment : c)))
  }

  async function deleteComment(id) {
    await api(`/api/comments/${id}`, { method: 'DELETE' })
    setComments((prev) => prev.filter((c) => c.id !== id))
  }

  async function toggleBookmark(postId) {
    if (!currentUser) return
    const { bookmarked } = await api(`/api/posts/${postId}/bookmark`, { method: 'POST' })
    setBookmarks((prev) =>
      bookmarked ? (prev.includes(postId) ? prev : [...prev, postId]) : prev.filter((id) => id !== postId),
    )
  }

  async function createPost({ title, body, photo, cityId, district }) {
    const { post } = await api('/api/posts', {
      method: 'POST',
      body: { title, body, photo, cityId, district },
    })
    setPosts((prev) => [post, ...prev])
    return post
  }

  async function updatePost(id, patch) {
    const { post } = await api(`/api/posts/${id}`, {
      method: 'PATCH',
      body: patch,
    })
    setPosts((prev) => prev.map((p) => (p.id === id ? post : p)))
  }

  async function deletePost(id) {
    await api(`/api/posts/${id}`, { method: 'DELETE' })
    setPosts((prev) => prev.filter((p) => p.id !== id))
    setRatings((prev) => prev.filter((r) => r.postId !== id))
    setComments((prev) => prev.filter((c) => c.postId !== id))
    setBookmarks((prev) => prev.filter((b) => b !== id))
  }

  async function markNotificationsRead() {
    if (!currentUser) return
    await api('/api/notifications/read', { method: 'PATCH' })
    setNotifications((prev) =>
      prev.map((n) => (n.userId === currentUser.id ? { ...n, read: true } : n)),
    )
  }

  async function updateUser(id, patch) {
    const { user } = await api(`/api/users/${id}`, {
      method: 'PATCH',
      body: patch,
    })
    setUsers((prev) => prev.map((u) => (u.id === id ? user : u)))
    setCurrentUser((prev) => (prev?.id === id ? user : prev))
  }

  async function addCity(name) {
    const { city } = await api('/api/cities', {
      method: 'POST',
      body: { name },
    })
    setCities((prev) => [...prev, city])
  }

  async function addDistrict(cityId, district) {
    const { city } = await api(`/api/cities/${cityId}/districts`, {
      method: 'POST',
      body: { district },
    })
    setCities((prev) => prev.map((c) => (c.id === cityId ? city : c)))
  }

  async function hidePost(id, hidden) {
    await updatePost(id, { hidden })
  }

  async function hideComment(id, hidden) {
    const { comment } = await api(`/api/comments/${id}`, {
      method: 'PATCH',
      body: { hidden },
    })
    setComments((prev) => prev.map((c) => (c.id === id ? comment : c)))
  }

  const postStats = useMemo(() => {
    const map = {}
    posts.forEach((post) => {
      const values = ratings.filter((r) => r.postId === post.id).map((r) => r.value)
      map[post.id] = {
        average: average(values),
        count: values.length,
      }
    })
    return map
  }, [posts, ratings])

  const userStats = useMemo(() => {
    const map = {}
    users.forEach((user) => {
      const authorPosts = posts.filter((post) => post.authorId === user.id)
      const postAverages = authorPosts
        .map((post) => {
          const values = ratings.filter((r) => r.postId === post.id).map((r) => Number(r.value))
          return values.length ? average(values) : null
        })
        .filter((value) => value !== null)

      map[user.id] = {
        average: average(postAverages),
        count: postAverages.length,
        posts: authorPosts.length,
      }
    })
    return map
  }, [users, posts, ratings])

  const value = {
    users,
    posts,
    ratings,
    comments,
    notifications,
    cities,
    bookmarks,
    currentUser,
    authReady,
    search,
    setSearch,
    postStats,
    userStats,
    login,
    register,
    logout,
    ratePost,
    addComment,
    editComment,
    deleteComment,
    toggleBookmark,
    createPost,
    updatePost,
    deletePost,
    markNotificationsRead,
    updateUser,
    addCity,
    addDistrict,
    hidePost,
    hideComment,
  }

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>
}

export function useApp() {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp must be used inside AppProvider')
  return ctx
}