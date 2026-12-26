# Limitations

## What the numbers mean

- A result is an estimate from a simple model, not a prediction of what those players would have done. Trust the comparison between two versions more than either number.
- **The learned defence is too soft on drawn plays.** It learned from real movement, and a drawn play is not quite that. Across all 160 library moments, the three ready-made Clash plays beat the real play 69%, 80% and 98% of the time, and leave shooters 5 to 12 feet open on average. Compare your plays with each other rather than with the real one.
- **The learned football defence is soft too.** Replaying 43 real attacks, it allows shots worth 9.0 goals in 100, against 7.1 with the real defenders in place.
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
