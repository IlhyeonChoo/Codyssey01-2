import type { ComponentProps } from 'react'

type ButtonProps = ComponentProps<'button'> & { pending?: boolean }

export function Button({ pending, disabled, children, type = 'submit', ...props }: ButtonProps) {
  return (
    <button type={type} disabled={disabled || pending} aria-busy={pending} {...props}>
      {pending ? '저장 중…' : children}
    </button>
  )
}
