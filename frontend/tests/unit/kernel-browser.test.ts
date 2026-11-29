import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { buildBrowserCode, kernelEnabled, kernelDepartmentAllowed, planFromApproval, runKernelBrowser, validateKernelPlan } from '@/lib/tools/kernel-browser'

beforeEach(() => {
  vi.stubEnv('KERNEL_COMPUTER_USE_ENABLED','true')
  vi.stubEnv('KERNEL_API_KEY','test-key')
  vi.stubEnv('KERNEL_ALLOWED_ORIGINS','https://example.com')
})
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals() })
const plan = {url:'https://example.com/',steps:[],capture_screenshot:false}
const response = (value: unknown) => new Response(JSON.stringify(value), {status:200})
const evidence = {url:plan.url,title:'Example',text:'Example Domain',controls:[],completed_steps:0}

describe('Kernel browser policy', () => {
  it('is disabled unless explicitly configured', () => {
    vi.stubEnv('KERNEL_COMPUTER_USE_ENABLED','false')
    expect(kernelEnabled()).toBe(false)
    expect(() => validateKernelPlan(plan)).toThrow(/disabled/)
  })
  it.each(['http://example.com','https://evil.example','https://127.0.0.1','https://user@example.com','https://example.com:444'])('rejects %s', url => {
    expect(() => validateKernelPlan({...plan,url})).toThrow()
  })
  it('rejects cross-origin navigation, arbitrary code, and unknown departments', () => {
    expect(() => validateKernelPlan({...plan,steps:[{action:'navigate',url:'https://other.example/'}]})).toThrow()
    expect(() => validateKernelPlan({...plan,code:'process.env'})).toThrow()
    expect(() => validateKernelPlan({...plan,steps:[{action:'eval',code:'1'}]})).toThrow()
    expect(kernelDepartmentAllowed('custom')).toBe(false)
  })
  it('bounds actions and strips only internal approval metadata', () => {
    expect(() => validateKernelPlan({...plan,steps:Array(9).fill({action:'scroll',dy:10})})).toThrow()
    expect(planFromApproval({...plan,__tool_action:'KERNEL_BROWSER_RUN',__task_id:'task'})).toEqual(plan)
  })
  it('requires screenshot capture for explicitly approved vision analysis', () => {
    expect(() => validateKernelPlan({...plan,analyze_screenshot:true})).toThrow()
    expect(validateKernelPlan({...plan,capture_screenshot:true,analyze_screenshot:true}).analyze_screenshot).toBe(true)
  })
  it('generates an HTTP failure check and bounded accessibility observation', () => {
    const code = buildBrowserCode(validateKernelPlan(plan))
    expect(code).toContain('httpStatus >= 400')
    expect(code).toContain('ariaSnapshot')
    expect(code).toContain('nth-of-type')
  })
  it('serializes model text as data', () => {
    const parsed = validateKernelPlan({...plan,steps:[{action:'type',text:'"; throw new Error("injected") //'}]})
    expect(buildBrowserCode(parsed)).toContain('const plan = '+JSON.stringify(parsed)+';')
  })
})
describe('Kernel session lifecycle', () => {
  it('creates, executes and deletes a session; sends no key in generated code', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response({session_id:'test-session'}))
      .mockResolvedValueOnce(response({success:true,result:evidence})).mockResolvedValueOnce(new Response(null,{status:204}))
    vi.stubGlobal('fetch',fetch)
    await expect(runKernelBrowser(plan)).resolves.toEqual(evidence)
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(fetch.mock.calls[0][0]).toBe('https://api.onkernel.com/browsers')
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({headless:true,stealth:false,network:{allowed_hosts:['example.com'],private_hosts:[]},telemetry:{enabled:false}})
    expect(fetch.mock.calls[1][0]).toContain('/test-session/playwright/execute')
    expect(fetch.mock.calls[1][1].body).not.toContain('test-key')
    expect(fetch.mock.calls[2][1].method).toBe('DELETE')
  })
  it('cleans up on a provider failure and never retries an action', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response({session_id:'test-session'}))
      .mockResolvedValueOnce(response({success:false,error:'sensitive upstream body'})).mockResolvedValueOnce(new Response(null,{status:204}))
    vi.stubGlobal('fetch',fetch)
    await expect(runKernelBrowser(plan)).rejects.toThrow(/some approved steps may have occurred/)
    expect(fetch).toHaveBeenCalledTimes(3)
    expect(fetch.mock.calls[2][1].method).toBe('DELETE')
  })
  it('retains a headful session only for an explicitly approved handoff', async () => {
    const fetch = vi.fn().mockResolvedValueOnce(response({session_id:'test-session'})).mockResolvedValueOnce(response({success:true,result:evidence}))
    vi.stubGlobal('fetch',fetch)
    await expect(runKernelBrowser({...plan,session_mode:'handoff'})).resolves.toMatchObject({retained_session_id:'test-session'})
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(JSON.parse(fetch.mock.calls[0][1].body)).toMatchObject({headless:false,timeout_seconds:300})
  })
  it('requires a verified session for continuation and closes the final round', async () => {
    const next = {...plan,resume_from:'11111111-1111-4111-8111-111111111111',session_mode:'ephemeral'}
    const fetch = vi.fn().mockResolvedValueOnce(response({success:true,result:evidence})).mockResolvedValueOnce(new Response(null,{status:204}))
    vi.stubGlobal('fetch',fetch)
    await expect(runKernelBrowser(next)).rejects.toThrow(/verified continuation/)
    expect(fetch).not.toHaveBeenCalled()
    await expect(runKernelBrowser(next,{sessionId:'test-session'})).resolves.toEqual(evidence)
    expect(fetch).toHaveBeenCalledTimes(2)
    expect(fetch.mock.calls[0][0]).toContain('/test-session/playwright/execute')
    expect(JSON.parse(fetch.mock.calls[0][1].body).code).toContain('Browser state changed before approval')
    expect(fetch.mock.calls[1][1].method).toBe('DELETE')
  })
  it('does not contact Kernel for an invalid plan', async () => {
    const fetch = vi.fn()
    vi.stubGlobal('fetch',fetch)
    await expect(runKernelBrowser({...plan,url:'https://bad.example'})).rejects.toThrow()
    expect(fetch).not.toHaveBeenCalled()
  })
})
