import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { issueKernelLease, verifyKernelLease } from '@/lib/tools/kernel-lease'
const binding = {approvalId:'a',userId:'owner',goalId:'goal',department:'engineering'}
const unsigned = {sessionId:'browser-id',origin:'https://example.com',expiresAt:'2030-01-01T00:00:00.000Z',state:'idle' as const}
beforeEach(()=>vi.stubEnv('KERNEL_API_KEY','test-only-signing-key'))
afterEach(()=>vi.unstubAllEnvs())
describe('signed browser leases',()=>{
  it('binds the provider session to its owner, approval, mission and department',()=>{
    const lease=issueKernelLease(binding,unsigned)
    expect(verifyKernelLease(binding,lease,0)).toEqual(lease)
    for (const changed of [{userId:'other'},{approvalId:'other'},{goalId:'other'},{department:'other'}]) expect(()=>verifyKernelLease({...binding,...changed},lease,0)).toThrow()
  })
  it('rejects modified session, origin, handoff state and expiry',()=>{
    const lease=issueKernelLease(binding,unsigned)
    for(const changed of [{sessionId:'other'},{origin:'https://other.com'},{state:'handoff'},{expiresAt:'2031-01-01T00:00:00.000Z'}]) expect(()=>verifyKernelLease(binding,{...lease,...changed},0)).toThrow()
    expect(()=>verifyKernelLease(binding,lease,Date.parse(unsigned.expiresAt))).toThrow()
  })
})
