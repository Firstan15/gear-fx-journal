import React, { useState, useEffect } from 'react'
import { supabase } from './supabase'

export default function App() {
  // Auth
  const [user, setUser] = useState(null)
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')

  // Form
  const [pair, setPair] = useState('')
  const [direction, setDirection] = useState('Buy')
  const [entryPrice, setEntryPrice] = useState('')
  const [exitPrice, setExitPrice] = useState('')
  const [stopLoss, setStopLoss] = useState('')
  const [takeProfit, setTakeProfit] = useState('')
  const [notes, setNotes] = useState('')
  const [screenshot, setScreenshot] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  

  // Trades + UI state
  const [trades, setTrades] = useState([])
  const [message, setMessage] = useState('')
  const [loading, setLoading] = useState(false)
  const [saving, setSaving] = useState(false)
  const [deletingId, setDeletingId] = useState(null)

  // Pair modal state
  const [showPairModal, setShowPairModal] = useState(false)
  const [editingTrade, setEditingTrade] = useState(null)


  

  //editing
  {editingTrade && (
  <div
    style={{
      position: 'fixed',
      top: 20,
      right: 20,
      background: 'green',
      color: 'white',
      padding: 20,
      zIndex: 9999,
    }}
  >
    Editing: {editingTrade.pair}
  </div>
)}
  // Screenshots ZOOM
  const [selectedImage, setSelectedImage] = useState(null)

  // --- Auth: get user on mount and subscribe to auth changes ---
  useEffect(() => {
    let mounted = true

    supabase.auth.getUser().then(({ data }) => {
      if (!mounted) return
      setUser(data?.user ?? null)
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, session) => {
      setUser(session?.user ?? null)
    })

    return () => {
      mounted = false
      if (listener?.subscription) listener.subscription.unsubscribe()
    }
  }, [])

  // --- Preview for selected screenshot ---
  useEffect(() => {
    if (!screenshot) {
      setPreviewUrl(null)
      return
    }
    const url = URL.createObjectURL(screenshot)
    setPreviewUrl(url)
    return () => URL.revokeObjectURL(url)
  }, [screenshot])

  // --- Load trades when user changes ---
  useEffect(() => {
    if (user) loadTrades()
    else setTrades([])
  }, [user])

  const loadTrades = async () => {
    if (!user) return
    setLoading(true)
    try {
      const { data, error } = await supabase
        .from('trades')
        .select('id,user_id,pair,direction,entry_price,exit_price,stop_loss,take_profit,pnl,screenshot_url,notes,created_at')
        .eq('user_id', user.id)
        .order('created_at', { ascending: false })

      if (error) throw error
      setTrades(data || [])
    } catch (err) {
      setMessage(err.message || 'Failed to load trades.')
    } finally {
      setLoading(false)
    }
  }

  // --- Auth actions ---
  const signUp = async () => {
    setMessage('')
    if (!email || !password) return setMessage('Email and password required.')
    setLoading(true)
    try {
      const { error } = await supabase.auth.signUp({ email, password })
      if (error) throw error
      setMessage('Signup successful. Check your email to confirm if required.')
    } catch (err) {
      setMessage(err.message || 'Signup failed.')
    } finally {
      setLoading(false)
    }
  }

  const signIn = async () => {
    setMessage('')
    if (!email || !password) return setMessage('Email and password required.')
    setLoading(true)
    try {
      const { data, error } = await supabase.auth.signInWithPassword({ email, password })
      if (error) throw error
      setUser(data.user)
      setMessage('Login successful.')
    } catch (err) {
      setMessage(err.message || 'Login failed.')
    } finally {
      setLoading(false)
    }
  }

  const logout = async () => {
    setMessage('')
    setLoading(true)
    try {
      await supabase.auth.signOut()
      setUser(null)
      setMessage('Logged out.')
    } catch (err) {
      setMessage(err.message || 'Logout failed.')
    } finally {
      setLoading(false)
    }
  }

  // --- Save trade with validation and upload ---
  const saveTrade = async () => {
    if (!user) return setMessage('You must be logged in.')
    setMessage('')
    if (!pair.trim()) return setMessage('Please select a pair.')
    const entry = entryPrice !== '' ? parseFloat(entryPrice) : null
    const exit = exitPrice !== '' ? parseFloat(exitPrice) : null
    if (entryPrice !== '' && Number.isNaN(entry)) return setMessage('Entry must be a number.')
    if (exitPrice !== '' && Number.isNaN(exit)) return setMessage('Exit must be a number.')

    setSaving(true)
    try {
      let screenshotUrl = null
      let pnl = null

      if (entry !== null && exit !== null) {
        pnl = direction === 'Buy' ? exit - entry : entry - exit
        pnl = Number(pnl.toFixed(8))
      }

      if (screenshot) {
        const maxBytes = 5 * 1024 * 1024
        if (screenshot.size > maxBytes) throw new Error('Screenshot must be smaller than 5MB.')
        const allowed = ['image/png', 'image/jpeg', 'image/jpg', 'image/webp']
        if (!allowed.includes(screenshot.type)) throw new Error('Only PNG/JPEG/WebP images allowed.')

        const ext = screenshot.name.split('.').pop()
        const fileName = `${user.id}/${Date.now()}.${ext}`

        const { data: uploadData, error: uploadError } = await supabase.storage
          .from('trade-screenshots')
          .upload(fileName, screenshot, { cacheControl: '3600', upsert: false })

        if (uploadError) throw uploadError

        const { data: urlData, error: urlError } = supabase.storage
          .from('trade-screenshots')
          .getPublicUrl(uploadData.path)

        if (urlError) throw urlError
        screenshotUrl = urlData.publicUrl
      }

      const { error: insertError } = await supabase.from('trades').insert({
        user_id: user.id,
        pair: pair.trim(),
        direction,
        entry_price: entry,
        exit_price: exit,
        stop_loss: stopLoss || null,
        take_profit: takeProfit || null,
        pnl,
        screenshot_url: screenshotUrl,
        notes: notes || null,
      })

      if (insertError) throw insertError

      setMessage('Trade saved!')
      setPair('')
      setDirection('Buy')
      setEntryPrice('')
      setExitPrice('')
      setStopLoss('')
      setTakeProfit('')
      setNotes('')
      setScreenshot(null)
      setPreviewUrl(null)
      loadTrades()
    } catch (err) {
      setMessage(err.message || 'Failed to save trade.')
    } finally {
      setSaving(false)
    }
  }

  // --- Delete trade with confirmation ---
  const updateTrade = async () => {
    let screenshotUrl = editingTrade.screenshot_url
    const pnl =
    editingTrade.direction === 'Buy'
      ? Number(editingTrade.exit_price) -
        Number(editingTrade.entry_price)
      : Number(editingTrade.entry_price) -
        Number(editingTrade.exit_price)
  if (editingTrade.newScreenshot) {
  const file = editingTrade.newScreenshot

  const fileExt = file.name.split('.').pop()
  const fileName = `${user.id}/${Date.now()}.${fileExt}`

  const { data: uploadData, error: uploadError } =
    await supabase.storage
      .from('trade-screenshots')
      .upload(fileName, file)

  if (uploadError) {
    alert(uploadError.message)
    return
  }

  const { data } = supabase.storage
    .from('trade-screenshots')
    .getPublicUrl(uploadData.path)

  screenshotUrl = data.publicUrl
}
  const { error } = await supabase
    .from('trades')
    .update({
      pair: editingTrade.pair,
      direction: editingTrade.direction,
      entry_price: editingTrade.entry_price,
      exit_price: editingTrade.exit_price,
      stop_loss: editingTrade.stop_loss,
      take_profit: editingTrade.take_profit,
      notes: editingTrade.notes,
       pnl: pnl,

     screenshot_url: screenshotUrl,
    })
    .eq('id', editingTrade.id)

  if (error) {
    setMessage(error.message)
  } else {
    setMessage('Trade updated!')
    setEditingTrade(null)
    loadTrades()
  }
}
  const deleteTrade = async (id) => {
    if (!window.confirm('Delete this trade? This action cannot be undone.')) return
    setDeletingId(id)
    setMessage('')
    try {
      const { error } = await supabase.from('trades').delete().eq('id', id)
      if (error) throw error
      setMessage('Trade deleted.')
      loadTrades()
    } catch (err) {
      setMessage(err.message || 'Failed to delete trade.')
    } finally {
      setDeletingId(null)
    }
  }
  

  // --- Small helpers ---
  const formatNumber = (v) => {
    if (v === null || v === undefined) return '-'
    const n = Number(v)
    if (Number.isNaN(n)) return '-'
    return n % 1 === 0 ? n.toString() : n.toFixed(8).replace(/\.?0+$/, '')
  }

  // --- Pair list (8 major forex + XAU/XAG/NQ/US100) ---
  const PAIRS = [
    'EURUSD',
    'GBPUSD',
    'USDJPY',
    'USDCHF',
    'USDCAD',
    'AUDUSD',
    'NZDUSD',
    'EURGBP',
    'XAUUSD',
    'XAGUSD',
    'NQ',
    'US100'
  ]

  // handle keyboard escape to close modal
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === 'Escape') setShowPairModal(false)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  // --- UI ---
  if (!user) {
    return (

      <div style={{
        minHeight: '100vh',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        background: '#0b1220',
        color: '#e6eef6',
        padding: 20,
        boxSizing: 'border-box',
      }}>

      {editingTrade && (
  <div
    style={{
      position: 'fixed',
      top: 20,
      right: 20,
      background: 'green',
      color: 'white',
      padding: 20,
      zIndex: 9999,
      borderRadius: 8,
    }}
  >
    Editing: {editingTrade.pair}
  </div>
)}
        
        <div style={{
          width: '100%',
          maxWidth: 420,
          background: '#071022',
          padding: 28,
          borderRadius: 10,
          boxShadow: '0 8px 30px rgba(2,6,23,0.7)',
          border: '1px solid rgba(255,255,255,0.03)'
        }}>
          <h1 style={{ textAlign: 'center', margin: '0 0 18px', fontSize: 22, color: '#e6eef6' }}>Gear FX Trading Journal</h1>

          <div style={{ display: 'grid', gap: 10 }}>
            <input
              placeholder="Email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              style={{ ...inputStyleDark }}
            />
            <input
              type="password"
              placeholder="Password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              style={{ ...inputStyleDark }}
            />

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              <button onClick={signUp} disabled={loading} style={secondaryBtnDark}>
                {loading ? 'Working...' : 'Sign Up'}
              </button>
              <button onClick={signIn} disabled={loading} style={primaryBtnDark}>
                {loading ? 'Working...' : 'Login'}
              </button>
            </div>

            {message && <p style={{ color: '#fca5a5', margin: 0 }}>{message}</p>}
          </div>
        </div>
      </div>
    )
  }
