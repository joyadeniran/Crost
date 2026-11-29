import { NextRequest, NextResponse } from 'next/server'
import { requireUser } from '@/lib/auth/guard'
import { claimKernelLease, readKernelLease } from '@/lib/tools/kernel-lease'
import { closeKernelBrowser, getKernelLiveView } from '@/lib/tools/kernel-browser'
import { z } from 'zod'
export const dynamic = 'force-dynamic'
type Params = {params:{id:string}}
const unavailable = () => NextResponse.json({error:'Browser session unavailable or expired'}, {status:404,headers:{'Cache-Control':'private, no-store'}})
export async function GET(req:NextRequest,{params}:Params) {
  const auth = await requireUser(req)
  if (!auth.ok) return auth.response
  if (!z.string().uuid().safeParse(params.id).success) return unavailable()
  try {
    const {lease} = await readKernelLease(params.id,auth.userId)
    if (lease.state !== 'handoff') return unavailable()
    const url = await getKernelLiveView(lease.sessionId)
    return NextResponse.redirect(url,{status:303,headers:{'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'}})
  } catch { return unavailable() }
}
export async function DELETE(req:NextRequest,{params}:Params) {
  const auth = await requireUser(req)
  if (!auth.ok) return auth.response
  if (!z.string().uuid().safeParse(params.id).success) return unavailable()
  try {
    const {lease} = await readKernelLease(params.id,auth.userId)
    const claimed = await claimKernelLease(params.id,auth.userId,{state:lease.state})
    try { await closeKernelBrowser(claimed.sessionId) }
    catch { return NextResponse.json({error:'Close could not be confirmed; provider inactivity timeout remains active'}, {status:502,headers:{'Cache-Control':'private, no-store'}}) }
    return NextResponse.json({closed:true},{headers:{'Cache-Control':'private, no-store'}})
  } catch { return unavailable() }
}
