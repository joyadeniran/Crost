'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { ApprovalQueueItem, RiskLevel } from '@/types'

const RISK_COLOURS: Record<RiskLevel, string> = {
  low: '#4ade80',
  medium: '#facc15',
  high: '#fb923c',
  critical: '#f87171'
}

interface Props {
  item: ApprovalQueueItem
  onDecision?: (id: string, decision: 'approved' | 'rejected') => void
}

export function ApprovalFeedItem({ item, onDecision }: Props) {
  const router = useRouter()
  const [loading, setLoading] = useState(false)
  const [decisionError, setDecisionError] = useState<string | null>(null)
  const isBrowser = item.payload?.__tool_action === 'KERNEL_BROWSER_RUN'
  const [expanded, setExpanded] = useState(isBrowser)
  const lease = item.execution_result?.browser_lease as {state?:string;expiresAt?:string}|undefined
  const [sessionClosed,setSessionClosed] = useState(false)
  const closeSession = async () => {
    if (loading) return
    setLoading(true)
    setDecisionError(null)
    try {
      const res = await fetch('/api/approvals/'+item.id+'/browser',{method:'DELETE'})
      const body = await res.json().catch(()=>null)
      if (!res.ok) throw new Error(body?.error || 'Could not close browser')
      setSessionClosed(true)
      router.refresh()
    } catch (error) { setDecisionError(error instanceof Error ? error.message : 'Could not close browser') }
    finally { setLoading(false) }
  }

  const handleDecision = async (decision: 'approved' | 'rejected') => {
    if (loading) return
    setLoading(true)
    setDecisionError(null)
    try {
      const res = await fetch(`/api/approvals/${item.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision }),
      })
      const body = await res.json().catch(() => null)
      if (!res.ok) {
        setDecisionError(typeof body?.error === 'string' ? body.error : `Decision failed (HTTP ${res.status})`)
        return
      }
      if (body?.execution_status === 'failed') {
        setDecisionError(typeof body.execution_error === 'string' ? body.execution_error : 'Browser execution failed; inspect the result before retrying')
      }
      onDecision?.(item.id, decision)
      router.refresh()
    } catch (err) {
      setDecisionError('Could not confirm the decision. Refresh before attempting again.')
      console.error('Decision failed:', err)
    } finally {
      setLoading(false)
    }
  }

  const expiresAt = new Date(item.expires_at)
  const isExpiringSoon = (expiresAt.getTime() - Date.now()) < 3600 * 1000
  const riskColor = RISK_COLOURS[item.risk_level as RiskLevel] || '#facc15'

  return (
    <div className="approval-item crost-fade-in" style={{
      background: 'var(--bg-2)',
      border: '1px solid var(--border)',
      borderLeft: `3px solid ${riskColor}`,
      borderRadius: 'var(--radius)',
      padding: '16px 20px',
      position: 'relative',
      overflow: 'hidden'
    }}>
      {/* Risk Badge (Top Right) */}
      <div style={{
        position: 'absolute',
        top: 16,
        right: 20,
        fontFamily: 'var(--font-dm-mono)',
        fontSize: 9,
        fontWeight: 700,
        color: riskColor,
        background: `${riskColor}15`,
        border: `1px solid ${riskColor}33`,
        borderRadius: 4,
        padding: '1px 7px',
        textTransform: 'uppercase',
        letterSpacing: '0.05em'
      }}>
        {item.risk_level}
      </div>

      {/* Header row */}
      <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
        <div style={{
          width: 28, height: 28,
          borderRadius: 8,
          background: 'var(--bg-3)',
          border: '1px solid var(--border)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 14
        }}>
          ⏸
        </div>
        <div>
          <div style={{ 
            fontFamily: 'var(--font-dm-mono)', 
            fontSize: 10, 
            color: 'var(--text-4)',
            letterSpacing: '0.04em',
            textTransform: 'uppercase'
          }}>
            {item.department_name} · {item.action_type.replace(/_/g, ' ')}
          </div>
          <div style={{ fontWeight: 600, fontSize: 14, color: 'var(--text)', marginTop: 2 }}>
            {item.action_label}
          </div>
        </div>
      </div>

      {item.context && (
        <div style={{ 
          fontSize: 12, 
          color: 'var(--text-2)', 
          lineHeight: 1.5, 
          marginBottom: 12, 
          fontStyle: 'italic',
          background: 'rgba(28,25,23,0.02)',
          padding: '8px 12px',
          borderRadius: 6,
          border: '1px solid rgba(28,25,23,0.04)'
        }}>
          &quot;{item.context}&quot;
        </div>
      )}

      {/* Payload / Details */}
      {item.payload && Object.keys(item.payload).length > 0 && (
        <div style={{ marginBottom: 16 }}>
          <button
            onClick={() => setExpanded(!expanded)}
            style={{
              fontFamily: 'var(--font-dm-mono)',
              fontSize: 10,
              color: 'var(--text-3)',
              background: 'none',
              border: 'none',
              cursor: 'pointer',
              padding: 0,
              display: 'flex',
              alignItems: 'center',
              gap: 4
            }}
          >
            {expanded ? '▲ HIDE DETAILS' : '▼ SHOW DETAILS'}
          </button>

          {expanded && (
            <div style={{
              marginTop: 10,
              fontSize: 11,
              background: 'var(--bg-4)',
              color: 'var(--text-2)',
              borderRadius: 8,
              padding: '12px 14px',
              border: '1px solid rgba(28,25,23,0.05)',
              fontFamily: 'var(--font-dm-mono)',
            }}>
              {Object.entries(item.payload).map(([key, val]) => (
                <div key={key} style={{ marginBottom: 6, display: 'flex', gap: 10 }}>
                  <span style={{ color: 'var(--accent)', opacity: 0.8, flexShrink: 0, fontWeight: 600 }}>{key}:</span>
                  <span style={{ wordBreak: 'break-word', color: 'var(--text-3)' }}>
                    {typeof val === 'object' ? JSON.stringify(val) : String(val)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {decisionError && <p role="alert" style={{ color: 'var(--red)', marginBottom: 12, fontSize: 12 }}>{decisionError}</p>}
      {isBrowser && item.payload?.analyze_screenshot === true && <p style={{ fontSize: 12, marginBottom: 12 }}>Approval includes sending the captured screenshot to Crost's configured vision model for visual observation.</p>}
      {isBrowser && item.execution_result && (
        <div style={{ marginBottom: 12, fontSize: 12, whiteSpace: 'pre-wrap', overflowWrap: 'anywhere' }}>
          <strong>Browser execution evidence</strong>
          <p>{String(item.execution_result.url ?? '')}</p>
          <p>{String(item.execution_result.title ?? '')}</p>
          <p>{String(item.execution_result.text ?? item.execution_result.error ?? '')}</p>
          {typeof item.execution_result.http_status === 'number' && <p>HTTP {item.execution_result.http_status}</p>}
          {typeof item.execution_result.completed_steps === 'number' && <p>Completed actions: {item.execution_result.completed_steps}</p>}
          {typeof item.execution_result.visual_observation === 'string' && <p><strong>Visual observation (untrusted):</strong> {item.execution_result.visual_observation}</p>}
          {typeof item.execution_result.vision_warning === 'string' && <p>{item.execution_result.vision_warning}</p>}
          {typeof item.execution_result.iteration_summary === 'string' && <p>{item.execution_result.iteration_summary}</p>}
          {typeof item.execution_result.iteration_warning === 'string' && <p>{item.execution_result.iteration_warning}</p>}
          {typeof item.execution_result.iteration_outcome === 'string' && <p>Iteration: {item.execution_result.iteration_outcome.replaceAll('_',' ')}</p>}
          {typeof item.execution_result.follow_up_approval_id === 'string' && <p>A new browser action plan is awaiting separate founder approval.</p>}
          {!sessionClosed && lease && (lease.state==='idle'||lease.state==='handoff') && lease.expiresAt && Date.parse(lease.expiresAt)>Date.now() && <div style={{marginTop:8}}>
            <p>Browser retained temporarily; closes after provider inactivity or a manual close.</p>
            {lease.state==='handoff' && <><p>Human-only takeover. The AI cannot resume this browser.</p><a href={'/api/approvals/'+item.id+'/browser'} target="_blank" rel="noopener noreferrer">Open private live browser</a></>}
            <button type="button" disabled={loading} onClick={closeSession} style={{marginLeft:8}}>Close browser</button>
          </div>}
          {item.execution_result.screenshot_available === true && <a href={`/api/approvals/${item.id}/screenshot`} target="_blank" rel="noopener noreferrer">View private screenshot</a>}
          {typeof item.execution_result.screenshot_warning === 'string' && <p>{item.execution_result.screenshot_warning}</p>}
        </div>
      )}
      {/* Footer Info */}
      <div style={{
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'space-between',
        marginTop: 16,
        paddingTop: 16,
        borderTop: '1px solid rgba(28,25,23,0.04)'
      }}>
        <div style={{
          fontFamily: 'var(--font-dm-mono)',
          fontSize: 10,
          color: isExpiringSoon ? 'var(--amber)' : 'var(--text-4)',
        }}>
          EXPIRES: {expiresAt.toLocaleString()}
        </div>

        {/* Buttons */}
        {item.status === 'pending' ? (
          <div style={{ display: 'flex', gap: 10 }}>
            <button
              onClick={() => handleDecision('approved')}
              disabled={loading}
              style={{
                background: 'rgba(74,222,128,0.1)',
                color: '#4ade80',
                border: '1px solid rgba(74,222,128,0.3)',
                borderRadius: 6,
                padding: '6px 16px',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: 'var(--font-dm-mono)'
              }}
            >
              {loading ? '...' : 'APPROVE'}
            </button>
            <button
              onClick={() => handleDecision('rejected')}
              disabled={loading}
              style={{
                background: 'rgba(248,113,113,0.1)',
                color: '#f87171',
                border: '1px solid rgba(248,113,113,0.3)',
                borderRadius: 6,
                padding: '6px 16px',
                fontSize: 11,
                fontWeight: 600,
                cursor: 'pointer',
                fontFamily: 'var(--font-dm-mono)'
              }}
            >
              {loading ? '...' : 'REJECT'}
            </button>
          </div>
        ) : (
          <span style={{
            fontFamily: 'var(--font-dm-mono)',
            fontSize: 10,
            fontWeight: 700,
            color: item.status === 'approved' ? 'var(--accent)'
                 : item.status === 'rejected' ? 'var(--red)'
                 : 'var(--text-3)',
            textTransform: 'uppercase',
            letterSpacing: '0.08em'
          }}>
            {item.status} {item.decided_by ? `· BY ${item.decided_by.toUpperCase()}` : ''}
          </span>
        )}
      </div>
    </div>
  )
}