// ini boi Journal page
  return (
    <div style={{ minHeight: '100vh', background: '#071022', fontFamily: 'Inter, Arial, sans-serif', color: '#e6eef6' }}>
     {editingTrade && (
  <div
    style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.7)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 9999,
    }}
  >
    <div
      style={{
        background: '#0b1220',
        padding: '25px',
        borderRadius: '12px',
        width: '500px',
        maxWidth: '90%',
      }}
    >
      <h2 style={{ color: 'white' }}>Edit Trade</h2>

      <input
        value={editingTrade.pair || ''}
        onChange={(e) =>
          setEditingTrade({
            ...editingTrade,
            pair: e.target.value,
          })
        }
        style={{
          ...inputStyleDark,
          width: '100%',
          marginBottom: '10px',
        }}
      />

      <select
        value={editingTrade.direction || 'Buy'}
        onChange={(e) =>
          setEditingTrade({
            ...editingTrade,
            direction: e.target.value,
          })
        }
        style={{
          ...inputStyleDark,
          width: '100%',
          marginBottom: '10px',
        }}
      >
        <option>Buy</option>
        <option>Sell</option>
      </select>

      <input
        value={editingTrade.entry_price || ''}
        onChange={(e) =>
          setEditingTrade({
            ...editingTrade,
            entry_price: e.target.value,
          })
        }
        placeholder="Entry Price"
        style={{
          ...inputStyleDark,
          width: '100%',
          marginBottom: '10px',
        }}
      />

      <input
        value={editingTrade.exit_price || ''}
        onChange={(e) =>
          setEditingTrade({
            ...editingTrade,
            exit_price: e.target.value,
          })
        }
        placeholder="Exit Price"
        style={{
          ...inputStyleDark,
          width: '100%',
          marginBottom: '10px',
        }}
      />
      <input
  value={editingTrade.stop_loss || ''}
  onChange={(e) =>
    setEditingTrade({
      ...editingTrade,
      stop_loss: e.target.value,
    })
  }
  placeholder="Stop Loss"
  style={{
    ...inputStyleDark,
    width: '100%',
    marginBottom: '10px',
  }}
