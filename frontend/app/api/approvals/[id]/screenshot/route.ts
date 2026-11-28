import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth/guard'
import { createServerSupabaseClient } from '@/lib/supabase'
import { guardRead } from '@/lib/egress-guard'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const guard = await requireUser(req)
  if (!guard.ok) return guard.response
  if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(params.id)) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  const blocked = await guardRead('read')
  if (blocked) return blocked
  const supabase = createServerSupabaseClient()
  const { data: approval } = await supabase.from('approval_queue').select('id,user_id,created_by,status,execution_result').eq('id', params.id).maybeSingle()
  if (!approval || (approval.created_by !== guard.userId && approval.user_id !== guard.userId) ||
      approval.status !== 'executed' || approval.execution_result?.action !== 'KERNEL_BROWSER_RUN' ||
      approval.execution_result?.screenshot_available !== true) {
    return NextResponse.json({ error: 'Not found' }, { status: 404 })
  }
  const { data, error } = await supabase.storage.from('browser-evidence').getObject(guard.userId + '/' + params.id + '.png')
  if (error || !data || data.length > 1024 * 1024) return NextResponse.json({ error: 'Not found' }, { status: 404 })
  return new NextResponse(new Uint8Array(data), { headers: {
    'Content-Type': 'image/png', 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': "default-src 'none'; sandbox",
  } })
}
