==============================
📘 TRADING GAME SIMULATOR
==============================

A browser-based simulation of the real-world Citibank Trading Game — a fast-paced
psychological and mathematical trading challenge based on quoting markets,
bluffing, and exploiting inefficiencies.

Think blackjack, but with prices: everyone gets a card, nobody sees them all,
and at the end every card flips. Instead of hit or stand, you quote a bid
(what you'd pay for the total) and an ask (what you'd sell it for).

Based on the game in Gary Stevenson's memoir "The Trading Game". In 2006
Citibank ran it as a contest at LSE and other universities, with an internship
for the winner. He won the LSE round with arbitrage (buying from players who
quoted low and selling to players who quoted high), won the final by bluffing
loudly to move the table's prices, and won even after Citibank rigged the last
deal against him to see if he'd back himself. The full story is on the start
screen. (Book rules: 5 players, spread of 2, quotes on demand. This version
uses one quote per round against AI traders.)

────────────────────────────────
🧠 WHAT THIS GAME IS
────────────────────────────────
This is not a traditional “math game”.

It is a simulation of how real traders think:
- Pricing without revealing intent
- Reading other players instead of calculators
- Spotting risk-free opportunities (arbitrage)
- Bluffing when the math alone isn’t enough

In the real event, the winner didn’t know finance —
but he understood games, psychology, and people.

That is the skill this game teaches.

────────────────────────────────
🎓 LEARN BY PLAYING
────────────────────────────────
• Two fixed rounds that play the same way every time, with every move
  explained: a fair-value quote, then a bluffer and an arbitrage.
• It uses the real trading rules and never touches your saved stats.

────────────────────────────────
🎴 THE SETUP
────────────────────────────────
• There is a special deck of 17 cards:
  -10, 1 through 15, and 20

• Each round:
  - You receive ONE private card (only you can see it)
  - Three cards are placed face-down in the center
  - You plus 2 to 5 AI traders (pick the table size in the menu; 4 is classic, the Daily is always 4)

• The true market value is the SUM of all 8 cards.

────────────────────────────────
📐 THE MATH
────────────────────────────────
• Deck sum = 130 over 17 cards (average ≈ 7.65)
• Before you see a card, expected total of 8 cards ≈ 61.2
• Once you hold card c, it leaves the deck, so:
    fair total = c + 7 × (130 − c) ÷ 16
  (classic 4-trader table. In general: c + (traders + 3) × (130 − c) ÷ 16,
   so the same card is worth less at a small table and more at a big one.)
  Card 20 → 68.1, card −10 → 51.25
• Reading a quote: fair = 56.875 + 0.5625 × card,
  so card ≈ (quote mid − 56.875) ÷ 0.5625
The 🧮 Math desk shows these steps with your numbers.

────────────────────────────────
💬 QUOTING, TRADING, & SETTLEMENT
────────────────────────────────
• The AI traders quote bid–ask first. Quotes are firm.
• Sometimes a trader waits and quotes after you, reading your quote first (random each round,
  by personality: Herder and Quant most, a tilted Tilter almost never; never more than half the table). They trade at your price.
• Traders also trade with each other before your turn (shown with 🔁). Their quotes stay
  up for you, so it costs you nothing, but it tells you what they think.
• Quote clock on: if the board is crossed and you haven't quoted by half-time, a third
  trader takes the arbitrage and those quotes are pulled. Clock off: no time pressure at all.
• Volume slider next to the sound button.
• Table look: an overhead lamp over the felt, and chip stacks showing exact amounts
  (100 black, 25 green, 5 red, 1 white). Your stack is your real bankroll in Bankroll and
  Endless, otherwise 100 + your P&L. Traders show 100 + their P&L against you. Hover for details.
• 💰 Bankroll mode (Margin Call difficulty): bankroll starts at 100 and is saved between
  visits. Floor starts past Hard and learns you like Endless. Pick your size each round
  (1 lot per 40 of bankroll, max 5; − / + or [ and ]): P&L multiplies, and traders want
  more edge to trade big size. Zero = margin call, bankroll resets to 100.
• You quote yours (e.g. 58–60: you buy at 58, sell at 60).
• If your bid ≥ a trader's ask, you buy 1 from them at their ask.
  If your ask ≤ a trader's bid, you sell 1 to them at their bid.
• Otherwise each trader decides from their card and what they read
  from everyone's quotes (yours too): they sell to you if they think
  the total is below your bid, buy from you if above your ask.
• Desk rule: you are the trader being tested, so your spread
  (ask − bid) is capped: 8 Easy, 6 Medium, 4 Hard.
• No inventory needed: every trade is a cash-settled contract on the
  total. Selling at 60 is going short: if the total ends at 70 you
  pay 10. A careless ask costs exactly as much as a careless bid.
• Showdown: every card flips and the true total T is revealed.
  P&L = (T − price) per lot bought, (price − T) per lot sold.
• Buy from one trader and sell to another in the same round and that
  pair is ARBITRAGE: locked-in profit whatever T turns out to be.
  Example: Marcus asks 45, Sam bids 64 → quote 45–64 → +19, risk-free.