/>

<input
  value={editingTrade.take_profit || ''}
  onChange={(e) =>
    setEditingTrade({
      ...editingTrade,
      take_profit: e.target.value,
    })
  }
  placeholder="Take Profit"
  style={{
    ...inputStyleDark,
    width: '100%',
    marginBottom: '10px',
  }}
/>

      <textarea
        value={editingTrade.notes || ''}
        onChange={(e) =>
          setEditingTrade({
            ...editingTrade,
            notes: e.target.value,
          })
        }
        placeholder="Notes"
        style={{
          ...inputStyleDark,
          width: '100%',
          minHeight: '120px',
          marginBottom: '15px',
        }}
      />


        <input
          type="file"
          accept="image/*"
          onChange={(e) =>
            setEditingTrade({
              ...editingTrade,
              newScreenshot: e.target.files?.[0] || null,
            })
           }

          style={{
          marginTop: '10px',
          color: '#fff',
          width: '100%',
           }}
        />

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
        }}
      >
        <button
          onClick={() => setEditingTrade(null)}
          style={dangerBtn}
        >
          Cancel
        </button>

        <button
          onClick={updateTrade}
          style={primaryBtnDark}
        >
          Save Changes
        </button>
      </div>
    </div>
  </div>
)}
      <div style={{ maxWidth: 1100, margin: '0 auto', padding: '24px' }}>
        {/* Top navigation / header */}
        <header style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 16,
          padding: '12px 0',
          borderBottom: '1px solid rgba(255,255,255,0.04)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              width: 44,
              height: 44,
              borderRadius: 8,
              background: '#0ea5a4',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#071022',
              fontWeight: 700,
              fontSize: 18
            }}>
              G
            </div>
            <div>
              <div style={{ fontSize: 18, fontWeight: 700, color: '#e6eef6' }}>Gear FX</div>
              <div style={{ fontSize: 12, color: '#9fb0c8' }}>Trading Journal</div>
            </div>
          </div>

          <nav style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{ fontSize: 14, color: '#9fb0c8' }}>Dashboard</div>
            <div style={{ fontSize: 14, color: '#9fb0c8' }}>Trades</div>
            <div style={{ fontSize: 14, color: '#9fb0c8' }}>Reports</div>
          </nav>

          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div style={{
              display: 'flex',
              alignItems: 'center',
              gap: 10,
              padding: '8px 12px',
              background: '#0b1724',
              borderRadius: 10,
              boxShadow: '0 1px 2px rgba(2,6,23,0.2)',
              border: '1px solid rgba(255,255,255,0.03)'
            }}>
              <div style={{
                width: 36,
                height: 36,
                borderRadius: '50%',
                background: '#0ea5a4',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#071022',
                fontWeight: 700
              }}>
                {user.email?.charAt(0).toUpperCase() ?? 'U'}
              </div>
              <div style={{ textAlign: 'left' }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#e6eef6' }}>{user.email}</div>
                <div style={{ fontSize: 12, color: '#9fb0c8' }}>Account</div>
              </div>
            </div>

            <button
              onClick={logout}
              disabled={loading}
              style={{
                padding: '8px 12px',
                borderRadius: 8,
                background: '#ef4444',
                color: '#fff',
                border: 'none',
                cursor: 'pointer'
              }}
            >
              {loading ? '...' : 'Logout'}
            </button>
          </div>
        </header>

        {/* Main content */}
        <main style={{ display: 'grid', gridTemplateColumns: '1fr 360px', gap: 20, marginTop: 20 }}>
          {/* Left column: form + trades */}
          <div>
            <section style={{
              background: '#0b1220',
              padding: 16,
              borderRadius: 10,
              boxShadow: '0 8px 30px rgba(2,6,23,0.4)',
              border: '1px solid rgba(255,255,255,0.03)'
            }}>
              <h2 style={{ margin: '0 0 12px', color: '#e6eef6' }}>New Trade</h2>

              <div style={{
                display: 'grid',
                gridTemplateColumns: '1fr 1fr',
                gap: 10,
                alignItems: 'center'
              }}>
                {/* Pair selector: button opens modal */}
                <div>
                  <label style={{ display: 'block', fontSize: 12, color: '#9fb0c8', marginBottom: 6 }}>Pair</label>
                  <button
                    onClick={() => setShowPairModal(true)}
                    style={{
                      ...inputStyleDark,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      cursor: 'pointer'
                    }}
                    aria-haspopup="dialog"
                    aria-expanded={showPairModal}
                  >
                    <span style={{ color: pair ? '#e6eef6' : '#9fb0c8' }}>{pair || 'Select pair'}</span>
                    <span style={{ color: '#9fb0c8' }}>▾</span>
                  </button>
                </div>

                <select value={direction} onChange={(e) => setDirection(e.target.value)} style={inputStyleDark}>
                  <option>Buy</option>
                  <option>Sell</option>
                </select>

                <input type="number" step="any" placeholder="Entry price" value={entryPrice} onChange={(e) => setEntryPrice(e.target.value)} style={inputStyleDark} />
                <input type="number" step="any" placeholder="Exit price" value={exitPrice} onChange={(e) => setExitPrice(e.target.value)} style={inputStyleDark} />

                <input placeholder="Stop Loss (SL)" value={stopLoss} onChange={(e) => setStopLoss(e.target.value)} style={inputStyleDark} />
                <input placeholder="Take Profit (TP)" value={takeProfit} onChange={(e) => setTakeProfit(e.target.value)} style={inputStyleDark} />

                <textarea placeholder="Notes" value={notes} onChange={(e) => setNotes(e.target.value)} style={{ ...inputStyleDark, gridColumn: '1 / -1', minHeight: 90 }} />

                {/* File + Save row: Save button aligned left */}
                <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 12 }}>
                  <input type="file" accept="image/*" onChange={(e) => setScreenshot(e.target.files?.[0] ?? null)} style={{ color: '#cbd5e1' }} />
                  {previewUrl && <img src={previewUrl} alt="preview" style={{ maxWidth: 160, borderRadius: 6 }} />}

                  {/* Save button aligned left */}
                  <div style={{ marginLeft: 0 }}>
                    <button onClick={saveTrade} disabled={saving} style={primaryBtnDark}>
                      {saving ? 'Saving...' : 'Save Trade'}
                    </button>
                  </div>

                  <div style={{ flex: 1 }} />
                </div>
              </div>

              {message && <p style={{ marginTop: 12, color: message.toLowerCase().includes('failed') || message.toLowerCase().includes('error') ? '#fca5a5' : '#86efac' }}>{message}</p>}
            </section>

            <section style={{ marginTop: 18 }}>
              <h3 style={{ marginBottom: 8, color: '#e6eef6' }}>My Trades</h3>
              {loading && <p style={{ color: '#9fb0c8' }}>Loading trades...</p>}
              {!loading && trades.length === 0 && <p style={{ color: '#9fb0c8' }}>No trades yet.</p>}

              {trades.map((trade) => {
  const pnl = Number(trade.pnl)

  return (
    <div
      key={trade.id}
      style={{
        background: '#0b1220',
        padding: 12,
        borderRadius: 10,
        border: '1px solid rgba(255,255,255,0.03)',
        marginBottom: 12,
        boxShadow: '0 6px 18px rgba(2,6,23,0.25)',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          gap: 12,
        }}
      >
        <div style={{ flex: 1 }}>
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: 12,
            }}
          >
            <div>
              <div
                style={{
                  fontWeight: 700,
                  color: '#e6eef6',
                }}
              >
                {trade.pair}
                <span
                  style={{
                    color: '#9fb0c8',
                    fontWeight: 500,
                  }}
                >
                  {' '}
                  | {trade.direction}
                </span>
              </div>

              <div
                style={{
                  fontSize: 13,
                  color: '#9fb0c8',
                  marginTop: 6,
                }}
              >
                Entry:{' '}
                <strong style={{ color: '#e6eef6' }}>
                  {formatNumber(trade.entry_price)}
                </strong>
                {' → '}
                Exit:{' '}
                <strong style={{ color: '#e6eef6' }}>
                  {formatNumber(trade.exit_price)}
                </strong>
              </div>

              <div
                style={{
                  fontSize: 13,
                  color: '#9fb0c8',
                  marginTop: 6,
                }}
              >
                SL:{' '}
                <strong style={{ color: '#e6eef6' }}>
                  {formatNumber(trade.stop_loss)}
                </strong>
                {' | '}
                TP:{' '}
                <strong style={{ color: '#e6eef6' }}>
                  {formatNumber(trade.take_profit)}
                </strong>
              </div>
            </div>

            <div
              style={{
                padding: '6px 10px',
                borderRadius: 8,
                background: pnl > 0 ? '#052e1f' : '#2b0508',
                color: pnl > 0 ? '#86efac' : '#fca5a5',
                fontWeight: 700,
                minWidth: 96,
                textAlign: 'center',
              }}
            >
              PnL: {formatNumber(trade.pnl)}
            </div>
          </div>

          {trade.notes && (
            <div
              style={{
                marginTop: 10,
                padding: 8,
                background: '#071022',
                color: '#e6eef6',
                borderRadius: 8,
              }}
            >
              📝 {trade.notes}
            </div>
          )}
        </div>

        <div style={{ width: 220, textAlign: 'right' }}>
          <div
            style={{
              fontSize: 12,
              color: '#9fb0c8',
            }}
          >
            {new Date(trade.created_at).toLocaleString()}
          </div>

          {trade.screenshot_url && (
            <div style={{ marginTop: 8 }}>
              <img
                src={trade.screenshot_url}
                alt="screenshot"
                onClick={() =>
                  setSelectedImage(trade.screenshot_url)
                }
                style={{
                  maxWidth: 220,
                  borderRadius: 8,
                  cursor: 'pointer',
                  transition: '0.2s',
                }}
              />
            </div>
          )}

          <div style={{ marginTop: 8 }}>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button
                onClick={() => setEditingTrade(trade)}
                style={{
                  padding: '6px 10px',
                  borderRadius: '8px',
                  border: 'none',
                  background: '#3b82f6',
                  color: '#fff',
                  cursor: 'pointer',
                }}
              >
                Edit
              </button>

              <button
                onClick={() => deleteTrade(trade.id)}
                disabled={deletingId === trade.id}
                style={dangerBtn}
              >
                {deletingId === trade.id
                  ? 'Deleting...'
                  : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
})}

            </section>
          </div>

          {/* Right column: dashboard / stats */}
          <aside>
            <div
  style={{
    display: 'grid',
    gap: 12,
  }}
