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

Each enabled course and direction has its own **Finish the Race**, **Top 20**,
**Top 15**, **Top 10**, **Top 5**, **Top 4**, **Top 3**, **Top 2** and **1st Place** checks.
Only the final position counts. Finishing eighth earns Top 20, Top 15 and
Top 10 even if you reached fifth earlier. A win earns every remaining
placement for that variant. Time up earns no finish or placement checks.

**Overtakes and completed laps** accumulate across eligible races, even
when time runs out. The client sends checks during play and stores partial
totals locally per seed, team and slot. The next target appears under
**F9 → Connection**. A new computer can recover checked milestones from
the server, but progress between milestones stays on the original device.
Overtakes are estimated from gains in rank. Passing the same car again
counts again. Changes between samples can be missed.

Use these defaults under the game name in your player YAML.

```yaml
Scud Race Plus:
  overtake_checks: true
  overtake_interval: 1  # 20 cars per block
  overtake_limit: 1000
  lap_checks: true
  lap_interval: 1       # 5 laps per block
  lap_limit: 500
  finish_race_checks: true
  finish_race_interval: 5
  finish_race_limit: 100
```

Finish milestones count completed races, including repeats. The default
thresholds are 1, 3, 5, 7 and 10, then every five through 100. The interval
applies after 10. Time Up never counts as a finish.

With the defaults there are 50 overtake checks and 100 lap checks.
An interval of 2 gives checks every 40 cars or 10 laps. Only complete
intervals at or below the limit generate checks. Set each interval low
enough to fit at least once under its limit. Generate a new seed with the
1.1.0 APWorld to use these options. Older seeds retain their original
checks. Optional vehicle and transmission checks still require a finish.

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
| `podium` | Finish within `podium_position` (Top 1 to Top 5) on `podium_required` different variants |
| `final_boss` | Win `final_boss_wins_required` other variants, then win Expert Reverse (Expert if Reverse is off) with the Manual transmission |
| `check_percentage` | Complete `check_percentage_required`% of your own checks |

For the `podium` goal, `podium_required` means the number of **distinct course
variants** that must meet the configured `podium_position` (Top 1 through Top 5).
A repeat result on the same variant counts only once. Each enabled variant's
matching position location contains one `Podium` progression item, awarded when that location is
checked. Existing seeds do not contain these items, so generate a new seed
with the 1.1.1 APWorld to use the corrected goal.

## What does another world's item look like in Scud Race Plus?

The desktop client shows a notification on top of the game every time you send or
receive an item ("🔓 Unlocked: Car: McLaren F1 GTR — from Player2").
