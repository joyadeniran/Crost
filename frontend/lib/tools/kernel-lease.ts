// Server-side only. Existing approval JSONB stores a short-lived, signed browser lease.
// The previous approval can transfer control exactly once. Never put leases in model prompts.
import { createHmac, timingSafeEqual } from 'node:crypto'
import { z } from 'zod'
import { getPool } from '@/lib/db'
import { KERNEL_ACTION } from './kernel-browser'
const leaseSchema = z.object({
  sessionId: z.string().regex(/^[a-zA-Z0-9_-]{1,128}$/),
  origin: z.string().url(), expiresAt: z.string().datetime(),
  state: z.enum(['idle','handoff']), signature: z.string().regex(/^[a-f0-9]{64}$/),
}).strict()
export type KernelLease = z.infer<typeof leaseSchema>
export type LeaseBinding = { approvalId: string; userId: string; goalId: string | null; department: string | null }
type Unsigned = Omit<KernelLease,'signature'>
function sign(binding: LeaseBinding, lease: Unsigned): string {
  const key = process.env.KERNEL_API_KEY?.trim()
  if (!key) throw new Error('Kernel is not configured')
  return createHmac('sha256', key).update(JSON.stringify([binding.approvalId,binding.userId,binding.goalId,binding.department,lease.sessionId,lease.origin,lease.expiresAt,lease.state])).digest('hex')
}
export function issueKernelLease(binding: LeaseBinding, input: Unsigned): KernelLease {
  return leaseSchema.parse({ ...input, signature: sign(binding,input) })
}
export function verifyKernelLease(binding: LeaseBinding, input: unknown, now = Date.now()): KernelLease {
  const lease = leaseSchema.parse(input)
  const { signature, ...unsigned } = lease
  if (Date.parse(lease.expiresAt) <= now || !timingSafeEqual(Buffer.from(signature,'hex'),Buffer.from(sign(binding,unsigned),'hex'))) {
    throw new Error('Browser lease expired or invalid')
  }
  return lease
}
export async function readKernelLease(approvalId: string, userId: string): Promise<{binding: LeaseBinding; lease: KernelLease}> {
  const { rows } = await getPool().query(
    "SELECT id, goal_id, department_slug, execution_result FROM approval_queue WHERE id=$1 AND (user_id=$2 OR created_by=$2) AND status='executed'",
    [approvalId,userId]
  )
  const row = rows[0]
  if (!row || row.execution_result?.action !== KERNEL_ACTION) throw new Error('Browser session unavailable')
  const binding = {approvalId,userId,goalId:row.goal_id??null,department:row.department_slug??null}
  return {binding,lease:verifyKernelLease(binding,row.execution_result.browser_lease)}
}
export async function claimKernelLease(approvalId: string, userId: string, options: { state: 'idle'|'handoff'; origin?: string; goalId?: string|null; department?: string|null }): Promise<KernelLease> {
  const { binding, lease } = await readKernelLease(approvalId,userId)
  if (lease.state !== options.state || (options.origin !== undefined && lease.origin !== options.origin) ||
      (options.goalId !== undefined && binding.goalId !== options.goalId) ||
      (options.department !== undefined && binding.department !== options.department)) throw new Error('Browser lease is out of scope')
  const claim = await getPool().query(
    "UPDATE approval_queue SET execution_result=jsonb_set(execution_result,'{browser_lease,state}','\"claimed\"'::jsonb) WHERE id=$1 AND (user_id=$2 OR created_by=$2) AND status='executed' AND execution_result->'browser_lease'->>'signature'=$3 AND execution_result->'browser_lease'->>'state'=$4",
    [approvalId,userId,lease.signature,lease.state]
  )
  if (claim.rowCount !== 1) throw new Error('Browser lease was already claimed')
  return lease
}
