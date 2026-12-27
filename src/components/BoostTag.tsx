import styles from './BoostTag.module.css'

/** Someone's entry in the shared $5 pool. */
export function DonationTag({ isDonation }: { isDonation: boolean }) {
  return isDonation ? <span className={`${styles.tag} ${styles.donation}`}><span aria-hidden="true">💰</span> Shared donation</span> : null
}

/** How many shared $5 tickets a week has, seen without opening it. */
export function DonationCount({ count }: { count: number }) {
  return count > 0 ? <span className={`${styles.tag} ${styles.donation}`} role="img" aria-label={`${count} shared ${count === 1 ? 'donation' : 'donations'}`}>💰 {count}</span> : null
}

/** The profit boost used on a ticket. Its payout already includes it. */
export function BoostTag({ boost }: { boost: number | null | undefined }) {
  return boost ? <span className={styles.tag}><span aria-hidden="true">🚀</span> {boost}% profit boost</span> : null
}
