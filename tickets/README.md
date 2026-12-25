# Group tickets

Tickets can also be posted on Discord: see the main README. A ticket in this folder wins over Discord's for the same week.

Put each week's $40 bet365 screenshot here, then run `npm run tickets`.

- **One picture is one ticket.** Any file name works, because the week comes from the dates on the slip.
- **A ticket split over several pictures** goes in its own folder, such as `week 12/`.
- **To fix a misread ticket**, add a text file with the same name as the picture (`week 12.png` and `week 12.txt`). It replaces what was read:

  ```
  Sun Dec 6
  Derrick Henry 80+ rushing yards 1.72
  Travis Kelce anytime TD 2.10
  Stake $40.00
  To Return $144.48
  ```

- **If a bet was refunded**, add a line such as `void: Travis Kelce`. A file with only `void:` lines keeps the rest of the picture.
- **No screenshot?** A text file on its own works too.

Same Game Parlays, sacks and game totals ("Over 48.5") are read too. A player without any stats counts as a miss if they were on the field, and as a refund if they never played.

Playoff tickets work the same way. If a picture's date can't be read, put the round in its name, such as `wild card.png` or `super bowl.png`.

The Past Tickets page shows which weeks still have no ticket.

Slips of $5 or less are skipped as personal parlays, except from week 17 on, when everyone places the same $5 ticket. One person's picture is enough. Its payout is multiplied by eight, so it compares with the $40 weeks. Deleting a picture and running the command again removes its ticket.

The pictures stay on your computer. Git ignores everything in this folder except this file, so keep a backup of them. Only the picks and results are published, in `public/data/tickets.json`. If the folder is empty, `npm run tickets` leaves that file alone.
