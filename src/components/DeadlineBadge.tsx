import { daysLeft, todayKst } from '../lib/summary'
import styles from './JobCard.module.css'

export function DeadlineBadge({ deadline, today = todayKst() }: { deadline: string | null; today?: string }) {
  if (!deadline) return <span className={styles.badge}>마감 미정</span>
  const days = daysLeft(deadline, today)
  return (
    <time className={styles.badge} dateTime={deadline} title={deadline}
      data-state={days < 0 ? 'ended' : days <= 3 ? 'soon' : 'open'}>
      {days < 0 ? '마감' : days === 0 ? 'D-Day' : `D-${days}`}
    </time>
  )
}
