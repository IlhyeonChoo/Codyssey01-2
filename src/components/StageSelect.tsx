import { STAGES, type Stage } from '../lib/jobs'

type StageSelectProps = {
  value: Stage
  onChange: (stage: Stage) => void
  disabled?: boolean
}

export function StageSelect({ value, onChange, disabled }: StageSelectProps) {
  return (
    <select
      aria-label="지원 단계"
      value={value}
      disabled={disabled}
      onChange={event => onChange(event.target.value as Stage)}
    >
      {STAGES.map(stage => <option key={stage}>{stage}</option>)}
    </select>
  )
}
