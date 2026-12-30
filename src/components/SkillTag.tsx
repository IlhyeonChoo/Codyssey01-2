import styles from './JobCard.module.css'

type SkillTagProps = { skill: string; onSelect?: (skill: string) => void; selected?: boolean }

export function SkillTag({ skill, onSelect, selected }: SkillTagProps) {
  if (!onSelect) return <span className={styles.skill}>{skill}</span>
  return (
    <button type="button" className={styles.skill} title={`${skill} 관련 공고 보기`}
      aria-current={selected || undefined} onClick={() => onSelect(skill)}>
      {skill}
    </button>
  )
}