>
  <div
    style={{
      background: 'linear-gradient(135deg,#0ea5a4,#14b8a6)',
      padding: 20,
      borderRadius: 16,
      color: '#fff',
      boxShadow: '0 10px 30px rgba(20,184,166,.25)',
      transition: '0.3s',
    }}
  >
    <div style={{ fontSize: 13 }}>Total Trades</div>
    <div
      style={{
        fontSize: 32,
        fontWeight: 'bold',
        marginTop: 6,
      }}
    >
      {trades.length}
    </div>
  </div>

  <div
    style={{
      background: 'linear-gradient(135deg,#059669,#10b981)',
      padding: 20,
      borderRadius: 16,
      color: '#fff',
      boxShadow: '0 10px 30px rgba(16,185,129,.25)',
    }}
  >
    <div style={{ fontSize: 13 }}>Winning Trades</div>
    <div
      style={{
        fontSize: 32,
        fontWeight: 'bold',
        marginTop: 6,
      }}
    >
      {trades.filter(t => Number(t.pnl) > 0).length}
    </div>
  </div>

  <div
    style={{
      background: 'linear-gradient(135deg,#dc2626,#ef4444)',
      padding: 20,
      borderRadius: 16,
      color: '#fff',
      boxShadow: '0 10px 30px rgba(239,68,68,.25)',
    }}
  >
    <div style={{ fontSize: 13 }}>Losing Trades</div>
    <div
      style={{
        fontSize: 32,
        fontWeight: 'bold',
        marginTop: 6,
      }}
    >
      {trades.filter(t => Number(t.pnl) < 0).length}
    </div>
  </div>

  <div
    style={{
      background: 'linear-gradient(135deg,#7c3aed,#8b5cf6)',
      padding: 20,
      borderRadius: 16,
      color: '#fff',
      boxShadow: '0 10px 30px rgba(139,92,246,.25)',
    }}
  >
    <div style={{ fontSize: 13 }}>Win Rate</div>
    <div
      style={{
        fontSize: 32,
        fontWeight: 'bold',
        marginTop: 6,
      }}
    >
      {trades.length > 0
        ? (
            trades.filter(t => Number(t.pnl) > 0).length /
            trades.length *
            100
          ).toFixed(1)
        : 0}
      %
    </div>
  </div>
