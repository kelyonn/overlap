# Limitations

## What the numbers mean

- A result is an estimate from a simple model, not a prediction of what those players would have done. Trust the comparison between two versions more than either number.
- **The learned defence is soft on drawn plays, at every level.** It learned from real movement, and a drawn play is not quite that. Across all 160 library moments, the three ready-made Clash plays still beat the real play 85%, 99% and 82% of the time on Normal, and 83%, 99% and 84% on Hard. Compare your plays with each other rather than with the real one.
- **The same in football.** Across 43 moments the three ready-made plays beat the real attack 60%, 86% and 19% of the time on Normal, and 67%, 86% and 33% on Hard.
- **The levels only tighten the man on the ball.** Off the ball the defence is the same on all three, so a play that wins by freeing a shooter late still wins.
- **A single football play can get easier on a harder level.** Averaged over many plays each level is tougher, but two of the three ready-made football plays score slightly more on Normal than on Easy (7.0 against 5.9 goals in 100, and 11.9 against 11.3).
- **Football on Normal is still a little soft.** Replaying 43 real attacks, it allows shots worth 8.5 goals in 100, against 7.1 with the real defenders in place (9.0 on Easy, 6.6 on Hard).
- Hard is tighter than real defenders, and its movement is less like theirs.
- Scores saved before levels existed are shown as Easy. They did not record which defence was tested, so a few may really be from man to man, zone or press.
- Football rests on much less data: 13 matches to train and 5 to test, from one league. Tracking from broadcast video guesses the players outside the picture.
- Football has no corners, free kicks, headers as a separate shot type, rebounds or fouls.
- The model does not know who anyone is. Curry and a poor shooter get the same chance from the same spot.
- Fouls, free throws and offensive rebounds are not simulated.
- Defenders react to positions only. They do not know the score, the shot clock or the scouting report.
- Drawn plays start with defenders in a sensible default position. In Clash they start from where they really stood.
- Attackers do exactly what they are told, even when a real player would read the defence and do something else.
- Far from anything seen in 2015-16 (five players in one corner, say), the learned defence is guessing.
- Man, zone and press are written rules that have not been compared with real teams playing them.
- Tracking has errors. Shots from right under the hoop are the least reliable.

## Not built yet

- Football on the Python server. The website does not need it.
- Full court and full pitch. Everything happens in one half.
- AR and VR.
- Accounts and playbooks that follow you between devices. Playbooks live in one browser; clearing its data deletes them. Share links carry a whole play.
- AI-written commentary. The sentences come from written rules.
- Defenders trained by reinforcement learning, and plays taken from video.

## Not measured

- Frame rate on real phones, and how fast simulations run on an old one.
- Browsers other than Chromium.
