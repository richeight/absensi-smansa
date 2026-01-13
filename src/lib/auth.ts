import { SignJWT, jwtVerify } from 'jose'

const key = new TextEncoder().encode(process.env.JWT_SECRET || 'dev-secret')

export type SessionPayload = {
  userId: string
  role: 'ADMIN' | 'EMPLOYEE'
  name: string
  nip: string
}

export async function createSession(payload: SessionPayload) {
  const token = await new SignJWT(payload)
    .setProtectedHeader({ alg: 'HS256' })
    .setIssuedAt()
    .setExpirationTime('7d')
    .sign(key)
  return token
}

export async function verifySession(token: string) {
  const { payload } = await jwtVerify(token, key)
  return payload as SessionPayload
}