</div>

          </aside>
        </main>
      </div>

      {/* Pair selection modal */}
      {showPairModal && (
        <div
          role="dialog"
          aria-modal="true"
          style={{
            position: 'fixed',
            inset: 0,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(2,6,23,0.6)',
            zIndex: 1200
          }}
          onClick={() => setShowPairModal(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: 520,
              maxWidth: '92%',
              background: '#071022',
              borderRadius: 12,
              padding: 18,
              border: '1px solid rgba(255,255,255,0.04)',
              boxShadow: '0 12px 40px rgba(2,6,23,0.6)'
            }}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12 }}>
              <h3 style={{ margin: 0, color: '#e6eef6' }}>Select Pair</h3>
              <button onClick={() => setShowPairModal(false)} style={{ background: 'transparent', border: 'none', color: '#9fb0c8', cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 10 }}>
              {PAIRS.map((p) => (
                <button
                  key={p}
                  onClick={() => { setPair(p); setShowPairModal(false) }}
                  style={{
                    padding: '10px 12px',
                    borderRadius: 8,
                    background: pair === p ? '#0ea5a4' : '#0b1724',
                    color: pair === p ? '#071022' : '#9fb0c8',
                    border: '1px solid rgba(255,255,255,0.03)',
                    cursor: 'pointer',
                    textAlign: 'center'
                  }}
                >
                  {p}
                </button>
              ))}
            </div>

            <div style={{ marginTop: 14, display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
              <button onClick={() => setShowPairModal(false)} style={{ ...secondaryBtnDark, padding: '8px 12px' }}>Cancel</button>
            </div>
          </div>
        </div>
      )}
      
      {/* Screenshot Lightbox */}
{selectedImage && (
  <div
    onClick={() => setSelectedImage(null)}
    style={{
      position: 'fixed',
      inset: 0,
      background: 'rgba(0,0,0,0.85)',
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      zIndex: 9999,
      padding: 20,
    }}
  >
    <img
      src={selectedImage}
      alt="Trade Screenshot"
      onClick={(e) => e.stopPropagation()}
      style={{
        maxWidth: '95%',
        maxHeight: '95%',
        borderRadius: 12,
        boxShadow: '0 0 40px rgba(0,0,0,0.5)',
      }}
    />
  </div>
)}
    </div>
  )
}

/* Shared styles for dark mode */
const inputStyleDark = {
  padding: 10,
  borderRadius: 8,
  border: '1px solid rgba(255,255,255,0.04)',
  background: '#071022',
  color: '#e6eef6',
  fontSize: 14,
  outline: 'none'
}

const inputStyle = { ...inputStyleDark }

const primaryBtnDark = {
  padding: '8px 14px',
  borderRadius: 8,
  background: '#0ea5a4',
  color: '#071022',
  border: 'none',
  cursor: 'pointer'
}

const secondaryBtnDark = {
  padding: '8px 14px',
  borderRadius: 8,
  background: '#0b1724',
  color: '#9fb0c8',
  border: '1px solid rgba(255,255,255,0.03)',
  cursor: 'pointer'
}

const dangerBtn = {
  padding: '6px 10px',
  borderRadius: 8,
  background: '#ef4444',
  color: '#fff',
  border: 'none',
  cursor: 'pointer'
}

const actionBtnDark = {
  padding: '8px 12px',
  borderRadius: 8,
  border: '1px solid rgba(255,255,255,0.03)',
  background: '#071022',
  color: '#9fb0c8',
  cursor: 'pointer',
  textAlign: 'left'
}