────────────────────────────────
🐢⚡ TWO WAYS TO PLAY
────────────────────────────────
• Slow & smart: use the Math desk, work out the fair total, read
  every quote, and quote around your best guess.
• Arbitrage hunter: use the other traders' ASKS to set your BID and
  their BIDS to set your ASK. When the cheapest ask sits below the
  richest bid, quote through both and lock in the gap.

────────────────────────────────
🧠 TRADERS, BLUFFING, & READING
────────────────────────────────
• 🎩 Market Maker – tight, rarely bluffs
• 🦈 Bluffer – loud, bluffs often and big
• 🐣 Rookie – wide, noisy, believes others
• 🤖 Quant – reads the table, bluffs small
• 🐑 Herder – copies the board average, so their quote says little about their card
• 😤 Tilter – steady until they lose 6+ to you, then bigger bluffs and reckless trades
• Seats are drawn at random, at most two of the same type.
• Trader identities (menu): Shown / Some hidden / All hidden. A hidden seat shows ❓
  and talks in neutral lines until its 2nd showdown. Click the ❓ to guess its type:
  right = early reveal + XP (5 right = Profiler badge), wrong = wait for the reveal.
• Your reputation (menu): 😇 Straight shooter (starting trust 100%), 🤷 Unknown (60%),
  🃏 Known bluffer (25%). Trust = (start × weight + honest rounds seen) ÷ (weight + rounds),
  so a clean name is fragile and a bluffer's name sticks. The Daily uses Unknown +
  Some hidden for everyone.
• Tablemates (menu): Same table all game, or New table every round. A new table is
  all strangers: no history on them, and they only know your starting reputation
  (your trust never changes). Hidden types are revealed in the debrief as they leave.
  The Daily keeps the same table.
• Each shows an action on their avatar (*glances at laptop*) and
  says their quote in a speech bubble. Those tells hint at bluffs;
  on harder levels they lie more often.
• Dots under each seat show who bluffed in earlier rounds.
• Call bluffs with 🕵️ (keys 1–4) for XP.
• Bluff your own quote to mislead them; bluff too often and they
  stop trusting your quotes (faster on Hard).
• After each round a debrief shows every card, who bluffed, and how
  you could have read it.

────────────────────────────────
📅 DAILY CHALLENGE
────────────────────────────────
• One game a day: the same traders, deals, quotes, and tells for
  everyone (seeded by the date, Medium difficulty).
• Your first run each day is scored (quitting it uses it up) and
  builds a day streak; replays are practice.
• The summary gives a copyable result, e.g.
    📈 The Trading Game · Daily #350
    +24 P&L 🟩🟥🟩🟩🟩 · 🔥3-day streak
    https://raptor8600.github.io/The-Trading-Game/

────────────────────────────────
♾️ ENDLESS MODE
────────────────────────────────
• Start with a 100 bankroll; play until you bust or cash out.
• Every 5 rounds the floor levels up: bigger bluffs, less reliable
  tells, tighter max spread.
• The traders learn from every showdown:
  - your usual shading vs your fair value (and they subtract it),
  - how unpredictable your quotes are (less trust),
  - how often you pick off crossed quotes (they bluff smaller),
  - which of THEM bluffs (they trust each other less),
  - whether their own bluffs got punished (they bluff less) or paid.
• The 🧬 panel shows what the table currently believes about you.

────────────────────────────────
🎯 GAME FLOW & PROGRESSION
────────────────────────────────
• 5 rounds per game. Deal → AI quotes → your quote (optional 45s/20s
  clock) → fills → cards flip → total counts up → P&L breakdown.
• Easy / Medium / Hard change bluffing, tell reliability, and how
  sharp the traders are.
• XP and desk titles: Intern → Analyst → Associate → Trader → VP →
  Portfolio Manager → Managing Director → Legend.
• 28 badges (Arbitrageur, Arb Machine, Poker Face, Bullseye,
  Shark Tamer, Mental Math, Marathon, Outsmarted the Machine…),
  a per-game summary, P&L charts.
• Stats are saved in your browser (localStorage) and can be reset
  from the 🏆 panel (asks to confirm).
• Keys: Enter quote/next · ↑↓ move quote · ←→ spread · 1–4 bluff
  calls · H math step · M sound · S stats · ? help · Esc close.

────────────────────────────────
📂 FILE STRUCTURE
────────────────────────────────
index.html   → Game UI
style.css    → Styling and layout
game.js      → Game logic and AI behavior
click.mp3    → Button click sound
success.mp3  → Badge and summary sound
sound.js     → Card, chip, and felt sounds, made in code

────────────────────────────────
🚀 HOW TO RUN
────────────────────────────────
1. Put all files in the same folder
2. Open index.html in a browser
3. Enable audio if prompted
4. Select difficulty
5. Play

No server required.

OR

Use this URL: https://raptor8600.github.io/The-Trading-Game/

────────────────────────────────
📖 FINAL NOTE
────────────────────────────────
This game is not about being right.
It’s about being right when others are wrong —
and knowing when others *think* they’re right.

That’s trading.
