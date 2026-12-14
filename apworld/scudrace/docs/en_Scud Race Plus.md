# Scud Race Plus

## What does randomization do to this game?

Courses, the Reverse mode, the four GT cars, the four hidden Super Beginner
vehicles and (optionally, `randomize_transmission`) the two transmissions
(Automatic/Manual) start **locked**. You begin with one random course, one random
GT car and, if transmissions are randomized, one transmission (Automatic by default).
Locked courses, cars and transmissions cannot be selected in the game menu (the
client pushes the cursor back to something unlocked) and a race on locked content
never sends checks.

In this web version, Reverse is a session option ("Course direction" in the
Single Player menu): the client only allows it once you own a Reverse item.

## What counts as a location check?

For every enabled course variant (e.g. `Medium`, `Medium Reverse`):

- `<variant>: Finish the Race`
- `<variant>: Top 3`
- `<variant>: 1st Place`

Optionally (`car_checks`): `Finish a Race with <car>` or `<variant>: Finish with <car>`.

Optionally (`transmission_checks`, on by default): `Finish a Race with Automatic Transmission`
and `Finish a Race with Manual Transmission`.

## What are Scud Coins?

Part of the filler (`scud_coin_percentage`) is Scud Coins. In the client's Items tab
you can spend `coins_per_hint` coins to reveal where one of your missing progression
items is (courses needed for the goal first). The hint is shown locally and can be
shared in the server chat; it does not use the server's hint points.

## What is the goal?

| Goal | How to complete it |
|---|---|
| `win_all_courses` (default) | Win (1st) every enabled base course |
| `win_count` | Win `wins_required` different variants (Reverse counts) |
| `trophy_hunt` | Collect `trophy_pieces_percentage`% of `trophy_pieces_total` Trophy Pieces shuffled across the multiworld |
| `grand_slam` | Win every variant, Reverse included |
| `podium` | Finish Top 3 on `podium_required` different variants |
| `final_boss` | Win `final_boss_wins_required` other variants, then win Expert Reverse (Expert if Reverse is off) with the Manual transmission |
| `check_percentage` | Complete `check_percentage_required`% of your own checks |

## What does another world's item look like in Scud Race Plus?

The desktop client shows a notification on top of the game every time you send or
receive an item ("🔓 Unlocked: Car: McLaren F1 GTR — from Player2").
