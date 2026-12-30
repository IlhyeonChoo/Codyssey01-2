import { daysLeft, todayKst } from '../lib/summary'
import styles from './JobCard.module.css'

type Props = { deadline: string | null; today?: string; showDate?: boolean }

export function DeadlineBadge({ deadline, today = todayKst(), showDate }: Props) {
  if (!deadline) return <span className={styles.badge}>마감 미정</span>
  const days = daysLeft(deadline, today)
  const label = days < 0 ? '마감' : days === 0 ? 'D-Day' : `D-${days}`
  return (
    <time className={styles.deadline} dateTime={deadline} title={deadline}
      aria-label={`${deadline} 마감 · ${label}`}>
      {showDate && <span className={styles.date}>{deadline.replaceAll('-', '.')}</span>}
      <span className={styles.badge} data-state={days < 0 ? 'ended' : days <= 3 ? 'soon' : 'open'}>
        {label}
      </span>
    </time>
  )
}
