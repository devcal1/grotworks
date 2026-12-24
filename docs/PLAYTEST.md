# The playtest

About 90 minutes, two to four players, on Discord. Everyone needs a gaming PC, a mouse, and a current
Chrome or Edge.

**Starting**

The lasting server (`HOSTING.md`) needs none of step 1: open its host link and go on from step 2. The steps below use Todd's PC instead.

1. Open **Grotworks Playtest** from the app menu, or run `npm run playtest`. Leave its window open; closing it
   ends the session. Your own page opens by itself in a few seconds, or a minute if the game has changed.
   Start it once and leave it running: asking for many links in a short time makes Cloudflare refuse for a while.
2. Press **Start a crew**, then **Copy invite link**, and send that to the others.
   Their first visit can take up to a minute to load, because it all comes from your PC.
3. Everyone gets on Discord and presses **Go aboard**.

Music, sounds and mouse speed are under Settings in the Esc menu, and M switches the music off.

**First dive.** Explain nothing. Do not help, even when they are stuck; what they get stuck on is what
we need to know. Whoever knows the game best should not take the wheel. If the sub is lost, go again.

**Break, ten minutes.** Press Esc for the tuning panel, on the right. Change one or two things at most.

| If the dive was | Try |
|---|---|
| Nothing but hammering | New leaks 0.6 |
| Too quiet | New leaks 1.4 |
| Over before anyone understood | Water 0.7, oxygen 1.5 |
| Never frightening | Hunter 1.6 |
| Always the hunter | Hunter 0.6 |

**Second dive.** Take a harder job, and talk as much as you like.

**Afterwards**, while it is fresh, write down answers to these:

1. When did you laugh, and when were you scared?
2. When were you bored, or waiting for something to do?
3. Did you need each other, or could one person run the sub?
4. Did you know why you died?
5. Did anyone ask for another dive?

Every dive is recorded in `recordings/`, without names. `npm run review` sums up the newest crew. If
somebody drops out, the same link puts them back in their goblin within 90 seconds.
