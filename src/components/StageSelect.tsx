import { STAGES, type Stage } from '../lib/jobs'

type StageSelectProps = {
  value: Stage
  onChange: (stage: Stage) => void
  disabled?: boolean
  describedBy?: string
}

export function StageSelect({ value, onChange, disabled, describedBy }: StageSelectProps) {
  return (
    <select
      aria-label="지원 단계"
      aria-describedby={describedBy}
      value={value}
      disabled={disabled}
      onChange={event => onChange(event.target.value as Stage)}
    >
      {STAGES.map(stage => <option key={stage}>{stage}</option>)}
    </select>
  )
}
