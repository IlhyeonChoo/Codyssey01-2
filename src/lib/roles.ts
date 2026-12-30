// These roles must also resolve when the market request fails.
const supported = [
  { code: 'cloud_engineer', role: '클라우드 엔지니어' },
  { code: 'ai_engineer', role: 'AI 엔지니어' },
]

export function supportedRole(value: string) {
  const key = value.trim().toLowerCase()
  return supported.find(item => item.code === key || item.role.toLowerCase() === key)
}

export function roleLabel(value: string) {
  return supportedRole(value)?.role ?? value
}
