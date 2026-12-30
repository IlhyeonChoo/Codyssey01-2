import styles from './JobCard.module.css'

type SkillTagProps = { skill: string; onSelect?: (skill: string) => void }

export function SkillTag({ skill, onSelect }: SkillTagProps) {
  if (!onSelect) return <span className={styles.skill}>{skill}</span>
  return (
    <button type="button" className={styles.skill} onClick={() => onSelect(skill)}>
      {skill}
    </button>
  )
}
