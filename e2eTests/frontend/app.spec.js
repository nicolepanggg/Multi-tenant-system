import { test, expect } from '@playwright/test'

test('current homepage renders without JavaScript errors and survives reload', async ({ page }) => {
  const errors = []
  page.on('pageerror', (error) => errors.push(error.message))
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Hello, World!' })).toBeVisible()
  await page.reload()
  await expect(page.getByRole('heading', { name: 'Hello, World!' })).toBeVisible()
  expect(errors).toEqual([])
})

test('real browser receives HttpOnly cookies, restores authentication and logs out', async ({ page, context }) => {
  await page.goto('/')
  const call = (path, body) => page.evaluate(async ({ path, body }) => {
    const response = await fetch(path, {
      method: body ? 'POST' : 'GET', credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    return { status: response.status, body: await response.json() }
  }, { path, body })
  expect((await call('/api/auth/me')).status).toBe(401)
  const credentials = { schoolCode: 'school-a', userCode: 'admin', password: 'e2e-password' }
  expect((await call('/api/login', { ...credentials, password: 'wrong' })).status).toBe(401)
  const login = await call('/api/login', credentials)
  expect(login.status).toBe(200)
  expect(login.body.user.schoolCode).toBe('school-a')
  expect(login.body.token).toBeUndefined()
  const cookies = await context.cookies()
  const cookie = cookies.find((item) => item.httpOnly)
  expect(cookie).toBeDefined()
  expect(cookie.sameSite).toBe('Lax')
  expect(cookie.expires - Date.now() / 1000).toBeGreaterThan(43100)
  expect(await page.evaluate(() => document.cookie)).not.toContain(cookie.name)
  await page.reload()
  expect((await call('/api/auth/me')).status).toBe(200)
  const users = await call('/api/users')
  expect(users.body.data.every((user) => user.schoolCode === 'school-a')).toBe(true)
  expect(await page.evaluate(() => [localStorage.length, sessionStorage.length])).toEqual([0, 0])
  expect((await call('/api/logout', {})).status).toBe(200)
  expect((await call('/api/auth/me')).status).toBe(401)
  expect((await context.cookies()).some((item) => item.name === cookie.name)).toBe(false)
})
