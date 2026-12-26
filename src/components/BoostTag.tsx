import styles from './BoostTag.module.css'

/** The profit boost used on a ticket. Its payout already includes it. */
export function BoostTag({ boost }: { boost: number | null | undefined }) {
  return boost ? <span className={styles.tag}><span aria-hidden="true">🚀</span> {boost}% profit boost</span> : null
}
