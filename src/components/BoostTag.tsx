import styles from './BoostTag.module.css'

/** Someone's entry in the shared $5 pool. */
export function DonationTag({ isDonation }: { isDonation: boolean }) {
  return isDonation ? <span className={`${styles.tag} ${styles.donation}`}><span aria-hidden="true">💰</span> Shared donation</span> : null
}

/** The profit boost used on a ticket. Its payout already includes it. */
export function BoostTag({ boost }: { boost: number | null | undefined }) {
  return boost ? <span className={styles.tag}><span aria-hidden="true">🚀</span> {boost}% profit boost</span> : null
}
