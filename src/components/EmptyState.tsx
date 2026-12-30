import type { ReactNode } from 'react'

export function EmptyState({ message, children }: { message: string; children?: ReactNode }) {
  return (
    <div className="panel empty">
      <img src="/folder.svg" width="180" height="128" alt="" />
      <p>{message}</p>
      {children}
    </div>
  )
}
