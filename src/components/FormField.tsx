import type { ReactNode } from 'react'

type FormFieldProps = { label: string; error?: string; children: ReactNode }

export function FormField({ label, error, children }: FormFieldProps) {
  return (
    <div className="field">
      <label className="field">
        <span>{label}</span>
        {children}
      </label>
      {error && <span role="alert" className="error">{error}</span>}
    </div>
  )
}
