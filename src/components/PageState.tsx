import { Link } from 'react-router'
import styles from './PageState.module.css'

type PageStateProps = {
  title: string
  heading: string
  message: string
  to: string
  action: string
}

export function PageState({ title, heading, message, to, action }: PageStateProps) {
  return (
    <>
      <title>{`${title} · JobTrack`}</title>
      <h1>{title}</h1>
      <section className={`panel ${styles.panel}`}>
        <img src="/folder.svg" width="224" height="160" alt="" />
        <h2>{heading}</h2>
        <p>{message}</p>
        <Link className="button" to={to} relative="path">
          {action}
          <span aria-hidden="true">→</span>
        </Link>
      </section>
    </>
  )
}
