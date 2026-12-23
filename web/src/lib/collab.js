/**
 * CertiNexus AI — Real-Time Collaborative Editing Engine (Yjs CRDT + Supabase Broadcast + FastAPI Persistence)
 *
 * Used strictly for modules requiring conflict-free concurrent edits:
 * - Collaborative Resume Studio review & feedback notes
 * - Mentor / Faculty shared portfolio feedback
 */

import * as Y from 'yjs'
import api from './api.js'
import { getSupabaseBrowserClient } from './supabase.js'

export function uint8ToBase64(bytes) {
  let bin = ''
  const arr = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes || [])
  for (let i = 0; i < arr.length; i += 1) {
    bin += String.fromCharCode(arr[i])
  }
  return btoa(bin)
}

export function base64ToUint8(b64) {
  if (!b64) return new Uint8Array()
  const bin = atob(b64)
  const out = new Uint8Array(bin.length)
  for (let i = 0; i < bin.length; i += 1) {
    out[i] = bin.charCodeAt(i)
  }
  return out
}

/**
 * Connect a Y.Doc to an authorized collaboration session room (`sessionId`),
 * syncing binary Yjs updates via FastAPI persistence & Supabase Realtime broadcast (when configured).
 */
export function connectYjsCollaborationRoom(sessionId, { initialStateB64 = '', user = null, onNotesChange, onPresenceChange } = {}) {
  const ydoc = new Y.Doc()
  const yNotes = ydoc.getText('sharedNotes')

  if (initialStateB64) {
    try {
      Y.applyUpdate(ydoc, base64ToUint8(initialStateB64), 'remote-init')
    } catch {
      // ignore malformed initial state
    }
  }

  let syncTimer = null
  const sb = getSupabaseBrowserClient()
  let rtChannel = null

  if (sb && sessionId) {
    rtChannel = sb.channel(`collab:${sessionId}`, {
      config: { broadcast: { self: false }, presence: { key: user?.id || 'anon' } },
    })

    rtChannel
      .on('broadcast', { event: 'yjs_update' }, ({ payload }) => {
        if (!payload?.updateB64) return
        try {
          Y.applyUpdate(ydoc, base64ToUint8(payload.updateB64), 'realtime-peer')
        } catch {
          // ignore
        }
      })
      .on('presence', { event: 'sync' }, () => {
        try {
          const state = rtChannel.presenceState()
          const peers = Object.values(state).flat().filter(Boolean)
          onPresenceChange?.(peers)
        } catch {
          // ignore
        }
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED' && user) {
          rtChannel.track({ user_id: user.id, name: user.full_name || user.username, joined_at: new Date().toISOString() })
        }
      })
  }

  const updateHandler = (update, origin) => {
    onNotesChange?.(yNotes.toString())
    if (origin === 'remote-init' || origin === 'realtime-peer') return

    const updateB64 = uint8ToBase64(update)
    if (rtChannel) {
      rtChannel.send({ type: 'broadcast', event: 'yjs_update', payload: { updateB64 } }).catch(() => {})
    }

    if (syncTimer) clearTimeout(syncTimer)
    syncTimer = setTimeout(() => {
      const fullB64 = uint8ToBase64(Y.encodeStateAsUpdate(ydoc))
      api.syncCollabSession(sessionId, {
        yjs_state_b64: fullB64,
        snapshot_json: { sharedNotes: yNotes.toString(), updatedAt: new Date().toISOString() },
      }).catch(() => {})
    }, 600)
  }

  ydoc.on('update', updateHandler)

  return {
    ydoc,
    getText: () => yNotes.toString(),
    setText: (nextText) => {
      const cur = yNotes.toString()
      if (cur === nextText) return
      ydoc.transact(() => {
        yNotes.delete(0, cur.length)
        yNotes.insert(0, String(nextText || ''))
      }, 'local-edit')
    },
    destroy: () => {
      if (syncTimer) clearTimeout(syncTimer)
      ydoc.off('update', updateHandler)
      if (rtChannel && sb) {
        try {
          rtChannel.unsubscribe()
          sb.removeChannel(rtChannel)
        } catch {
          // ignore
        }
      }
      ydoc.destroy()
    },
  }
}
